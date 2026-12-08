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
    title: 'VEGAS NIGHT',
    date: '2026-12-31',
    time: '8:00 PM Onwards',
    venue: 'TERRA Plates and Pour, Chh. Sambhajinagar',
    description: 'Synthetic test event',
    phone1: '9923973380',
    phone2: '8180044118',
    posterUrl: '', // empty → designed fallback background
    prices: { 'Couple Pass': 1999, 'Male Pass': 1799, 'Female Pass': 999 },
    upiId: '9923973380-2@ybl',
    upiPayeeName: 'CSN Signature Events',
    active: true,
    createdAt: new Date().toISOString(),
  }
}
