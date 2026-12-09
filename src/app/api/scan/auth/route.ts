import { NextResponse } from 'next/server'
import { authenticator } from 'otplib'
import jwt from 'jsonwebtoken'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null)
    if (!body?.totp) {
      return NextResponse.json({ ok: false, error: 'MISSING_TOTP' }, { status: 400 })
    }

    const totpCode = String(body.totp).replace(/\D/g, '')
    if (totpCode.length !== 6) {
      return NextResponse.json({ ok: false, error: 'INVALID_TOTP_FORMAT' }, { status: 400 })
    }

    const secret = process.env.SCANNER_TOTP_SECRET?.trim()
    if (!secret) {
      return NextResponse.json({ ok: false, error: 'SCANNER_NOT_CONFIGURED' }, { status: 503 })
    }

    const jwtSecret = process.env.QR_SIGNING_SECRET?.trim()
    if (!jwtSecret) {
      return NextResponse.json({ ok: false, error: 'SCANNER_NOT_CONFIGURED' }, { status: 503 })
    }

    // Validate TOTP (±1 window = 30s drift tolerance)
    authenticator.options = { window: 1 }
    const isValid = authenticator.verify({ token: totpCode, secret })

    if (!isValid) {
      return NextResponse.json({ ok: false, error: 'INVALID_TOTP' }, { status: 401 })
    }

    // Issue JWT (24h expiry — lasts the whole event)
    const token = jwt.sign(
      { role: 'scanner', iat: Math.floor(Date.now() / 1000) },
      jwtSecret,
      { expiresIn: '24h' }
    )

    return NextResponse.json({ ok: true, token, expiresIn: '24h' })
  } catch (err) {
    console.error('[/api/scan/auth] error:', err)
    return NextResponse.json({ ok: false, error: 'SERVER_ERROR' }, { status: 500 })
  }
}
