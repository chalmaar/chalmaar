/**
 * ════════════════════════════════════════════════════════════════════════════
 *  scripts/test.mjs — CSN Events test suite
 *
 *  Run with:  bun scripts/test.mjs [baseUrl]
 *
 *  Three groups:
 *    A. UNIT  — pass pipeline + HMAC security (no env needed beyond the
 *               test QR secret this script injects)
 *    B. HTTP  — API endpoints against a running dev server (default
 *               http://localhost:3000)
 *    C. DB    — Supabase-backed tests; auto-skipped unless
 *               SUPABASE_SERVICE_ROLE_KEY is set in .env
 * ════════════════════════════════════════════════════════════════════════════
 */

process.env.QR_SIGNING_SECRET ||= 'test-only-signing-secret-0123456789abcdef'

const BASE = process.argv[2] || 'http://localhost:3000'

let passed = 0
let failed = 0
const failures = []

async function test(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  ✓ ${name}`)
  } catch (err) {
    failed++
    failures.push({ name, err })
    console.log(`  ✗ ${name} — ${err instanceof Error ? err.message : String(err)}`)
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed')
}

// ── Unit imports (bun transpiles TS on the fly) ─────────────────────────────
const { signBookingId, buildSignedQrPayload, validateSignedQrPayload, generatePass } =
  await import('../src/lib/pass-generator.ts')
const sharp = (await import('sharp')).default

const syntheticEvent = {
  id: '00000000-0000-0000-0000-000000000000',
  slug: 'test',
  title: 'BOILER ROOM',
  date: '2026-12-25',
  time: '7:00 PM Onwards',
  venue: 'UNAA Sky Bar, Beed Bypass Road, Chh. Sambhajinagar',
  description: 'Synthetic test event',
  phone1: '9923973380',
  phone2: '8180044118',
  posterUrl: '',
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

console.log('\n══ A. UNIT — pass pipeline + HMAC security ══\n')

await test('A1. HMAC signature is deterministic + 16 hex chars', () => {
  const a = signBookingId('csn-abc123')
  const b = signBookingId('csn-abc123')
  assert(a === b, 'same input must give same sig')
  assert(/^[0-9a-f]{16}$/.test(a), `expected 16 hex chars, got "${a}"`)
})

await test('A2. Signed QR payload round-trips', () => {
  const payload = buildSignedQrPayload('csn-xyz789')
  const v = validateSignedQrPayload(payload)
  assert(v.ok && v.bookingId === 'csn-xyz789', `validation failed: ${JSON.stringify(v)}`)
})

await test('A3. Tampered signature is rejected (BAD_SIGNATURE)', () => {
  const payload = buildSignedQrPayload('csn-xyz789')
  const tampered = payload.slice(0, -1) + (payload.endsWith('0') ? '1' : '0')
  const v = validateSignedQrPayload(tampered)
  assert(!v.ok && v.error === 'BAD_SIGNATURE', `expected BAD_SIGNATURE, got ${JSON.stringify(v)}`)
})

await test('A4. Malformed QR payload is rejected (MALFORMED)', () => {
  for (const bad of ['', 'no-colon', 'a:b:c', ':123', 'abc:']) {
    const v = validateSignedQrPayload(bad)
    assert(!v.ok && v.error === 'MALFORMED', `"${bad}" should be MALFORMED`)
  }
})

await test('A5. Pass generates 1200×1500 JPEG with fallback background', async () => {
  const { buffer, mimeType } = await generatePass({
    bookingId: 'csn-test00001',
    name: 'Test Guest',
    passTier: 'Couple Pass',
    quantity: 2,
    event: syntheticEvent,
  })
  assert(mimeType === 'image/jpeg', 'expected image/jpeg')
  assert(buffer.length > 20_000, `pass too small (${buffer.length} bytes)`)
  const meta = await sharp(buffer).metadata()
  assert(meta.width === 1200 && meta.height === 1500, `expected 1200×1500, got ${meta.width}×${meta.height}`)
  assert(meta.format === 'jpeg', `expected jpeg, got ${meta.format}`)
})

await test('A6. Pass QR decodes back to the signed payload', async () => {
  const jsQR = (await import('jsqr')).default
  const { buffer } = await generatePass({
    bookingId: 'csn-decode01',
    name: 'Decoder',
    passTier: 'Female Pass',
    quantity: 1,
    event: syntheticEvent,
  })
  const { data, info } = await sharp(buffer)
    .resize({ width: 1024, withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const code = jsQR(new Uint8ClampedArray(data), info.width, info.height, {
    inversionAttempts: 'attemptBoth',
  })
  assert(code?.data, 'QR not decodable from generated pass')
  const v = validateSignedQrPayload(code.data)
  assert(v.ok && v.bookingId === 'csn-decode01', `decoded QR invalid: ${code.data}`)
})

await test('A7. Two passes for different bookings have different QRs', async () => {
  const p1 = await generatePass({ bookingId: 'csn-aaaa00001', name: 'A', passTier: 'Male Pass', event: syntheticEvent })
  const p2 = await generatePass({ bookingId: 'csn-bbbb00001', name: 'B', passTier: 'Male Pass', event: syntheticEvent })
  assert(!p1.buffer.equals(p2.buffer), 'passes should differ')
})

await test('A8. Table-tier pass generates and decodes (theme fallback)', async () => {
  const { buffer, mimeType } = await generatePass({
    bookingId: 'csn-table0001',
    name: 'Table Guest',
    passTier: 'Standing Table',
    quantity: 1,
    event: syntheticEvent,
  })
  assert(mimeType === 'image/jpeg', 'expected image/jpeg')
  const meta = await sharp(buffer).metadata()
  assert(meta.width === 1200 && meta.height === 1500, `expected 1200×1500, got ${meta.width}×${meta.height}`)
  const jsQR = (await import('jsqr')).default
  const { data, info } = await sharp(buffer)
    .resize({ width: 1024, withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const code = jsQR(new Uint8ClampedArray(data), info.width, info.height, {
    inversionAttempts: 'attemptBoth',
  })
  assert(code?.data, 'QR not decodable from table-tier pass')
  const v = validateSignedQrPayload(code.data)
  assert(v.ok && v.bookingId === 'csn-table0001', `decoded QR invalid: ${code.data}`)
})

console.log('\n══ B. HTTP — API endpoints (dev server) ══\n')

async function getJson(path) {
  const res = await fetch(BASE + path)
  return { status: res.status, body: await res.json().catch(() => null) }
}

await test('B1. GET / — homepage renders', async () => {
  const res = await fetch(BASE + '/')
  const html = await res.text()
  assert(res.status === 200, `expected 200, got ${res.status}`)
  assert(html.includes('BOILER ROOM') || html.includes('CSN'), 'page should mention the event')
})

await test('B2. GET /api/event — responds (event or clean 503 when DB unset)', async () => {
  const { status, body } = await getJson('/api/event')
  assert([200, 503].includes(status), `expected 200/503, got ${status}`)
  assert(body && typeof body.ok === 'boolean', 'body should have ok field')
  if (body?.event) {
    const e = body.event
    assert(e.title === 'BOILER ROOM', `title should be BOILER ROOM, got "${e.title}"`)
    assert(e.prices['Male Pass'] === 2000, 'Male Pass should be 2000')
    assert(e.prices['Couple Pass'] === 2500, 'Couple Pass should be 2500')
    assert(e.prices['Female Pass'] === 1000, 'Female Pass should be 1000')
    assert(e.prices['Standing Table'] === 20000, 'Standing Table should be 20000')
    assert(e.prices['Seating Table'] === 40000, 'Seating Table should be 40000')
    assert(Array.isArray(e.tiers) && e.tiers.length === 5, 'tiers array with 5 tiers')
    assert(e.upiId === '9359248812@ybl', 'UPI id mismatch')
  }
})

await test('B3. GET /api/qr — 300×300 PNG UPI QR', async () => {
  const res = await fetch(`${BASE}/api/qr?pa=9359248812@ybl&am=4000`)
  assert(res.status === 200, `expected 200, got ${res.status}`)
  assert(res.headers.get('content-type') === 'image/png', 'expected image/png')
  const buf = Buffer.from(await res.arrayBuffer())
  const meta = await sharp(buf).metadata()
  assert(meta.format === 'png' && meta.width === 300 && meta.height === 300, `expected 300×300 png`)
})

await test('B4. GET /api/qr — rejects bad params', async () => {
  const r1 = await fetch(`${BASE}/api/qr?pa=&am=`)
  assert(r1.status === 400, 'empty params → 400')
  const r2 = await fetch(`${BASE}/api/qr?pa=x&am=abc`)
  assert(r2.status === 400, 'non-numeric amount → 400')
})

  await test('B5. GET /api/qr — QR content is the upi:// deep link', async () => {
  const res = await fetch(`${BASE}/api/qr?pa=9359248812@ybl&am=999`)
  const buf = Buffer.from(await res.arrayBuffer())
  const jsQR = (await import('jsqr')).default
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
  const code = jsQR(new Uint8ClampedArray(data), info.width, info.height)
  assert(code?.data?.includes('upi://pay?pa=9359248812%40ybl'), `QR content wrong: ${code?.data}`)
  assert(code?.data?.includes('am=999'), 'amount missing in QR')
})

await test('B6. GET /api/test-pass — debug pass endpoint works', async () => {
  const res = await fetch(`${BASE}/api/test-pass?tier=Couple%20Pass&qty=2`)
  assert(res.status === 200, `expected 200, got ${res.status}`)
  assert(res.headers.get('content-type') === 'image/jpeg', 'expected image/jpeg')
  const buf = Buffer.from(await res.arrayBuffer())
  const meta = await sharp(buf).metadata()
  assert(meta.width === 1200 && meta.height === 1500, 'expected 1200×1500')
})

await test('B7. GET /api/pass/<id> — rejects without valid sig (403)', async () => {
  const { status } = await getJson('/api/pass/csn-hacked0001')
  assert(status === 403, `expected 403 without sig, got ${status}`)
  const { status: s2 } = await getJson('/api/pass/csn-hacked0001?sig=deadbeefdeadbeef')
  assert(s2 === 403, `expected 403 with bad sig, got ${s2}`)
})

await test('B8. POST /api/book — validates fields', async () => {
  const res = await fetch(`${BASE}/api/book`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'X', phone: '123', passTier: 'Nope', quantity: 99, utr: '1' }),
  })
  const j = await res.json()
  assert(res.status === 400, `expected 400, got ${res.status}`)
  assert(typeof j.error === 'string', 'should return an error code')
})

await test('B9. POST /api/telegram (GET liveness) — webhook route is live', async () => {
  const { status, body } = await getJson('/api/telegram')
  assert(status === 200 && body.ok === true, 'liveness check should return ok')
})

console.log('\n══ C. DB — Supabase-backed (needs .env keys) ══\n')

const hasDb =
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY

if (!hasDb) {
  console.log('  ⏭ SKIPPED — set NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in .env to run:')
  console.log('     · C1 active event lookup · C2 booking create · C3 UTR replay block')
  console.log('     · C4 approve → pass URL · C5 eventclose/eventopen · C6 regenerate · C7 status')
} else {
  const db = await import('../src/lib/db.ts')

  await test('C1. getActiveEvent returns Boiler Room with correct tiers', async () => {
    const e = await db.getActiveEvent()
    assert(e, 'no active event')
    assert(e.title === 'BOILER ROOM', `title: ${e.title}`)
    assert(e.prices['Male Pass'] === 2000, 'male price')
    assert(e.prices['Couple Pass'] === 2500, 'couple price')
    assert(e.prices['Female Pass'] === 1000, 'female price')
    assert(e.prices['Standing Table'] === 20000, 'standing table price')
    assert(e.prices['Seating Table'] === 40000, 'seating table price')
    assert(e.upiId === '9359248812@ybl', 'upi id')
    const tiers = db.eventTiers(e)
    assert(tiers.length === 5, '5 tiers')
    assert(tiers.some((t) => t.kind === 'table'), 'table tier present')
  })

  const TEST_UTR = String(Date.now()).slice(-12)

  await test('C2. Booking created + stored PENDING', async () => {
    const b = await db.createBooking({
      eventId: (await db.getActiveEvent()).id,
      name: 'Test',
      phone: '9876543210',
      passTier: 'Male Pass',
      quantity: 2,
      expectedAmount: 4000,
      utr: TEST_UTR,
    })
    const fetched = await db.getBookingById(b.id)
    assert(fetched?.status === 'PENDING', 'status should be PENDING')
    assert(fetched?.expectedAmount === 4000, 'amount mismatch')
    globalThis.__bookingId = b.id
  })

  await test('C3. UTR replay is blocked (unique constraint)', async () => {
    let threw = false
    try {
      await db.createBooking({
        eventId: (await db.getActiveEvent()).id,
        name: 'Test2',
        phone: '9876543211',
        passTier: 'Female Pass',
        quantity: 1,
        expectedAmount: 1000,
        utr: TEST_UTR,
      })
    } catch (e) {
      threw = e.code === 'UTR_ALREADY_USED'
    }
    assert(threw, 'duplicate UTR should throw UtrAlreadyUsedError')
  })

  await test('C4. Approve flow: status + pass URL serve', async () => {
    const id = globalThis.__bookingId
    await db.updateBookingStatus(id, 'APPROVED')
    await db.markPassIssued(id)
    const b = await db.getBookingById(id)
    assert(b.status === 'APPROVED', 'should be approved')
    assert(b.passIssuedAt, 'pass_issued_at should be set')
    const { signBookingId } = await import('../src/lib/pass-generator.ts')
    const res = await fetch(`${BASE}/api/pass/${id}?sig=${signBookingId(id)}`)
    assert(res.status === 200, `pass should serve, got ${res.status}`)
    const buf = Buffer.from(await res.arrayBuffer())
    const meta = await sharp(buf).metadata()
    assert(meta.width === 1200, 'pass dimensions')
  })

  await test('C5. eventclose → active=false; eventopen → active=true (bug fix)', async () => {
    const before = await db.getLatestEvent()
    assert(before, 'latest event exists')
    await db.setEventActive(before.id, false)
    const closed = await db.getActiveEvent()
    assert(closed === null, 'getActiveEvent should be null after close')
    // THE FIX: /eventopen must find the closed event via getLatestEvent
    const latest = await db.getLatestEvent()
    assert(latest?.id === before.id, 'getLatestEvent must still find the closed event')
    await db.setEventActive(latest.id, true)
    const reopened = await db.getActiveEvent()
    assert(reopened?.id === before.id, 'event should be reopened')
  })

  await test('C6. Regenerate: markPassIssued updates timestamp', async () => {
    const id = globalThis.__bookingId
    const before = (await db.getBookingById(id)).passIssuedAt
    await new Promise((r) => setTimeout(r, 1100))
    await db.markPassIssued(id)
    const after = (await db.getBookingById(id)).passIssuedAt
    assert(after > before, 'pass_issued_at should advance')
  })

  await test('C7. Gate check-in flow', async () => {
    const id = globalThis.__bookingId
    const b = await db.getBookingById(id)
    assert(b.status === 'APPROVED' && !b.checkedIn, 'preconditions')
    await db.checkInBooking(id)
    const checked = await db.getBookingById(id)
    assert(checked.checkedIn === true, 'checked_in should be true')
    assert(checked.checkedInAt, 'checked_in_at should be set')
  })

  await test('C8. Cleanup test booking', async () => {
    // test booking left APPROVED + checked-in on purpose? No — remove it.
    const id = globalThis.__bookingId
    const sb = db.getSupabaseAdmin()
    const { error } = await sb.from('bookings').delete().eq('id', id)
    assert(!error, `delete failed: ${error?.message}`)
    const gone = await db.getBookingById(id)
    assert(gone === null, 'booking should be gone')
  })
}

// ── Summary ─────────────────────────────────────────────────────────────────
console.log(`\n${'═'.repeat(52)}`)
console.log(`  ${passed} passed, ${failed} failed${!hasDb ? ' (DB tests skipped)' : ''}`)
console.log('═'.repeat(52))
if (failed > 0) process.exit(1)
