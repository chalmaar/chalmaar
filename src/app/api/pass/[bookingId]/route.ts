/**
 * ════════════════════════════════════════════════════════════════════════════
 *  GET /api/pass/<bookingId>?sig=<hmac>
 *
 *  Serves the pass image (1200×1500 JPEG, signed QR) for an APPROVED booking.
 *
 *  SECURITY — HMAC signature required (prevents IDOR):
 *    Even if someone guesses/enumerates a booking ID, without the correct
 *    sig (first 16 hex chars of HMAC-SHA256(bookingId, QR_SIGNING_SECRET))
 *    the route returns 403. Only APPROVED bookings are served.
 * ════════════════════════════════════════════════════════════════════════════
 */

import { NextResponse } from 'next/server'
import crypto from 'node:crypto'
import { getBookingById, getEventById } from '@/lib/db'
import { generatePass, signBookingId } from '@/lib/pass-generator'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(
  req: Request,
  { params }: { params: Promise<{ bookingId: string }> }
) {
  const { bookingId } = await params
  const url = new URL(req.url)
  const sig = url.searchParams.get('sig')

  // Security: verify the HMAC signature to prevent IDOR
  const expectedSig = signBookingId(bookingId)
  if (
    !sig ||
    sig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))
  ) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 403 })
  }

  try {
    const booking = await getBookingById(bookingId)
    if (!booking) {
      return NextResponse.json({ ok: false, error: 'BOOKING_NOT_FOUND' }, { status: 404 })
    }
    if (booking.status !== 'APPROVED') {
      return NextResponse.json({ ok: false, error: 'NOT_APPROVED' }, { status: 403 })
    }

    // The pass belongs to the event the booking was made against — look it
    // up by id so passes keep working after the event is closed or superseded.
    const event = await getEventById(booking.eventId)
    if (!event) {
      return NextResponse.json({ ok: false, error: 'EVENT_NOT_FOUND' }, { status: 503 })
    }

    const { buffer, mimeType } = await generatePass({
      bookingId: booking.id,
      name: booking.name,
      passTier: booking.passTier,
      quantity: booking.quantity,
      event,
    })

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Cache-Control': 'public, max-age=3600',
      },
    })
  } catch (err) {
    console.error('[/api/pass] error:', err)
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
