/**
 * ════════════════════════════════════════════════════════════════════════════
 *  src/lib/db.ts — single data-access module for the CSN booking site.
 *  Backed by Supabase (Postgres):
 *
 *    events   — one row per event (title/date/prices/poster URL/UPI), `active`
 *               flag drives the public site + booking
 *    bookings — full ledger, UTR-unique, status PENDING/APPROVED/REJECTED
 *
 *  ENV VARS (see .env.example):
 *    NEXT_PUBLIC_SUPABASE_URL
 *    SUPABASE_SERVICE_ROLE_KEY   — server-only, bypasses RLS
 * ════════════════════════════════════════════════════════════════════════════
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// ─── Errors ────────────────────────────────────────────────────────────────
export class SupabaseNotConfiguredError extends Error {
  code = 'SUPABASE_NOT_CONFIGURED' as const
  constructor() {
    super(
      'Supabase not configured. Set NEXT_PUBLIC_SUPABASE_URL and ' +
        'SUPABASE_SERVICE_ROLE_KEY in .env.'
    )
  }
}

export class UtrAlreadyUsedError extends Error {
  code = 'UTR_ALREADY_USED' as const
  constructor() {
    super('UTR_ALREADY_USED')
  }
}

// ─── Client (service role, server-only, lazy singleton) ─────────────────────
let cachedClient: SupabaseClient | null = null

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) return cachedClient
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) throw new SupabaseNotConfiguredError()
  cachedClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return cachedClient
}

// ─── Types ──────────────────────────────────────────────────────────────────
/** One sellable tier. kind='entry' for passes, 'table' for table bookings. */
export interface TierDef {
  name: string
  price: number
  kind: 'entry' | 'table'
}

/** Per-event palette — drives the site + pass fallback without code edits. */
export interface EventTheme {
  bg?: string
  panel?: string
  gold?: string
  red?: string
  cream?: string
  ink?: string
}

export interface Event {
  id: string
  slug: string
  title: string
  date: string
  time: string
  venue: string
  description: string
  phone1: string
  phone2: string | null
  posterUrl: string
  posters: { src: string; alt: string }[]
  prices: Record<string, number>
  tiers: TierDef[] | null
  theme: EventTheme | null
  badgeText: string | null
  coverNote: string | null
  brandLine: string | null
  footerLine: string | null
  disclaimer: string | null
  footnote: string | null
  instagramUrl: string | null
  upiId: string
  upiPayeeName: string
  active: boolean
  createdAt: string
}

interface EventRow {
  id: string
  slug: string
  title: string
  date: string
  time: string
  venue: string
  description: string
  phone1: string
  phone2: string | null
  poster_url: string
  posters?: unknown
  prices: Record<string, number>
  tiers?: TierDef[] | null
  theme?: EventTheme | null
  badge_text?: string | null
  cover_note?: string | null
  brand_line?: string | null
  footer_line?: string | null
  disclaimer?: string | null
  footnote?: string | null
  instagram_url?: string | null
  upi_id: string
  upi_payee_name: string
  active: boolean
  created_at: string
}

/** Safely turn any JSONB shape into [{ src, alt }] */
function normalizePosters(raw: unknown): { src: string; alt: string }[] {
  if (!raw) return []
  let arr: unknown = raw
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw)
    } catch {
      return []
    }
  }
  if (!Array.isArray(arr)) return []

  const out: { src: string; alt: string }[] = []
  for (const item of arr) {
    if (typeof item === 'string') {
      const src = item.trim()
      if (src) out.push({ src, alt: 'Event poster' })
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>
      const src = (obj.src || obj.url || obj.posterUrl || obj.image || '') as string
      const alt = (obj.alt || obj.title || 'Event poster') as string
      if (typeof src === 'string' && src.trim()) {
        out.push({ src: src.trim(), alt: String(alt || 'Event poster') })
      }
    }
  }
  return out
}

function rowToEvent(r: EventRow): Event {
  const posters = normalizePosters(r.posters)
  const posterUrl = r.poster_url || ''
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    date: r.date,
    time: r.time,
    venue: r.venue,
    description: r.description,
    phone1: r.phone1,
    phone2: r.phone2 ?? null,
    posterUrl,
    posters:
      posters.length > 0
        ? posters
        : posterUrl
          ? [{ src: posterUrl, alt: `${r.title} poster` }]
          : [],
    prices: r.prices || {},
    tiers: r.tiers ?? null,
    theme: r.theme ?? null,
    badgeText: r.badge_text ?? null,
    coverNote: r.cover_note ?? null,
    brandLine: r.brand_line ?? null,
    footerLine: r.footer_line ?? null,
    disclaimer: r.disclaimer ?? null,
    footnote: r.footnote ?? null,
    instagramUrl: r.instagram_url ?? null,
    upiId: r.upi_id,
    upiPayeeName: r.upi_payee_name,
    active: r.active,
    createdAt: r.created_at,
  }
}

/**
 * Rewrite Supabase Storage poster URLs to signed URLs using the service role.
 * Works for both private and public buckets and tries the `posters` bucket as
 * a fallback if the original bucket cannot sign (e.g. bucket name mismatch).
 */
async function signEventPosters(event: Event): Promise<Event> {
  try {
    const db = getSupabaseAdmin()
    const posterList = Array.isArray(event.posters) ? event.posters : []
    const posterUrl = event.posterUrl || ''

    const urlsToSign = new Set<string>()
    posterList.forEach((p) => {
      if (p?.src) urlsToSign.add(p.src)
    })
    if (posterUrl) urlsToSign.add(posterUrl)
    if (urlsToSign.size === 0) return event

    const parsed: { original: string; bucket: string; path: string }[] = []
    for (const src of urlsToSign) {
      const cleanSrc = src.split('?')[0]
      const m = cleanSrc.match(
        /\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+)$/
      )
      if (!m) continue
      const bucket = m[1]
      let path = m[2]
      try {
        path = decodeURIComponent(path)
      } catch {
        /* keep encoded */
      }
      path = path.replace(/^\/+/, '')
      parsed.push({ original: src, bucket, path })
    }
    if (parsed.length === 0) return event

    const byBucket = new Map<string, { original: string; path: string }[]>()
    for (const item of parsed) {
      const arr = byBucket.get(item.bucket) || []
      arr.push({ original: item.original, path: item.path })
      byBucket.set(item.bucket, arr)
    }

    const signedMap = new Map<string, string>()
    const EXPIRES = 60 * 60 * 24 * 30 // 30 days

    for (const [bucket, items] of byBucket.entries()) {
      const paths = Array.from(new Set(items.map((i) => i.path)))
      const signedPaths = new Map<string, string>()

      const { data, error } = await db.storage
        .from(bucket)
        .createSignedUrls(paths, EXPIRES)

      if (!error && data) {
        for (const d of data) {
          if (d.path && d.signedUrl) signedPaths.set(d.path, d.signedUrl)
        }
      }

      // Fallback: try the "posters" bucket if signing failed / returned nothing
      if (signedPaths.size === 0 && bucket !== 'posters') {
        const fallbackRes = await db.storage
          .from('posters')
          .createSignedUrls(paths, EXPIRES)
        if (!fallbackRes.error && fallbackRes.data) {
          for (const d of fallbackRes.data) {
            if (d.path && d.signedUrl) signedPaths.set(d.path, d.signedUrl)
          }
        }
      }

      for (const item of items) {
        const signed = signedPaths.get(item.path)
        if (signed) signedMap.set(item.original, signed)
      }
    }

    const signedPosters = posterList.map((p) => ({
      ...p,
      src: signedMap.get(p.src) || p.src,
    }))
    const signedPosterUrl = posterUrl
      ? signedMap.get(posterUrl) || posterUrl
      : ''

    const finalPosters =
      signedPosters.length > 0
        ? signedPosters
        : signedPosterUrl
          ? [{ src: signedPosterUrl, alt: `${event.title} poster` }]
          : []

    return {
      ...event,
      posterUrl: signedPosterUrl || finalPosters[0]?.src || '',
      posters: finalPosters,
    }
  } catch {
    return event
  }
}

/**
 * Ordered sellable tiers: the `tiers` jsonb column when present, otherwise
 * derived from the legacy `prices` map (kind='entry').
 */
export function eventTiers(event: Event): TierDef[] {
  if (event.tiers && event.tiers.length > 0) return event.tiers
  return Object.entries(event.prices).map(([name, price]) => ({
    name,
    price,
    kind: 'entry' as const,
  }))
}

export type BookingStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface Booking {
  id: string
  eventId: string
  eventTitle: string
  name: string
  phone: string
  passTier: string
  quantity: number
  expectedAmount: number
  utr: string
  status: BookingStatus
  passIssuedAt: string | null
  checkedIn: boolean
  checkedInAt: string | null
  createdAt: string
}

interface BookingRow {
  id: string
  event_id: string
  name: string
  phone: string
  pass_tier: string
  quantity: number
  expected_amount: number
  utr: string
  status: string
  pass_issued_at: string | null
  checked_in: boolean
  checked_in_at: string | null
  created_at: string
  events?: { title: string } | { title: string }[] | null
}

const BOOKING_SELECT =
  'id, event_id, name, phone, pass_tier, quantity, expected_amount, utr, status, pass_issued_at, checked_in, checked_in_at, created_at, events(title)'

function rowToBooking(r: BookingRow): Booking {
  const ev = r.events
  const eventTitle = Array.isArray(ev) ? ev[0]?.title ?? '' : ev?.title ?? ''
  return {
    id: r.id,
    eventId: r.event_id,
    eventTitle,
    name: r.name,
    phone: r.phone,
    passTier: r.pass_tier,
    quantity: r.quantity,
    expectedAmount: r.expected_amount,
    utr: r.utr,
    status: (r.status as BookingStatus) || 'PENDING',
    passIssuedAt: r.pass_issued_at ?? null,
    checkedIn: Boolean(r.checked_in),
    checkedInAt: r.checked_in_at ?? null,
    createdAt: r.created_at,
  }
}

// ─── Events ─────────────────────────────────────────────────────────────────
export async function getActiveEvent(): Promise<Event | null> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('events')
    .select('*')
    .eq('active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`Supabase: ${error.message}`)
  return data ? await signEventPosters(rowToEvent(data as EventRow)) : null
}

export async function getEventById(eventId: string): Promise<Event | null> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('events')
    .select('*')
    .eq('id', eventId)
    .maybeSingle()
  if (error) throw new Error(`Supabase: ${error.message}`)
  return data ? await signEventPosters(rowToEvent(data as EventRow)) : null
}

export async function getLatestEvent(): Promise<Event | null> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('events')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`Supabase: ${error.message}`)
  return data ? await signEventPosters(rowToEvent(data as EventRow)) : null
}

export async function setEventActive(
  eventId: string,
  active: boolean
): Promise<void> {
  const db = getSupabaseAdmin()
  const { error } = await db
    .from('events')
    .update({ active })
    .eq('id', eventId)
  if (error) throw new Error(`Supabase: ${error.message}`)
}

// ─── Booking operations ─────────────────────────────────────────────────────
function generateBookingId(): string {
  return 'csn-' + crypto.randomUUID().replace(/-/g, '').slice(0, 10)
}

export interface NewBookingInput {
  eventId: string
  name: string
  phone: string
  passTier: string
  quantity: number
  expectedAmount: number
  utr: string
}

export async function createBooking(input: NewBookingInput): Promise<Booking> {
  const db = getSupabaseAdmin()
  const id = generateBookingId()

  const { data, error } = await db
    .from('bookings')
    .insert({
      id,
      event_id: input.eventId,
      name: input.name,
      phone: input.phone,
      pass_tier: input.passTier,
      quantity: input.quantity,
      expected_amount: input.expectedAmount,
      utr: input.utr,
      status: 'PENDING',
    })
    .select(BOOKING_SELECT)
    .single()

  if (error) {
    if (error.code === '23505') throw new UtrAlreadyUsedError()
    throw new Error(`Supabase: ${error.message}`)
  }
  return rowToBooking(data as unknown as BookingRow)
}

export async function getBookingById(id: string): Promise<Booking | null> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('bookings')
    .select(BOOKING_SELECT)
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`Supabase: ${error.message}`)
  return data ? rowToBooking(data as unknown as BookingRow) : null
}

export async function getAllBookings(): Promise<Booking[]> {
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('bookings')
    .select(BOOKING_SELECT)
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error) throw new Error(`Supabase: ${error.message}`)
  return (data || []).map((r) => rowToBooking(r as unknown as BookingRow))
}

export async function updateBookingStatus(
  id: string,
  status: BookingStatus
): Promise<void> {
  const db = getSupabaseAdmin()
  const { error } = await db.from('bookings').update({ status }).eq('id', id)
  if (error) throw new Error(`Supabase: ${error.message}`)
}

export async function markPassIssued(id: string): Promise<void> {
  const db = getSupabaseAdmin()
  const { error } = await db
    .from('bookings')
    .update({ pass_issued_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw new Error(`Supabase: ${error.message}`)
}

export async function checkInBooking(id: string): Promise<void> {
  const db = getSupabaseAdmin()
  const { error } = await db
    .from('bookings')
    .update({ checked_in: true, checked_in_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw new Error(`Supabase: ${error.message}`)
}

// ─── Server-side price lookup ───────────────────────────────────────────────
export async function computeExpectedAmount(
  tier: string,
  quantity: number
): Promise<{ amount: number; event: Event } | null> {
  const event = await getActiveEvent()
  if (!event) return null
  const def = eventTiers(event).find((t) => t.name === tier)
  if (!def) return null
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) return null
  return { amount: def.price * quantity, event }
}
