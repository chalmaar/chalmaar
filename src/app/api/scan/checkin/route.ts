import { NextResponse } from 'next/server'
import jwt from 'jsonwebtoken'
import { getBookingById, checkInBooking } from '@/lib/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function verifyToken(authHeader: string | null): boolean {
  if (!authHeader?.startsWith('Bearer ')) return false
  const token = authHeader.slice(7)
  const jwtSecret = process.env.QR_SIGNING_SECRET?.trim()
  if (!jwtSecret) return false
  try {
    const decoded = jwt.verify(token, jwtSecret) as { role?: string }
    return decoded?.role === 'scanner'
  } catch {
    return false
  }
}

export async function POST(req: Request) {
  if (!verifyToken(req.headers.get('authorization'))) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 })
  }

  try {
    const body = await req.json().catch(() => null)
    if (!body?.bookingId) {
      return NextResponse.json({ ok: false, error: 'MISSING_BOOKING_ID' }, { status: 400 })
    }

    const booking = await getBookingById(String(body.bookingId))
    if (!booking) {
      return NextResponse.json({ ok: true, result: 'NOT_FOUND' })
    }

    // Re-check: maybe someone checked them in between verify and checkin
    if (booking.checkedIn) {
      return NextResponse.json({
        ok: true,
        result: 'ALREADY_USED',
        booking: {
          name: booking.name,
          tier: booking.passTier,
          checkedInAt: booking.checkedInAt,
        },
      })
    }
    if (booking.status !== 'APPROVED') {
      return NextResponse.json({
        ok: true,
        result: booking.status === 'REJECTED' ? 'REJECTED' : 'PENDING',
      })
    }

    // Check in!
    await checkInBooking(booking.id)

    return NextResponse.json({
      ok: true,
      result: 'CHECKED_IN',
      booking: {
        id: booking.id,
        name: booking.name,
        tier: booking.passTier,
        qty: booking.quantity,
        amount: booking.expectedAmount,
        phone: booking.phone,
      },
    })
  } catch (err) {
    console.error('[/api/scan/checkin] error:', err)
    return NextResponse.json({ ok: false, error: 'SERVER_ERROR' }, { status: 500 })
  }
}
