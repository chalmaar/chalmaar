/**
 * ════════════════════════════════════════════════════════════════════════════
 *  src/lib/pass-generator.ts
 *
 *  Generates the final guest pass image (1200×1500 JPEG):
 *    - Background: the event poster, fetched from its poster_url (Supabase
 *      Storage) and cached in memory. If the poster can't be fetched, a
 *      designed dark fallback background is generated with the event title.
 *    - Large signed QR (400×400) in the LOWER-CENTER of the pass
 *    - White rounded rectangle backing behind the QR (visibility on busy art)
 *    - Tier label ("COUPLE PASS × 2") below the QR on a white rounded chip
 *    - Nothing else — no guest name, no booking ID, no "SCAN AT GATE" text
 *
 *  The signed QR encodes "<bookingId>:<hmac>" where hmac is the first 16 hex
 *  chars of HMAC-SHA256(bookingId, QR_SIGNING_SECRET).
 *
 *  ENV VARS:
 *    QR_SIGNING_SECRET — long random string, used for HMAC.
 * ════════════════════════════════════════════════════════════════════════════
 */

import crypto from 'node:crypto'
import QRCode from 'qrcode'
import sharp from 'sharp'
import type { Event } from '@/lib/db'

// ─── Layout (pass is 1200×1500) ────────────────────────────────────────────
const PASS_W = 1200
const PASS_H = 1500

const QR_SIZE = 400
const QR_LEFT = (PASS_W - QR_SIZE) / 2 // 400
const QR_TOP = 930                      // lower-center: 930 → 1330

// White rounded rectangle behind the QR
const QR_BG_PADDING = 18
const QR_BG_SIZE = QR_SIZE + QR_BG_PADDING * 2 // 436

// Tier-label chip below the QR
const LABEL_W = 640
const LABEL_H = 64
const LABEL_LEFT = (PASS_W - LABEL_W) / 2 // 280
const LABEL_TOP = QR_TOP + QR_SIZE + QR_BG_PADDING + 14 // 1362

// ─── Signed-QR helpers ──────────────────────────────────────────────────────
function getSigningSecret(): string {
  const secret = process.env.QR_SIGNING_SECRET?.trim()
  if (!secret) {
    throw new Error('QR_SIGNING_SECRET not set in .env — cannot sign QR codes.')
  }
  return secret
}

/** Compute the first 16 hex chars of HMAC-SHA256(bookingId, secret). */
export function signBookingId(bookingId: string): string {
  const secret = getSigningSecret()
  return crypto
    .createHmac('sha256', secret)
    .update(bookingId)
    .digest('hex')
    .slice(0, 16)
}

/** Build the QR-encodable string: "<bookingId>:<hmac>". */
export function buildSignedQrPayload(bookingId: string): string {
  return `${bookingId}:${signBookingId(bookingId)}`
}

export interface QrValidation {
  ok: boolean
  bookingId?: string
  error?: 'MALFORMED' | 'BAD_SIGNATURE'
}

/** Validate a decoded QR payload. Returns bookingId on success. */
export function validateSignedQrPayload(raw: string): QrValidation {
  const parts = raw.split(':')
  if (parts.length !== 2) {
    return { ok: false, error: 'MALFORMED' }
  }
  const [bookingId, providedHmac] = parts
  if (!bookingId || !providedHmac) {
    return { ok: false, error: 'MALFORMED' }
  }
  const expectedHmac = signBookingId(bookingId)
  if (
    providedHmac.length !== expectedHmac.length ||
    !crypto.timingSafeEqual(Buffer.from(providedHmac), Buffer.from(expectedHmac))
  ) {
    return { ok: false, error: 'BAD_SIGNATURE' }
  }
  return { ok: true, bookingId }
}

// ─── Poster fetch + in-memory cache ─────────────────────────────────────────
interface PosterCacheEntry {
  buffer: Buffer
  fetchedAt: number
}
const posterCache = new Map<string, PosterCacheEntry>()
const POSTER_TTL_MS = 10 * 60_000

async function fetchPoster(url: string): Promise<Buffer | null> {
  if (!url || url.startsWith('REPLACE_')) return null
  const cached = posterCache.get(url)
  if (cached && Date.now() - cached.fetchedAt < POSTER_TTL_MS) {
    return cached.buffer
  }
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 10_000)
    const res = await fetch(url, { signal: controller.signal })
    clearTimeout(timeout)
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length === 0) return null
    posterCache.set(url, { buffer: buf, fetchedAt: Date.now() })
    return buf
  } catch {
    return null
  }
}

// ─── Background builders ────────────────────────────────────────────────────
function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    if ((line + ' ' + w).trim().length <= maxChars) {
      line = (line + ' ' + w).trim()
    } else {
      if (line) lines.push(line)
      line = w
    }
  }
  if (line) lines.push(line)
  return lines.slice(0, 3)
}

/** Dark designed fallback background with the event title (when no poster). */
function buildFallbackBackground(event: Event): Buffer {
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
  // Per-event palette (theme jsonb) with tasteful defaults.
  const gold = event.theme?.gold || '#c9a84c'
  const cream = event.theme?.cream || '#FFFBEA'
  const bg1 = event.theme?.bg || '#1a1a2e'
  const bg2 = event.theme?.panel || '#0f0f1e'
  const bg3 = event.theme?.red || '#2d1b3d'
  const d = new Date(event.date)
  const prettyDate = isNaN(d.getTime())
    ? event.date
    : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
  const titleLines = wrapText(event.title.toUpperCase(), 18)
  const tspans = titleLines
    .map(
      (l, i) =>
        `<tspan x="600" dy="${i === 0 ? 0 : 96}">${escapeXml(l)}</tspan>`
    )
    .join('')
  const svg = `<svg width="${PASS_W}" height="${PASS_H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${bg1}"/>
        <stop offset="0.5" stop-color="${bg2}"/>
        <stop offset="1" stop-color="${bg3}"/>
      </linearGradient>
    </defs>
    <rect width="${PASS_W}" height="${PASS_H}" fill="url(#bg)"/>
    <rect x="24" y="24" width="${PASS_W - 48}" height="${PASS_H - 48}" fill="none" stroke="${gold}" stroke-width="3" rx="16"/>
    <text x="600" y="400" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="72" font-weight="bold" fill="${gold}" letter-spacing="4">
      ${tspans}
    </text>
    <text x="600" y="640" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="46" fill="${cream}">
      ${escapeXml(prettyDate)}
    </text>
    <text x="600" y="700" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" fill="${cream}" opacity="0.8">
      ${escapeXml(event.time)}
    </text>
    <text x="600" y="810" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" fill="${cream}" opacity="0.75">
      ${escapeXml(event.venue)}
    </text>
  </svg>`
  return Buffer.from(svg, 'utf-8')
}

// ─── Overlay builders ───────────────────────────────────────────────────────
// White rounded rectangle behind the QR
function buildQrBackground(): Buffer {
  const svg = `<svg width="${QR_BG_SIZE}" height="${QR_BG_SIZE}" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="${QR_BG_SIZE}" height="${QR_BG_SIZE}" rx="20" ry="20" fill="#FFFFFF" />
  </svg>`
  return Buffer.from(svg, 'utf-8')
}

// Tier-label chip (white rounded rect + dark bold text, centered below QR)
function buildTierLabel(tier: string, quantity: number): Buffer {
  const label = quantity > 1 ? `${tier.toUpperCase()} × ${quantity}` : tier.toUpperCase()
  const svg = `<svg width="${LABEL_W}" height="${LABEL_H}" xmlns="http://www.w3.org/2000/svg">
    <rect x="0" y="0" width="${LABEL_W}" height="${LABEL_H}" rx="32" ry="32" fill="#FFFFFF" />
    <text x="${LABEL_W / 2}" y="${LABEL_H / 2 + 12}" text-anchor="middle"
          font-family="DejaVu Sans, Arial, sans-serif"
          font-size="30" font-weight="bold" fill="#141414" letter-spacing="2">
      ${escapeXml(label)}
    </text>
  </svg>`
  return Buffer.from(svg, 'utf-8')
}

// ─── QR rendering ───────────────────────────────────────────────────────────
async function renderQrPng(text: string): Promise<Buffer> {
  return await QRCode.toBuffer(text, {
    type: 'png',
    margin: 1,
    width: QR_SIZE,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#FFFFFF' },
  })
}

// ─── Main: generate the final pass image ────────────────────────────────────
export interface GeneratePassInput {
  bookingId: string
  name: string
  passTier: string
  quantity?: number
  event: Event
}

export interface GeneratePassOutput {
  buffer: Buffer
  mimeType: 'image/jpeg'
}

/**
 * Generate the final pass JPG. Uses the event poster (from poster_url) as the
 * background — resized/extended to exactly 1200×1500 — or a designed
 * fallback background if the poster is unreachable. Throws only if
 * QR_SIGNING_SECRET is unset.
 */
export async function generatePass(
  input: GeneratePassInput
): Promise<GeneratePassOutput> {
  const qrPayload = buildSignedQrPayload(input.bookingId)
  const quantity = input.quantity && input.quantity > 0 ? input.quantity : 1

  const [qrBuffer, posterBuffer] = await Promise.all([
    renderQrPng(qrPayload),
    fetchPoster(input.event.posterUrl),
  ])

  // Background: poster (cover-fit 1200×1500) or fallback
  let background: sharp.Sharp
  if (posterBuffer) {
    background = sharp(posterBuffer).resize(PASS_W, PASS_H, {
      fit: 'cover',
      position: 'top',
    })
  } else {
    background = sharp(buildFallbackBackground(input.event))
  }

  const [qrBackground, tierLabel] = [
    buildQrBackground(),
    buildTierLabel(input.passTier, quantity),
  ]

  const buffer = await background
    .composite([
      // 1. White rounded rectangle behind the QR (lower-center)
      {
        input: qrBackground,
        top: QR_TOP - QR_BG_PADDING,
        left: QR_LEFT - QR_BG_PADDING,
      },
      // 2. QR code on top of the white rectangle
      { input: qrBuffer, top: QR_TOP, left: QR_LEFT },
      // 3. Tier-label chip below the QR
      { input: tierLabel, top: LABEL_TOP, left: LABEL_LEFT },
    ])
    .jpeg({ quality: 90 })
    .toBuffer()

  return { buffer, mimeType: 'image/jpeg' }
}
