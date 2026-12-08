import { NextResponse } from 'next/server'
import QRCode from 'qrcode'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * GET /api/qr?pa=<upi-id>&am=<amount>
 * Generates a 300×300 PNG UPI payment QR (upi://pay deep link).
 * Pure renderer — the caller (client) got pa/am from /api/event, and /api/book
 * still validates the amount server-side, so a tampered link changes nothing.
 */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const pa = url.searchParams.get('pa')
  const am = url.searchParams.get('am')

  if (!pa || !am || !/^\d+(\.\d{1,2})?$/.test(am)) {
    return NextResponse.json({ ok: false, error: 'INVALID_PARAMS' }, { status: 400 })
  }

  const upiUri = `upi://pay?pa=${encodeURIComponent(pa)}&am=${am}&cu=INR`
  const buffer = await QRCode.toBuffer(upiUri, {
    width: 300,
    margin: 2,
    color: { dark: '#000000', light: '#FFFFFF' },
  })

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  })
}
