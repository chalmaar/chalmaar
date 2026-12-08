/**
 * ════════════════════════════════════════════════════════════════════════════
 *  POST /api/book — JSON booking submission (UTR-only, no screenshot)
 *
 *  Request body: { name, phone, passTier, quantity, utr }
 *
 *  Flow:
 *    1. Parse JSON body
 *    2. Validate all fields (name, phone, tier, quantity, UTR)
 *    3. Compute expectedAmount SERVER-SIDE from the active event's prices
 *    4. Insert into Supabase `bookings` (status=PENDING) — the DB-level
 *       UNIQUE constraint on utr provides replay protection
 *    5. Send Telegram notification to admin with [Approve] [Reject] buttons
 *    6. Return { ok, bookingId, expectedAmount }
 *
 *  SECURITY CONTROLS (all server-side, never trust the client):
 *    1. Server recalculates expectedAmount = prices[tier] × quantity.
 *    2. UTR replay protection via the unique index.
 *    3. UPI ID / prices never accepted from the client.
 * ════════════════════════════════════════════════════════════════════════════
 */

import { NextResponse } from 'next/server'
import {
  computeExpectedAmount,
  createBooking,
  SupabaseNotConfiguredError,
  UtrAlreadyUsedError,
} from '@/lib/db'
import {
  sendMessage,
  approveRejectKeyboard,
  getTelegramConfig,
  TelegramNotConfiguredError,
} from '@/lib/telegram'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null)
    if (!body) {
      return NextResponse.json({ ok: false, error: 'INVALID_JSON' }, { status: 400 })
    }

    const { name, phone, passTier, quantity, utr } = body

    // ─── 1. Field presence ──────────────────────────────────────────────────
    if (!name || !phone || !passTier || !quantity || !utr) {
      return NextResponse.json({ ok: false, error: 'MISSING_FIELDS' }, { status: 400 })
    }

    // ─── 2. Name validation: letters + spaces only, 2–15 chars ──────────────
    const cleanName = String(name).trim()
    if (!/^[A-Za-z\s]{2,15}$/.test(cleanName)) {
      return NextResponse.json({ ok: false, error: 'INVALID_NAME' }, { status: 400 })
    }

    // ─── 3. Phone validation: 10-digit Indian mobile (starts 6-9) ────────────
    const cleanPhone = String(phone).replace(/\D/g, '')
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      return NextResponse.json({ ok: false, error: 'INVALID_PHONE' }, { status: 400 })
    }

    // ─── 4. Quantity validation: integer 1–10 ────────────────────────────────
    const qty = parseInt(String(quantity), 10)
    if (!Number.isInteger(qty) || qty < 1 || qty > 10) {
      return NextResponse.json({ ok: false, error: 'INVALID_QUANTITY' }, { status: 400 })
    }

    // ─── 5. UTR validation: exactly 12 digits ────────────────────────────────
    const cleanUTR = String(utr).trim()
    if (!/^\d{12}$/.test(cleanUTR)) {
      return NextResponse.json({ ok: false, error: 'INVALID_UTR' }, { status: 400 })
    }

    // ─── 6. SERVER-SIDE PRICE RECOMPUTE — never trust client amount ──────────
    // Also rejects unknown tiers and events that are closed (no active event).
    const computed = await computeExpectedAmount(String(passTier), qty)
    if (!computed) {
      return NextResponse.json({ ok: false, error: 'INVALID_TIER_OR_EVENT_CLOSED' }, { status: 400 })
    }
    const { amount: expectedAmount, event } = computed

    // ─── 7. Insert (UTR replay protection via unique index → 23505) ──────────
    const booking = await createBooking({
      eventId: event.id,
      name: cleanName,
      phone: cleanPhone,
      passTier: String(passTier),
      quantity: qty,
      expectedAmount,
      utr: cleanUTR,
    })

    // ─── 8. Telegram notification (best-effort — booking is already saved) ───
    try {
      const { adminChatId } = getTelegramConfig()
      if (adminChatId) {
        const inr = (n: number) => '₹' + n.toLocaleString('en-IN')
        const text =
          `🔔 <b>New booking — needs approval</b>\n\n` +
          `<b>${escapeHtml(cleanName)}</b> · ${escapeHtml(String(passTier))} × ${qty}\n` +
          `${inr(expectedAmount)} · 📞 ${escapeHtml(cleanPhone)}\n` +
          `UTR: <code>${escapeHtml(cleanUTR)}</code>\n` +
          `Booking ID: <code>${escapeHtml(booking.id)}</code>\n` +
          `Event: ${escapeHtml(event.title)}\n\n` +
          `👇 Tap a button to act:`
        const keyboard = approveRejectKeyboard(booking.id)
        await sendMessage(adminChatId, text, { reply_markup: keyboard }).catch(
          (err: Error) => console.error('[/api/book] sendMessage failed:', err)
        )
      }
    } catch (err) {
      if (!(err instanceof TelegramNotConfiguredError)) {
        console.error('[/api/book] Telegram notification failed:', err)
      }
    }

    // ─── 9. Return success ───────────────────────────────────────────────────
    return NextResponse.json({
      ok: true,
      bookingId: booking.id,
      expectedAmount,
      message:
        'Booking received. Admin will verify your payment and send your pass on WhatsApp shortly.',
    })
  } catch (err) {
    console.error('[/api/book] error:', err)
    if (err instanceof SupabaseNotConfiguredError) {
      return NextResponse.json({ ok: false, error: 'SUPABASE_NOT_CONFIGURED' }, { status: 503 })
    }
    if (err instanceof UtrAlreadyUsedError) {
      return NextResponse.json({ ok: false, error: 'UTR_ALREADY_USED' }, { status: 400 })
    }
    return NextResponse.json({ ok: false, error: 'SERVER_ERROR' }, { status: 500 })
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
