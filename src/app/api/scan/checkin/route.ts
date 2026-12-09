import { NextResponse } from 'next/server'
import jwt from 'jsonwebtoken'
import { getBookingById, checkInBooking } from '@/lib/db'
import { validateSignedQrPayload } from '@/lib/pass-generator'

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
  // 1. Verify scanner JWT
  const authHeader = req.headers.get('authorization')
  if (!verifyToken(authHeader)) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 })
  }

  try {
    const body = await req.json().catch(() => null)
    if (!body?.qrPayload) {
      return NextResponse.json({ ok: false, error: 'MISSING_QR' }, { status: 400 })
    }

    // 2. Validate QR signature (HMAC-SHA256)
    const validation = validateSignedQrPayload(String(body.qrPayload))
    if (!validation.ok || !validation.bookingId) {
      return NextResponse.json({
        ok: true,
        result: 'INVALID',
        reason: validation.error,
      })
    }

    // 3. Look up booking — works even after /eventclose
    const booking = await getBookingById(validation.bookingId)
    if (!booking) {
      return NextResponse.json({
        ok: true,
        result: 'NOT_FOUND',
        bookingId: validation.bookingId,
      })
    }

    // 4. Check status
    if (booking.status === 'REJECTED') {
      return NextResponse.json({
        ok: true,
        result: 'REJECTED',
        booking: { name: booking.name, tier: booking.passTier, qty: booking.quantity },
      })
    }
    if (booking.status === 'PENDING') {
      return NextResponse.json({
        ok: true,
        result: 'PENDING',
        booking: { name: booking.name, tier: booking.passTier, qty: booking.quantity },
      })
    }
    if (booking.checkedIn) {
      return NextResponse.json({
        ok: true,
        result: 'ALREADY_USED',
        booking: {
          name: booking.name,
          tier: booking.passTier,
          qty: booking.quantity,
          phone: booking.phone,
          checkedInAt: booking.checkedInAt,
        },
      })
    }

    // 5. Check in!
    await checkInBooking(booking.id)

    return NextResponse.json({
      ok: true,
      result: 'VALID',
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
