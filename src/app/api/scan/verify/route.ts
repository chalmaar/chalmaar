import { NextResponse } from 'next/server'
import jwt from 'jsonwebtoken'
import { getBookingById } from '@/lib/db'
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
  if (!verifyToken(req.headers.get('authorization'))) {
    return NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 })
  }

  try {
    const body = await req.json().catch(() => null)
    if (!body?.qrPayload) {
      return NextResponse.json({ ok: false, error: 'MISSING_QR' }, { status: 400 })
    }

    // Validate QR signature
    const validation = validateSignedQrPayload(String(body.qrPayload))
    if (!validation.ok || !validation.bookingId) {
      return NextResponse.json({
        ok: true,
        result: 'INVALID',
        reason: validation.error,
        canCheckin: false,
      })
    }

    // Look up booking — works even after /eventclose
    const booking = await getBookingById(validation.bookingId)
    if (!booking) {
      return NextResponse.json({
        ok: true,
        result: 'NOT_FOUND',
        bookingId: validation.bookingId,
        canCheckin: false,
      })
    }

    // Check status — return details but DO NOT check in
    if (booking.status === 'REJECTED') {
      return NextResponse.json({
        ok: true,
        result: 'REJECTED',
        canCheckin: false,
        booking: {
          id: booking.id,
          name: booking.name,
          tier: booking.passTier,
          qty: booking.quantity,
          phone: booking.phone,
        },
      })
    }
    if (booking.status === 'PENDING') {
      return NextResponse.json({
        ok: true,
        result: 'PENDING',
        canCheckin: false,
        booking: {
          id: booking.id,
          name: booking.name,
          tier: booking.passTier,
          qty: booking.quantity,
          phone: booking.phone,
        },
      })
    }
    if (booking.checkedIn) {
      return NextResponse.json({
        ok: true,
        result: 'ALREADY_USED',
        canCheckin: false,
        booking: {
          id: booking.id,
          name: booking.name,
          tier: booking.passTier,
          qty: booking.quantity,
          phone: booking.phone,
          checkedInAt: booking.checkedInAt,
        },
      })
    }

    // VALID — APPROVED + not checked in. Return details + allow check-in.
    return NextResponse.json({
      ok: true,
      result: 'VALID',
      canCheckin: true,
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
    console.error('[/api/scan/verify] error:', err)
    return NextResponse.json({ ok: false, error: 'SERVER_ERROR' }, { status: 500 })
  }
}
