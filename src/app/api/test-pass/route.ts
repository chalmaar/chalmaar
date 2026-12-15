/**
 * ════════════════════════════════════════════════════════════════════════════
 *  GET /api/test-pass
 *
 *  Debug endpoint — generates a pass for a FAKE booking against the active
 *  event (or a synthetic event when Supabase isn't configured) so the pass
 *  pipeline (poster fetch → QR render → composite) can be verified without
 *  touching real data.
 *
 *  Query params:
 *    ?tier=Couple%20Pass  — tier label on the chip (default "Couple Pass")
 *    ?qty=2               — quantity on the chip (default 1)
 *
 *  Not wired into the UI; safe to hit from a browser.
 * ════════════════════════════════════════════════════════════════════════════
 */

import { NextResponse } from 'next/server'
import { getActiveEvent, type Event } from '@/lib/db'
import { generatePass } from '@/lib/pass-generator'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const tier = url.searchParams.get('tier') || 'Couple Pass'
  const qty = Math.max(1, Math.min(10, parseInt(url.searchParams.get('qty') || '1', 10) || 1))

  let event: Event
  try {
    const active = await getActiveEvent()
    event = active ?? syntheticEvent()
  } catch {
    event = syntheticEvent()
  }

  try {
    const { buffer, mimeType } = await generatePass({
      bookingId: 'csn-testpass0001',
      name: 'Test Guest',
      passTier: tier,
      quantity: qty,
      event,
    })

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    console.error('[/api/test-pass] error:', err)
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}

function syntheticEvent(): Event {
  return {
    id: '00000000-0000-0000-0000-000000000000',
    slug: 'test',
    title: 'BOILER ROOM',
    date: '2026-12-25',
    time: '7:00 PM Onwards',
    venue: 'UNAA Sky Bar, Beed Bypass Road, Chh. Sambhajinagar',
    description: 'Synthetic test event',
    phone1: '9923973380',
    phone2: '8180044118',
    posterUrl: '', // empty → designed fallback background
    prices: {
      'Male Pass': 2000,
      'Couple Pass': 2500,
      'Female Pass': 1000,
      'Standing Table': 20000,
      'Seating Table': 40000,
    },
    tiers: [
      { name: 'Male Pass', price: 2000, kind: 'entry' },
      { name: 'Couple Pass', price: 2500, kind: 'entry' },
      { name: 'Female Pass', price: 1000, kind: 'entry' },
      { name: 'Standing Table', price: 20000, kind: 'table' },
      { name: 'Seating Table', price: 40000, kind: 'table' },
    ],
    theme: { bg: '#07130D', panel: '#0C2318', gold: '#D4AF37', red: '#C8102E', cream: '#FFF6E3', ink: '#0B1D13' },
    badgeText: 'FIRST EVER · TICKETS LIVE',
    coverNote: 'FULL COVER ON ALL PASSES & TABLES · LIMITED AVAILABILITY',
    brandLine: '[ CSN SIGNATURE EVENTS ® ]',
    footerLine: 'UPI VERIFIED · PASSES ON WHATSAPP',
    disclaimer: 'Boiler Room is a themed music party organized purely for entertainment and fun.',
    footnote: 'Exclusive sound by SUDHANSHU',
    instagramUrl: 'https://www.instagram.com/csnsignaturevents/',
    upiId: '9359248812@ybl',
    upiPayeeName: 'CSN Signature Events',
    active: true,
    createdAt: new Date().toISOString(),
  }
}
