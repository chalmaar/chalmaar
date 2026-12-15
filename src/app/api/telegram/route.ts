/**
 * ════════════════════════════════════════════════════════════════════════════
 *  src/app/api/telegram/route.ts
 *
 *  Telegram webhook — receives ALL bot updates:
 *
 *    1. callback_query → admin tapped a button:
 *         approve:<id>    — generate pass, mark APPROVED, send pass photo
 *         reject:<id>     — mark REJECTED, edit message
 *         regenerate:<id> — reissue the pass (new image + mark pass_issued_at)
 *
 *    2. message.text → admin command:
 *         /start, /help      — command list
 *         /status            — counts by status + approved revenue
 *         /eventclose        — set active=false on the latest event
 *         /eventopen         — set active=true on the latest event
 *                              (uses getLatestEvent — works even when the
 *                              event is closed; this was the bug fix)
 *         /regenerate <id>   — same as the regenerate button
 *
 *    3. message.photo → bouncer/admin sends a photo of a guest's QR pass:
 *         decode the QR → validate HMAC → check status → check in.
 *         Photos without a valid QR are ignored (no poster-upload flow —
 *         posters live in Supabase Storage now).
 *
 *  SECURITY:
 *    - Admin-only commands gated on chat_id == TELEGRAM_ADMIN_CHAT_ID.
 *    - Any chat may send a photo (gate-scan) — a valid signed QR is required.
 *    - If TELEGRAM_WEBHOOK_SECRET is set, Telegram must send it as the
 *      x-telegram-bot-api-secret-token header on every webhook call.
 * ════════════════════════════════════════════════════════════════════════════
 */

import { NextResponse } from 'next/server'
import {
  sendMessage,
  sendPhoto,
  answerCallbackQuery,
  editMessageText,
  editMessageCaption,
  approveRejectKeyboard,
  passKeyboard,
  getTelegramConfig,
  downloadFile,
  TelegramNotConfiguredError,
  type TelegramUpdate,
} from '@/lib/telegram'
import {
  getBookingById,
  getAllBookings,
  getLatestEvent,
  getActiveEvent,
  getEventById,
  setEventActive,
  updateBookingStatus,
  markPassIssued,
  checkInBooking,
} from '@/lib/db'
import {
  generatePass,
  signBookingId,
  validateSignedQrPayload,
} from '@/lib/pass-generator'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// ─── Webhook security (optional) ──────────────────────────────────────────
function checkWebhookSecret(req: Request): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim()
  if (!expected) return true
  const provided = req.headers.get('x-telegram-bot-api-secret-token')
  return provided === expected
}

// ─── POST handler ──────────────────────────────────────────────────────────
export async function POST(req: Request) {
  if (!checkWebhookSecret(req)) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 })
  }

  let update: TelegramUpdate
  try {
    update = (await req.json()) as TelegramUpdate
  } catch {
    return NextResponse.json({ ok: false, error: 'INVALID_JSON' }, { status: 400 })
  }

  // Always return 200 quickly — Telegram times out at 60s but we want to ack
  // button taps within 5s. Handle the update fire-and-forget style.
  ;(async () => {
    try {
      await handleUpdate(update)
    } catch (err) {
      console.error('[/api/telegram] handler error:', err)
    }
  })()

  return NextResponse.json({ ok: true })
}

// ─── GET (liveness check) ──────────────────────────────────────────────────
export async function GET() {
  return NextResponse.json({
    ok: true,
    message: 'CSN Events Telegram webhook is live.',
    configured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
  })
}

// ═══════════════════════════════════════════════════════════════════════════
//  Update dispatcher
// ═══════════════════════════════════════════════════════════════════════════
async function handleUpdate(update: TelegramUpdate) {
  if (update.callback_query) {
    await handleCallbackQuery(update.callback_query)
    return
  }
  if (update.message?.text) {
    await handleTextCommand(update.message)
    return
  }
  if (update.message?.photo && update.message.photo.length > 0) {
    await handlePhotoMessage(update.message)
    return
  }
  // Unknown update type — ignore silently
}

// ═══════════════════════════════════════════════════════════════════════════
//  1. Callback query (admin tapped a button)
// ═══════════════════════════════════════════════════════════════════════════
async function handleCallbackQuery(cq: NonNullable<TelegramUpdate['callback_query']>) {
  const { adminChatId } = getTelegramConfig()
  // Acknowledge immediately — Telegram requires this within 5s
  await answerCallbackQuery(cq.id).catch(() => {})

  // Only admin chat can trigger approve/reject/regenerate
  if (String(cq.from.id) !== String(adminChatId)) {
    await sendMessage(cq.from.id, '⛔ You are not authorized to manage bookings.')
    return
  }

  const data = cq.data || ''
  const [action, bookingId] = data.split(':')
  if (!bookingId || !action) {
    await sendMessage(adminChatId!, `⚠️ Malformed callback: ${data}`)
    return
  }

  if (action === 'approve') {
    await handleApprove(bookingId, cq)
  } else if (action === 'reject') {
    await handleReject(bookingId, cq)
  } else if (action === 'regenerate') {
    await handleRegenerate(bookingId, cq)
  } else {
    await sendMessage(adminChatId!, `⚠️ Unknown action: ${action}`)
  }
}

async function handleApprove(
  bookingId: string,
  cq: NonNullable<TelegramUpdate['callback_query']>
) {
  const { adminChatId } = getTelegramConfig()
  if (!adminChatId) return

  const booking = await getBookingById(bookingId)
  if (!booking) {
    await sendMessage(adminChatId, `❌ Booking ${bookingId} not found.`)
    return
  }
  if (booking.status === 'APPROVED') {
    await sendMessage(adminChatId, `ℹ️ ${bookingId} is already approved.`)
    return
  }

  // We need the event for the pass background — the pass belongs to the
  // event the booking was made against, so look it up by id. This keeps
  // pass generation working even after the event was closed (/eventclose)
  // or a newer event went live.
  const event = await getEventById(booking.eventId)
  if (!event) {
    await sendMessage(adminChatId, '❌ The event for this booking no longer exists — cannot generate a pass.')
    return
  }

  try {
    // 1. Generate the pass image (signed QR on the event poster)
    const { buffer } = await generatePass({
      bookingId: booking.id,
      name: booking.name,
      passTier: booking.passTier,
      quantity: booking.quantity,
      event,
    })

    // 2. Update status + pass issued timestamp
    await updateBookingStatus(booking.id, 'APPROVED')
    await markPassIssued(booking.id)

    // 3. Edit the original booking-notification message — swap
    //    [Approve][Reject] for the approved caption (no buttons on the edit).
    const inr = (n: number) => '₹' + n.toLocaleString('en-IN')
    const newCaption =
      `✅ <b>APPROVED</b>\n\n` +
      `<b>${escapeHtml(booking.name)}</b> · ${escapeHtml(booking.passTier)} × ${booking.quantity}\n` +
      `${inr(booking.expectedAmount)} · 📞 ${escapeHtml(booking.phone)}\n` +
      `UTR: <code>${escapeHtml(booking.utr)}</code>\n` +
      `Booking ID: <code>${escapeHtml(booking.id)}</code>`

    if (cq.message?.message_id) {
      const isPhotoMessage = Boolean((cq.message as { photo?: unknown }).photo)
      const edit: (chatId: number, messageId: number, text: string) => Promise<void> =
        isPhotoMessage ? editMessageCaption : editMessageText
      await edit(cq.message.chat.id, cq.message.message_id, newCaption).catch(
        (err: Error) => console.error('editMessage failed:', err)
      )
    }

    // 4. Send the pass image as a new message (admin forwards to guest)
    const passUrl = buildPassUrl(booking.id)
    await sendPhoto(
      adminChatId,
      buffer,
      `🎟️ Pass for <b>${escapeHtml(booking.name)}</b> · ${escapeHtml(booking.passTier)}\n` +
        `Booking ID: <code>${escapeHtml(booking.id)}</code>`,
      { reply_markup: passKeyboard(booking.phone, booking.id, passUrl) }
    )
  } catch (err) {
    console.error('[handleApprove] error:', err)
    await sendMessage(
      adminChatId,
      `❌ Failed to generate pass for ${bookingId}: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

async function handleReject(
  bookingId: string,
  cq: NonNullable<TelegramUpdate['callback_query']>
) {
  const { adminChatId } = getTelegramConfig()
  if (!adminChatId) return

  const booking = await getBookingById(bookingId)
  if (!booking) {
    await sendMessage(adminChatId, `❌ Booking ${bookingId} not found.`)
    return
  }

  await updateBookingStatus(booking.id, 'REJECTED')

  const inr = (n: number) => '₹' + n.toLocaleString('en-IN')
  const newCaption =
    `❌ <b>REJECTED</b>\n\n` +
    `<b>${escapeHtml(booking.name)}</b> · ${escapeHtml(booking.passTier)} × ${booking.quantity}\n` +
    `${inr(booking.expectedAmount)} · 📞 ${escapeHtml(booking.phone)}\n` +
    `UTR: <code>${escapeHtml(booking.utr)}</code>\n` +
    `Booking ID: <code>${escapeHtml(booking.id)}</code>`

  if (cq.message?.message_id) {
    const isPhotoMessage = Boolean((cq.message as { photo?: unknown }).photo)
    const edit = isPhotoMessage ? editMessageCaption : editMessageText
    await edit(cq.message.chat.id, cq.message.message_id, newCaption).catch(
      (err: Error) => console.error('editMessage failed:', err)
    )
  }
}

/** Reissue a pass for an APPROVED booking — new image, new timestamp. */
async function handleRegenerate(
  bookingId: string,
  cq?: NonNullable<TelegramUpdate['callback_query']>
) {
  const { adminChatId } = getTelegramConfig()
  if (!adminChatId) return

  const booking = await getBookingById(bookingId)
  if (!booking) {
    await sendMessage(adminChatId, `❌ Booking ${bookingId} not found.`)
    return
  }
  if (booking.status !== 'APPROVED') {
    await sendMessage(adminChatId, `⚠️ ${bookingId} is not approved (status: ${booking.status}). Approve it first.`)
    return
  }

  const event = await getEventById(booking.eventId)
  if (!event) {
    await sendMessage(adminChatId, '❌ The event for this booking no longer exists — cannot regenerate.')
    return
  }

  try {
    const { buffer } = await generatePass({
      bookingId: booking.id,
      name: booking.name,
      passTier: booking.passTier,
      quantity: booking.quantity,
      event,
    })
    await markPassIssued(booking.id)

    // If triggered from a button, update the source message caption
    if (cq?.message?.message_id) {
      await editMessageCaption(
        cq.message.chat.id,
        cq.message.message_id,
        `♻️ <b>PASS REGENERATED</b> — newest copy below.\n` +
          `Booking ID: <code>${escapeHtml(booking.id)}</code>`
      ).catch((err: Error) => console.error('editMessageCaption failed:', err))
    }

    const passUrl = buildPassUrl(booking.id)
    await sendPhoto(
      adminChatId,
      buffer,
      `♻️ Regenerated pass for <b>${escapeHtml(booking.name)}</b> · ${escapeHtml(booking.passTier)}\n` +
        `Booking ID: <code>${escapeHtml(booking.id)}</code>\n` +
        `Issued: ${new Date().toLocaleString('en-IN')}`,
      { reply_markup: passKeyboard(booking.phone, booking.id, passUrl) }
    )
  } catch (err) {
    console.error('[handleRegenerate] error:', err)
    await sendMessage(
      adminChatId,
      `❌ Failed to regenerate pass for ${bookingId}: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

function buildPassUrl(bookingId: string): string {
  const publicUrl = process.env.PUBLIC_URL?.trim() || ''
  if (!publicUrl) return ''
  const sig = signBookingId(bookingId)
  return `${publicUrl}/api/pass/${bookingId}?sig=${sig}`
}

// ═══════════════════════════════════════════════════════════════════════════
//  2. Text commands
// ═══════════════════════════════════════════════════════════════════════════
async function handleTextCommand(msg: NonNullable<TelegramUpdate['message']>) {
  const { adminChatId } = getTelegramConfig()
  const chatId = msg.chat.id
  const text = msg.text || ''

  // All commands are admin-only
  if (String(chatId) !== String(adminChatId)) {
    await sendMessage(chatId, '⛔ This bot is for admin use only. To scan a guest pass at the gate, send/forward a photo of their QR code.')
    return
  }

  const parts = text.trim().split(/\s+/)
  const cmd = parts[0].toLowerCase().split('@')[0]
  const args = parts.slice(1)

  try {
    switch (cmd) {
      case '/start':
      case '/help':
        await sendMessage(chatId, HELP_TEXT)
        return

      case '/status': {
        const all = await getAllBookings()
        const counts: Record<string, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0 }
        let revenue = 0
        for (const b of all) {
          counts[b.status] = (counts[b.status] || 0) + 1
          if (b.status === 'APPROVED') revenue += b.expectedAmount
        }
        const checkedIn = all.filter((b) => b.checkedIn).length
        const activeEvent = await getActiveEvent()
        await sendMessage(
          chatId,
          `📊 <b>Booking Status</b>\n\n` +
            (activeEvent
              ? `Event: <b>${escapeHtml(activeEvent.title)}</b> (${activeEvent.active ? 'OPEN' : 'CLOSED'})\n\n`
              : '⚠️ No active event\n\n') +
            `Total bookings: <b>${all.length}</b>\n` +
            `• Pending:  ${counts.PENDING}\n` +
            `• Approved: ${counts.APPROVED}\n` +
            `• Rejected: ${counts.REJECTED}\n` +
            `• Checked in at gate: ${checkedIn}\n\n` +
            `Approved revenue: <b>₹${revenue.toLocaleString('en-IN')}</b>`
        )
        return
      }

      case '/eventclose': {
        // Use getLatestEvent so we can close even if active flag is stale.
        const event = await getLatestEvent()
        if (!event) {
          await sendMessage(chatId, '❌ No event found in the database.')
          return
        }
        if (!event.active) {
          await sendMessage(chatId, `ℹ️ <b>${escapeHtml(event.title)}</b> is already closed.`)
          return
        }
        await setEventActive(event.id, false)
        await sendMessage(
          chatId,
          `🔒 <b>EVENT CLOSED</b>\n\n` +
            `${escapeHtml(event.title)} is now hidden from the public site.\n` +
            `New bookings are rejected. Use /eventopen to reopen.`
        )
        return
      }

      case '/eventopen': {
        // THE FIX: getLatestEvent() finds the most recent event regardless
        // of active status. getActiveEvent() returns null once the event is
        // closed — which made /eventopen fail before this fix.
        const event = await getLatestEvent()
        if (!event) {
          await sendMessage(chatId, '❌ No event found in the database.')
          return
        }
        if (event.active) {
          await sendMessage(chatId, `ℹ️ <b>${escapeHtml(event.title)}</b> is already open.`)
          return
        }
        await setEventActive(event.id, true)
        await sendMessage(
          chatId,
          `🔓 <b>EVENT OPEN</b>\n\n` +
            `${escapeHtml(event.title)} is live on the public site again.\n` +
            `New bookings are accepted. Use /eventclose to close.`
        )
        return
      }

      case '/regenerate': {
        if (args.length < 1) {
          await sendMessage(chatId, 'Usage: /regenerate <bookingId>')
          return
        }
        await handleRegenerate(args[0])
        return
      }

      default:
        await sendMessage(chatId, `Unknown command: ${escapeHtml(cmd)}\nSend /help for the list.`)
    }
  } catch (err) {
    console.error(`[handleTextCommand] ${cmd} error:`, err)
    await sendMessage(chatId, `❌ Error: ${err instanceof Error ? err.message : String(err)}`)
  }
}

const HELP_TEXT =
  '🤖 <b>CSN Events Bot</b>\n\n' +
  'Commands:\n' +
  '• /status — bookings by status + approved revenue\n' +
  '• /eventclose — hide the latest event, reject new bookings\n' +
  '• /eventopen — reopen the latest event (works after close)\n' +
  '• /regenerate &lt;bookingId&gt; — reissue a pass\n\n' +
  'Photo messages:\n' +
  '• Send/forward a photo of a guest pass QR → gate check-in\n\n' +
  'New bookings arrive here automatically with [Approve] [Reject] buttons. ' +
  'Approved passes come with [Send via WhatsApp] and [Regenerate] buttons.'

// ═══════════════════════════════════════════════════════════════════════════
//  3. Photo message — gate scan
// ═══════════════════════════════════════════════════════════════════════════
async function handlePhotoMessage(msg: NonNullable<TelegramUpdate['message']>) {
  const photos = msg.photo || []
  const largest = photos[photos.length - 1]
  if (!largest?.file_id) return

  const photoBuffer = await downloadFile(largest.file_id)

  // Try to decode as QR
  const qrText = await decodeQrFromImage(photoBuffer)
  if (!qrText) {
    await sendMessage(
      msg.chat.id,
      "⚠️ I couldn't read a valid QR code from this photo. If you're scanning a guest pass at the gate, please send a clear photo of the QR code on the pass."
    )
    return
  }

  await handleGateScan(msg.chat.id, qrText)
}

// Decode a QR from an image buffer using jsqr + sharp (JPEG→RGBA decode)
// ensureAlpha() is REQUIRED: JPEG sources decode to 3-channel RGB raw data,
// but jsQR expects 4-channel RGBA (canvas ImageData layout).
async function decodeQrFromImage(buf: Buffer): Promise<string | null> {
  const jsQR = (await import('jsqr')).default
  const sharpMod = await import('sharp')
  const sharp = sharpMod.default
  const { data, info } = await sharp(buf)
    .resize({ width: 1024, withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const rgba = new Uint8ClampedArray(data)
  const code = jsQR(rgba, info.width, info.height, { inversionAttempts: 'attemptBoth' })
  return code?.data || null
}

async function handleGateScan(chatId: number, qrText: string) {
  // Validate the signed QR
  const validation = validateSignedQrPayload(qrText)
  if (!validation.ok || !validation.bookingId) {
    await sendMessage(
      chatId,
      `🔴 <b>INVALID</b>\nThis QR doesn't look like a valid event pass. Reason: ${validation.error}`
    )
    return
  }

  const booking = await getBookingById(validation.bookingId)
  if (!booking) {
    await sendMessage(chatId, `🔴 <b>NOT FOUND</b>\nNo booking with ID <code>${escapeHtml(validation.bookingId)}</code>.`)
    return
  }

  if (booking.status === 'REJECTED') {
    await sendMessage(
      chatId,
      `🔴 <b>REJECTED</b>\n${escapeHtml(booking.name)} · ${escapeHtml(booking.passTier)}\nThis booking was rejected.`
    )
    return
  }
  if (booking.status === 'PENDING') {
    await sendMessage(
      chatId,
      `🟡 <b>PENDING APPROVAL</b>\n${escapeHtml(booking.name)} · ${escapeHtml(booking.passTier)}\nPayment not yet approved.`
    )
    return
  }
  if (booking.checkedIn) {
    await sendMessage(
      chatId,
      `🔴 <b>ALREADY USED</b>\n${escapeHtml(booking.name)} · ${escapeHtml(booking.passTier)}\nChecked in at: ${escapeHtml(booking.checkedInAt || 'unknown time')}`
    )
    return
  }

  // Status is APPROVED + not yet checked in — VALID! Mark as checked in.
  await checkInBooking(booking.id)

  const inr = (n: number) => '₹' + n.toLocaleString('en-IN')
  await sendMessage(
    chatId,
    `🟢 <b>VALID — Checked In</b>\n\n` +
      `<b>${escapeHtml(booking.name)}</b>\n` +
      `${escapeHtml(booking.passTier)} × ${booking.quantity}\n` +
      `${inr(booking.expectedAmount)} · 📞 ${escapeHtml(booking.phone)}\n` +
      `Booking ID: <code>${escapeHtml(booking.id)}</code>\n\n` +
      `Welcome to the party 🎉`
  )
}

// ─── HTML escape helper ────────────────────────────────────────────────────
function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
