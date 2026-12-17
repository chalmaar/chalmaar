'use client'

import { useState, useEffect, type CSSProperties } from 'react'

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

// ─── Types ───────────────────────────────────────────────────────────────────
interface Tier {
  name: string
  price: number
  kind: 'entry' | 'table'
}

interface Theme {
  bg?: string
  panel?: string
  gold?: string
  red?: string
  cream?: string
  ink?: string
}

interface PosterItem {
  src: string
  alt: string
}

export interface EventConfig {
  title: string
  date: string
  time: string
  venue: string
  description: string
  phone1: string
  phone2?: string | null
  posterUrl: string
  posters?: PosterItem[]
  tiers: Tier[]
  upiId: string
  upiPayeeName: string
  badgeText?: string | null
  coverNote?: string | null
  brandLine?: string | null
  footerLine?: string | null
  disclaimer?: string | null
  footnote?: string | null
  instagramUrl?: string | null
  theme?: Theme | null
}

// ─── Fallback config (only used if the server didn't pass initialEvent) ────
const FALLBACK_CONFIG: EventConfig = {
  title: 'BOILER ROOM',
  date: '2026-12-25',
  time: '6:00 PM Onwards',
  venue: 'UNAA Sky Bar, Beed Bypass Road, Chhatrapati Sambhajinagar',
  description:
    'This Christmas, the first-ever Boiler Room experience lands in Chh. Sambhajinagar. One night of raw sound at UNAA Sky Bar — entry passes and table bookings, full cover on every tier.',
  phone1: '9923973380',
  phone2: '8180044118',
  posterUrl:
    'https://eoqzqqxjwtktoxxwnypn.supabase.co/storage/v1/object/public/passes/christmas%20party%20poster.jpg',
  posters: [
    {
      src: 'https://eoqzqqxjwtktoxxwnypn.supabase.co/storage/v1/object/public/passes/christmas%20party%20poster.jpg',
      alt: 'Boiler Room — Main Poster',
    },
    {
      src: 'https://eoqzqqxjwtktoxxwnypn.supabase.co/storage/v1/object/public/passes/CHRISTMAS%202.jpg',
      alt: 'Boiler Room — Poster 2',
    },
    {
      src: 'https://eoqzqqxjwtktoxxwnypn.supabase.co/storage/v1/object/public/passes/CHRISTMAS%203.jpg',
      alt: 'Boiler Room — Poster 3',
    },
    {
      src: 'https://eoqzqqxjwtktoxxwnypn.supabase.co/storage/v1/object/public/passes/CHRISTMAS%204.jpg',
      alt: 'Boiler Room — Poster 4',
    },
    {
      src: 'https://eoqzqqxjwtktoxxwnypn.supabase.co/storage/v1/object/public/passes/CHRISTMAS%205.jpg',
      alt: 'Boiler Room — Poster 5',
    },
    {
      src: 'https://eoqzqqxjwtktoxxwnypn.supabase.co/storage/v1/object/public/passes/CHRISTMAS%206.jpg',
      alt: 'Boiler Room — Poster 6',
    },
  ],
  tiers: [
    { name: 'Couple Pass', price: 2500, kind: 'entry' },
    { name: 'Female Pass', price: 1000, kind: 'entry' },
    { name: 'Standing Table', price: 20000, kind: 'table' },
    { name: 'Seating Table', price: 30000, kind: 'table' },
  ],
  upiId: '9359248812@ybl',
  upiPayeeName: 'CSN Signature Events',
  badgeText: 'FIRST EVER · TICKETS LIVE',
  coverNote: 'FULL COVER ON ALL PASSES & TABLES · LIMITED AVAILABILITY',
  brandLine: '[ CSN SIGNATURE EVENTS ® ]',
  footerLine: 'UPI VERIFIED · PASSES ON WHATSAPP',
  disclaimer:
    'Boiler Room is a themed music party organized purely for entertainment and fun. Entry subject to venue rules; management reserves the right of admission.',
  footnote: 'Exclusive sound by SUDHANSHU',
  instagramUrl: 'https://www.instagram.com/csnsignaturevents/',
  theme: {
    bg: '#07130D',
    panel: '#0C2318',
    gold: '#D4AF37',
    red: '#C8102E',
    cream: '#FFF6E3',
    ink: '#0B1D13',
  },
}

function inr(n: number) {
  return '₹' + Number(n).toLocaleString('en-IN')
}

function parsePosters(raw: unknown, fallbackTitle: string): PosterItem[] {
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

  const out: PosterItem[] = []
  for (const item of arr) {
    if (typeof item === 'string') {
      const src = item.trim()
      if (src) out.push({ src, alt: `${fallbackTitle} poster` })
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>
      const rawSrc = obj.src ?? obj.url ?? obj.posterUrl ?? obj.image ?? ''
      const rawAlt = obj.alt ?? obj.title ?? `${fallbackTitle} poster`
      const src = typeof rawSrc === 'string' ? rawSrc.trim() : ''
      if (src) {
        out.push({
          src,
          alt: typeof rawAlt === 'string' && rawAlt.trim() ? rawAlt.trim() : `${fallbackTitle} poster`,
        })
      }
    }
  }
  return out
}

type StatusKind = 'error' | 'success' | 'info'

export default function HomeClient({
  initialEvent,
}: {
  initialEvent?: EventConfig | null
}) {
  const [isDesktop, setIsDesktop] = useState(false)
  const [isTablet, setIsTablet] = useState(false)

  // If server passed initialEvent (object OR null), use it. Otherwise fall
  // back to FALLBACK_CONFIG and fetch /api/event on mount.
  const [EVENT, setEVENT] = useState<EventConfig>(initialEvent ?? FALLBACK_CONFIG)
  const [eventClosed, setEventClosed] = useState(initialEvent === null)

  // ─── Poster list (derived fresh from EVENT) ─────────────────────────────────
  const POSTERS: PosterItem[] = (() => {
    const parsed = parsePosters(EVENT.posters, EVENT.title)
    if (parsed.length > 0) return parsed
    const single = typeof EVENT.posterUrl === 'string' ? EVENT.posterUrl.trim() : ''
    if (single) return [{ src: single, alt: `${EVENT.title} poster` }]
    return []
  })()

  const [posterIdx, setPosterIdx] = useState(0)

  useEffect(() => {
    if (POSTERS.length <= 1) return
    const t = setInterval(() => {
      setPosterIdx((i) => (i + 1) % POSTERS.length)
    }, 4500)
    return () => clearInterval(t)
  }, [POSTERS.length])

  useEffect(() => {
    if (POSTERS.length === 0) {
      if (posterIdx !== 0) setPosterIdx(0)
    } else if (posterIdx >= POSTERS.length) {
      setPosterIdx(0)
    }
  }, [POSTERS.length, posterIdx])

  useEffect(() => {
    const update = () => {
      setIsDesktop(window.innerWidth >= 1024)
      setIsTablet(window.innerWidth >= 640)
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  // Only fetch from the API if the server did NOT pass initialEvent.
  useEffect(() => {
    if (initialEvent !== undefined) return

    fetch('/api/event')
      .then((r) => r.json())
      .then((j) => {
        if (j.ok && j.event) {
          const e = j.event
          const fetchedPosters = parsePosters(e.posters, e.title || 'Event')
          const fetchedPosterUrl =
            typeof e.posterUrl === 'string' ? e.posterUrl.trim() : ''

          setEVENT({
            title: e.title,
            date: e.date,
            time: e.time,
            venue: e.venue,
            description: e.description,
            phone1: e.phone1,
            phone2: e.phone2,
            posterUrl: fetchedPosterUrl,
            posters:
              fetchedPosters.length > 0
                ? fetchedPosters
                : fetchedPosterUrl
                  ? [{ src: fetchedPosterUrl, alt: `${e.title} poster` }]
                  : [],
            tiers:
              Array.isArray(e.tiers) && e.tiers.length > 0
                ? e.tiers
                : Object.entries(e.prices || {}).map(([name, price]) => ({
                    name,
                    price: Number(price),
                    kind: 'entry' as const,
                  })),
            upiId: e.upiId,
            upiPayeeName: e.upiPayeeName,
            badgeText: e.badgeText ?? null,
            coverNote: e.coverNote ?? null,
            brandLine: e.brandLine ?? null,
            footerLine: e.footerLine ?? null,
            disclaimer: e.disclaimer ?? null,
            footnote: e.footnote ?? null,
            instagramUrl: e.instagramUrl ?? null,
            theme: e.theme ?? null,
          })
          setEventClosed(false)
        } else if (j.ok && j.event === null) {
          setEventClosed(true)
        }
      })
      .catch(() => {
        /* keep fallback config */
      })
  }, [initialEvent])

  const T = {
    bg: EVENT.theme?.bg || '#141414',
    panel: EVENT.theme?.panel || '#1a1a1a',
    gold: EVENT.theme?.gold || '#c9a84c',
    red: EVENT.theme?.red || '#FF7145',
    cream: EVENT.theme?.cream || '#FFFBEA',
    ink: EVENT.theme?.ink || '#141414',
  }

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [tier, setTier] = useState('')
  const [qty, setQty] = useState(1)
  const [utr, setUtr] = useState('')
  const [statusHtml, setStatusHtml] = useState('')
  const [statusKind, setStatusKind] = useState<StatusKind>('info')
  const [submitting, setSubmitting] = useState(false)

  const incQty = () => setQty((q) => Math.min(10, q + 1))
  const decQty = () => setQty((q) => Math.max(1, q - 1))

  const entryTiers = EVENT.tiers.filter((t) => t.kind !== 'table')
  const tableTiers = EVENT.tiers.filter((t) => t.kind === 'table')
  const priceOf = (tierName: string) =>
    EVENT.tiers.find((t) => t.name === tierName)?.price || 0
  const total = tier ? priceOf(tier) * qty : 0

  const eventDate = new Date(EVENT.date + 'T12:00:00')

  const showStatus = (html: string, kind: StatusKind) => {
    setStatusHtml(html)
    setStatusKind(kind)
  }

  const handleDownloadQr = async () => {
    try {
      const res = await fetch(
        `/api/qr?pa=${encodeURIComponent(EVENT.upiId)}&am=${total}`
      )
      const blob = await res.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${EVENT.title
        .toLowerCase()
        .replace(/\s+/g, '-')}-upi-qr-inr${total}.png`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(a.href)
    } catch {
      showStatus(
        '⚠️ Could not download the QR — take a screenshot of it instead.',
        'error'
      )
    }
  }

  const handleSubmit = async () => {
    if (name.trim().length < 2)
      return showStatus('⚠️ Enter name (min 2 letters, max 15).', 'error')
    if (!/^[A-Za-z\s]{2,15}$/.test(name.trim()))
      return showStatus('⚠️ Name must be letters only (2–15 chars).', 'error')
    if (!/^[6-9]\d{9}$/.test(phone.trim()))
      return showStatus('⚠️ Invalid WhatsApp (10-digit, starts 6-9).', 'error')
    if (!tier) return showStatus('⚠️ Select a pass tier.', 'error')
    if (!Number.isInteger(qty) || qty < 1 || qty > 10)
      return showStatus('⚠️ Quantity must be 1–10.', 'error')
    if (!/^\d{12}$/.test(utr.trim()))
      return showStatus('⚠️ UTR must be 12 digits.', 'error')

    setSubmitting(true)
    showStatus('Submitting booking…', 'info')

    try {
      const res = await fetch('/api/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          passTier: tier,
          quantity: qty,
          utr: utr.trim(),
        }),
      })
      const j = await res.json()

      if (j.ok) {
        showStatus(
          `✅ Booking ${j.bookingId} • ${inr(j.expectedAmount)} locked. ${j.message}`,
          'success'
        )
        setName('')
        setPhone('')
        setTier('')
        setQty(1)
        setUtr('')
      } else {
        const errorMap: Record<string, string> = {
          MISSING_FIELDS: '⚠️ Please fill all fields.',
          INVALID_NAME: '⚠️ Name must be letters only (2–15 chars).',
          INVALID_PHONE: '⚠️ Invalid WhatsApp number.',
          INVALID_TIER_OR_EVENT_CLOSED: '🚫 Bookings are closed for this event.',
          INVALID_QUANTITY: '⚠️ Quantity must be 1–10.',
          INVALID_UTR: '⚠️ UTR must be exactly 12 digits.',
          UTR_ALREADY_USED:
            '🚫 This UTR was already used. If this is a mistake, contact us on WhatsApp.',
          SERVER_ERROR: '⚠️ Server error. Please retry or contact us.',
          SUPABASE_NOT_CONFIGURED:
            '⚠️ Booking backend not configured. Contact us.',
          INVALID_JSON: '⚠️ Invalid request. Please retry.',
        }
        showStatus(errorMap[j.error] || `⚠️ ${j.error}`, 'error')
      }
    } catch {
      showStatus('⚠️ Network error. Check your connection and retry.', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const statusBg: Record<StatusKind, string> = {
    error: '#FF422E',
    success: '#7CE8C8',
    info: T.cream,
  }
  const statusFg: Record<StatusKind, string> = {
    error: '#fff',
    success: '#121212',
    info: T.ink,
  }

  const tierButton = (t: Tier) => {
    const selected = tier === t.name
    return (
      <button
        key={t.name}
        type="button"
        onClick={() => {
          setTier(t.name)
          setQty(1)
        }}
        style={{
          padding: '10px 12px',
          borderRadius: '12px',
          border: selected
            ? `2px solid ${T.ink}`
            : `1px solid ${hexAlpha(T.gold, 0.45)}`,
          background: selected ? T.gold : T.cream,
          boxShadow: selected ? '0 6px 16px rgba(20,20,20,0.2)' : 'none',
          cursor: 'pointer',
          textAlign: 'left',
          transition: 'transform 0.12s ease, background 0.12s ease',
        }}
      >
        <div
          style={{
            fontFamily: '"IBM Plex Mono", monospace',
            fontSize: '10px',
            fontWeight: 700,
            color: '#575757',
            letterSpacing: '0.5px',
          }}
        >
          {t.name.toUpperCase()}
        </div>
        <div
          className="font-display"
          style={{ fontSize: '20px', marginTop: '2px', color: T.ink }}
        >
          {inr(t.price)}
        </div>
      </button>
    )
  }

  if (eventClosed) {
    return (
      <div
        className="bg-pattern"
        style={{
          minHeight: '100vh',
          color: T.cream,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          textAlign: 'center',
        }}
      >
        <style>{makeGlobalCss(T)}</style>
        <div
          className="font-display"
          style={{
            fontSize: '42px',
            textTransform: 'uppercase',
            color: T.gold,
          }}
        >
          House Closed
        </div>
        <div
          style={{
            marginTop: '12px',
            fontSize: '15px',
            color: hexAlpha(T.cream, 0.75),
            maxWidth: '420px',
            lineHeight: 1.6,
          }}
        >
          There&apos;s no live event right now. Follow{' '}
          <a
            href={
              EVENT.instagramUrl ||
              'https://www.instagram.com/csnsignaturevents/'
            }
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: T.gold, fontWeight: 600 }}
          >
            @csnsignaturevents
          </a>{' '}
          for the next one.
        </div>
        <a
          href={`https://wa.me/91${EVENT.phone1}`}
          style={{ ...phonePillStyle(T), marginTop: '20px' }}
        >
          📞 WhatsApp us
        </a>
      </div>
    )
  }

  const activeIdx = POSTERS.length > 0 && posterIdx < POSTERS.length ? posterIdx : 0

  return (
    <div
      className="bg-pattern"
      style={{
        width: '100vw',
        height: isDesktop ? '100vh' : 'auto',
        minHeight: '100vh',
        overflow: isDesktop ? 'hidden' : 'visible',
        color: T.cream,
        position: 'relative',
      }}
    >
      <style>{makeGlobalCss(T)}</style>

      {isDesktop && (
        <>
          <div
            className="float-shape"
            style={{
              position: 'absolute',
              top: '15%',
              right: '8%',
              fontSize: '28px',
              zIndex: 0,
              color: T.gold,
              animationDelay: '0s',
              opacity: 0.65,
            }}
          >
            ❄
          </div>
          <div
            className="float-shape"
            style={{
              position: 'absolute',
              bottom: '20%',
              left: '32%',
              fontSize: '22px',
              zIndex: 0,
              color: T.red,
              animationDelay: '1.5s',
              opacity: 0.55,
            }}
          >
            ❄
          </div>
          <div
            className="float-shape"
            style={{
              position: 'absolute',
              top: '60%',
              right: '42%',
              fontSize: '18px',
              zIndex: 0,
              color: T.cream,
              animationDelay: '3s',
              opacity: 0.5,
            }}
          >
            ❄
          </div>
          <div
            className="float-shape"
            style={{
              position: 'absolute',
              bottom: '10%',
              right: '15%',
              fontSize: '24px',
              zIndex: 0,
              color: T.gold,
              animationDelay: '2s',
              opacity: 0.5,
            }}
          >
            ❄
          </div>
          <div
            className="float-shape"
            style={{
              position: 'absolute',
              top: '30%',
              left: '6%',
              fontSize: '16px',
              zIndex: 0,
              color: T.cream,
              animationDelay: '4s',
              opacity: 0.4,
            }}
          >
            ❄
          </div>
        </>
      )}

      {/* TOP BAR */}
      <header
        style={{
          borderBottom: `1px solid ${hexAlpha(T.cream, 0.12)}`,
          background: hexAlpha(T.bg, 0.85),
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          padding: '0 16px',
          height: '56px',
          position: 'sticky',
          top: 0,
          zIndex: 40,
        }}
      >
        <a
          href="/"
          style={{
            fontFamily: '"IBM Plex Mono", monospace',
            fontSize: isTablet ? '11px' : '9px',
            fontWeight: 700,
            letterSpacing: '0.5px',
            textDecoration: 'none',
            color: T.cream,
            background: hexAlpha(T.cream, 0.08),
            padding: '6px 12px',
            borderRadius: '999px',
            border: `1px solid ${hexAlpha(T.cream, 0.15)}`,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flexShrink: 1,
            minWidth: 0,
          }}
        >
          {isTablet
            ? EVENT.brandLine || '[ CSN SIGNATURE EVENTS ® ]'
            : '[ CSN EVENTS ® ]'}
        </a>
        <nav
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexShrink: 0,
          }}
        >
          <a
            href={
              EVENT.instagramUrl ||
              'https://www.instagram.com/csnsignaturevents/'
            }
            target="_blank"
            rel="noopener noreferrer"
            style={{
              ...navBtnStyle(T.gold),
              color: T.ink,
              padding: isTablet ? '6px 12px' : '6px 10px',
              fontSize: isTablet ? '10px' : '9px',
            }}
          >
            {isTablet ? 'Instagram ↗' : 'IG ↗'}
          </a>
          <a
            href="#booking"
            style={{
              ...navBtnStyle(T.red),
              color: T.cream,
              padding: isTablet ? '6px 12px' : '6px 10px',
              fontSize: isTablet ? '10px' : '9px',
            }}
          >
            Book ❄
          </a>
        </nav>
      </header>

      <main
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr',
          gap: '12px',
          padding: '16px',
          height: isDesktop ? 'calc(100vh - 56px)' : 'auto',
          minHeight: isDesktop ? undefined : 'calc(100vh - 56px)',
          overflow: isDesktop ? 'auto' : 'visible',
        }}
      >
        <section
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            minHeight: 0,
            overflow: isDesktop ? 'auto' : 'visible',
          }}
        >
          {/* ═══ POSTER CAROUSEL ═══ */}
          {POSTERS.length > 0 && (
            <div
              style={{
                flexShrink: 0,          // ← prevents desktop flex collapse
                position: 'relative',
                border: `1px solid ${hexAlpha(T.cream, 0.15)}`,
                borderRadius: '24px',
                boxShadow: '0 16px 32px -8px rgba(0, 0, 0, 0.4)',
                background: T.panel,
                overflow: 'hidden',
                padding: '10px',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: isDesktop ? '520px' : '420px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {POSTERS.map((p, i) => (
                  <img
                    key={`${p.src}-${i}`}
                    src={p.src}
                    alt={p.alt}
                    loading={i === 0 ? 'eager' : 'lazy'}
                    onError={() => {
                      console.error('Poster failed to load:', p.src)
                    }}
                    style={{
                      maxWidth: '100%',
                      maxHeight: '100%',
                      width: 'auto',
                      height: 'auto',
                      objectFit: 'contain',
                      borderRadius: '16px',
                      display: i === activeIdx ? 'block' : 'none',
                    }}
                  />
                ))}
              </div>

              {POSTERS.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setPosterIdx(
                        (i) => (i - 1 + POSTERS.length) % POSTERS.length
                      )
                    }
                    style={{
                      position: 'absolute',
                      left: '14px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: '40px',
                      height: '40px',
                      borderRadius: '999px',
                      background: 'rgba(0,0,0,0.55)',
                      color: T.cream,
                      border: 'none',
                      fontSize: '20px',
                      cursor: 'pointer',
                      padding: 0,
                      lineHeight: 1,
                      zIndex: 2,
                    }}
                    aria-label="Previous poster"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPosterIdx((i) => (i + 1) % POSTERS.length)
                    }
                    style={{
                      position: 'absolute',
                      right: '14px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: '40px',
                      height: '40px',
                      borderRadius: '999px',
                      background: 'rgba(0,0,0,0.55)',
                      color: T.cream,
                      border: 'none',
                      fontSize: '20px',
                      cursor: 'pointer',
                      padding: 0,
                      lineHeight: 1,
                      zIndex: 2,
                    }}
                    aria-label="Next poster"
                  >
                    ›
                  </button>

                  <div
                    style={{
                      position: 'absolute',
                      bottom: '18px',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      display: 'flex',
                      gap: '6px',
                      alignItems: 'center',
                      background: 'rgba(0,0,0,0.5)',
                      padding: '4px 10px',
                      borderRadius: '999px',
                      zIndex: 2,
                    }}
                  >
                    {POSTERS.map((_, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setPosterIdx(i)}
                        style={{
                          width: '7px',
                          height: '7px',
                          borderRadius: '999px',
                          background:
                            i === activeIdx ? T.gold : hexAlpha(T.cream, 0.4),
                          border: 'none',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                        aria-label={`Poster ${i + 1}`}
                      />
                    ))}
                  </div>
                  <div
                    style={{
                      position: 'absolute',
                      top: '14px',
                      right: '14px',
                      fontFamily: '"IBM Plex Mono", monospace',
                      fontSize: '11px',
                      color: T.cream,
                      background: 'rgba(0,0,0,0.55)',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      zIndex: 2,
                    }}
                  >
                    {activeIdx + 1} / {POSTERS.length}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ═══ EVENT DETAILS CARD ═══ */}
          <div
            style={{
              flexShrink: 0,
              border: `1px solid ${hexAlpha(T.cream, 0.15)}`,
              borderRadius: '24px',
              boxShadow: '0 16px 32px -8px rgba(0, 0, 0, 0.4)',
              background: `linear-gradient(135deg, ${T.cream} 0%, ${hexAlpha(
                T.cream,
                0.92
              )} 100%)`,
              padding: '20px 24px',
              color: T.ink,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: '12px',
                marginBottom: '12px',
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2
                  className="font-display"
                  style={{
                    fontSize: '26px',
                    textTransform: 'uppercase',
                    lineHeight: 1.05,
                    margin: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: T.ink,
                  }}
                >
                  {EVENT.title}
                </h2>
                <div
                  style={{
                    fontSize: '13px',
                    color: '#575757',
                    marginTop: '6px',
                    lineHeight: 1.5,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {EVENT.description}
                </div>
              </div>
              <div
                className="pulse-glow-red"
                style={{
                  textAlign: 'center',
                  padding: '10px 16px',
                  border: `1px solid ${T.red}`,
                  borderRadius: '16px',
                  background: T.red,
                  color: T.cream,
                  flexShrink: 0,
                }}
              >
                <div
                  className="font-display"
                  style={{ fontSize: '32px', lineHeight: 0.95 }}
                >
                  {String(eventDate.getDate()).padStart(2, '0')}
                </div>
                <div
                  style={{
                    fontFamily: '"IBM Plex Mono", monospace',
                    fontSize: '11px',
                    marginTop: '2px',
                    fontWeight: 600,
                  }}
                >
                  {MONTHS[eventDate.getMonth()]}
                </div>
              </div>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px',
                fontSize: '13px',
              }}
            >
              <div>
                <div
                  style={{
                    fontFamily: '"IBM Plex Mono", monospace',
                    fontSize: '10px',
                    color: '#888',
                    letterSpacing: '0.5px',
                  }}
                >
                  WHEN
                </div>
                <div
                  className="font-display"
                  style={{
                    fontSize: '18px',
                    textTransform: 'uppercase',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    marginTop: '2px',
                    color: T.ink,
                  }}
                >
                  {EVENT.time}
                </div>
              </div>
              <div>
                <div
                  style={{
                    fontFamily: '"IBM Plex Mono", monospace',
                    fontSize: '10px',
                    color: '#888',
                    letterSpacing: '0.5px',
                  }}
                >
                  WHERE
                </div>
                <div
                  style={{
                    fontSize: '13px',
                    fontWeight: 600,
                    lineHeight: 1.3,
                    marginTop: '2px',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {EVENT.venue}
                </div>
              </div>
            </div>
            <div
              style={{
                marginTop: '10px',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '6px',
                alignItems: 'center',
              }}
            >
              <a
                href={`tel:+91${EVENT.phone1}`}
                style={{
                  ...phonePillStyle(T),
                  fontSize: '11px',
                  padding: '4px 10px',
                }}
              >
                {EVENT.phone1}
              </a>
              {EVENT.phone2 ? (
                <a
                  href={`tel:+91${EVENT.phone2}`}
                  style={{
                    ...phonePillStyle(T),
                    fontSize: '11px',
                    padding: '4px 10px',
                  }}
                >
                  {EVENT.phone2}
                </a>
              ) : null}
              {EVENT.footnote ? (
                <span
                  style={{
                    fontFamily: '"IBM Plex Mono", monospace',
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.5px',
                    color: T.ink,
                    background: hexAlpha(T.gold, 0.28),
                    border: `1px solid ${hexAlpha(T.gold, 0.5)}`,
                    borderRadius: '999px',
                    padding: '4px 10px',
                  }}
                >
                  ♪ {EVENT.footnote}
                </span>
              ) : null}
            </div>
          </div>

          {/* ═══ BOOKING FORM ═══ */}
          <div
            id="booking"
            style={{
              flexShrink: 0,
              border: `1px solid ${T.red}`,
              borderRadius: '24px',
              boxShadow: `0 16px 32px -8px ${hexAlpha(T.red, 0.35)}`,
              padding: '20px 24px',
              background: `linear-gradient(135deg, ${T.red} 0%, ${hexAlpha(
                T.red,
                0.82
              )} 100%)`,
              color: T.cream,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              className="font-display"
              style={{
                fontSize: '22px',
                textTransform: 'uppercase',
                marginBottom: '12px',
                letterSpacing: '0.5px',
                color: T.cream,
              }}
            >
              Book Your Pass ❄
            </div>

            <div
              style={{
                background: `linear-gradient(135deg, ${T.cream} 0%, ${hexAlpha(
                  T.cream,
                  0.94
                )} 100%)`,
                borderRadius: '16px',
                border: `1px solid ${hexAlpha(T.ink, 0.08)}`,
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div>
                <div style={stepLabelStyle}>01 · GUEST DETAILS</div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isTablet ? '1fr 1fr' : '1fr',
                    gap: '8px',
                    marginTop: '6px',
                  }}
                >
                  <input
                    className="nb-input"
                    style={inputStyle}
                    placeholder="Full name (letters only)"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={15}
                    autoComplete="name"
                  />
                  <input
                    className="nb-input"
                    style={inputStyle}
                    placeholder="WhatsApp number (10 digits)"
                    value={phone}
                    onChange={(e) =>
                      setPhone(e.target.value.replace(/\D/g, ''))
                    }
                    inputMode="numeric"
                    maxLength={10}
                    autoComplete="tel"
                  />
                </div>
              </div>

              <div>
                <div style={stepLabelStyle}>02 · SELECT TIER</div>

                <div
                  style={{
                    fontFamily: '"IBM Plex Mono", monospace',
                    fontSize: '9px',
                    fontWeight: 700,
                    color: '#8a6d1f',
                    letterSpacing: '0.8px',
                    marginTop: '6px',
                  }}
                >
                  ENTRY PASSES
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                    gap: '8px',
                    marginTop: '4px',
                  }}
                >
                  {entryTiers.map(tierButton)}
                </div>

                {tableTiers.length > 0 && (
                  <>
                    <div
                      style={{
                        fontFamily: '"IBM Plex Mono", monospace',
                        fontSize: '9px',
                        fontWeight: 700,
                        color: '#8a6d1f',
                        letterSpacing: '0.8px',
                        marginTop: '10px',
                      }}
                    >
                      TABLE BOOKINGS · FULL COVER
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns:
                          'repeat(auto-fit, minmax(140px, 1fr))',
                        gap: '8px',
                        marginTop: '4px',
                      }}
                    >
                      {tableTiers.map(tierButton)}
                    </div>
                  </>
                )}

                {EVENT.coverNote && (
                  <div
                    style={{
                      marginTop: '8px',
                      fontFamily: '"IBM Plex Mono", monospace',
                      fontSize: '10px',
                      fontWeight: 700,
                      color: '#575757',
                      letterSpacing: '0.5px',
                    }}
                  >
                    ❄ {EVENT.coverNote}
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    marginTop: '10px',
                  }}
                >
                  <div
                    style={{
                      fontFamily: '"IBM Plex Mono", monospace',
                      fontSize: '10px',
                      fontWeight: 700,
                      color: '#575757',
                      letterSpacing: '0.5px',
                    }}
                  >
                    QTY
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0px',
                      border: '1px solid #DAD6C8',
                      borderRadius: '12px',
                      overflow: 'hidden',
                      background: T.cream,
                    }}
                  >
                    <button
                      type="button"
                      onClick={decQty}
                      disabled={qty <= 1}
                      style={stepperBtnStyle}
                    >
                      −
                    </button>
                    <div
                      style={{
                        fontFamily: '"IBM Plex Mono", monospace',
                        fontWeight: 700,
                        fontSize: '15px',
                        minWidth: '36px',
                        textAlign: 'center',
                        color: T.ink,
                      }}
                    >
                      {qty}
                    </div>
                    <button
                      type="button"
                      onClick={incQty}
                      disabled={qty >= 10}
                      style={stepperBtnStyle}
                    >
                      +
                    </button>
                  </div>
                  <div
                    style={{
                      fontSize: '12px',
                      color: '#575757',
                      fontFamily: '"IBM Plex Mono", monospace',
                    }}
                  >
                    MAX 10
                  </div>
                </div>
              </div>

              <div>
                <div style={stepLabelStyle}>03 · PAY VIA UPI</div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    marginTop: '6px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div
                    style={{
                      flex: 1,
                      minWidth: '150px',
                      border: '1px dashed #DAD6C8',
                      borderRadius: '12px',
                      padding: '8px 14px',
                      background: T.cream,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: '"IBM Plex Mono", monospace',
                        fontSize: '10px',
                        color: '#888',
                        letterSpacing: '0.5px',
                      }}
                    >
                      TOTAL
                    </div>
                    <div
                      className="font-display"
                      style={{
                        fontSize: '28px',
                        lineHeight: 1.1,
                        color: T.ink,
                      }}
                    >
                      {inr(total)}
                    </div>
                    <div
                      style={{
                        fontSize: '11px',
                        color: '#575757',
                        fontFamily: '"IBM Plex Mono", monospace',
                      }}
                    >
                      {tier ? `${tier} × ${qty}` : 'select a tier'}
                    </div>
                  </div>
                </div>

                {tier && total > 0 && (
                  <div
                    style={{
                      marginTop: '10px',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <img
                      src={`/api/qr?pa=${encodeURIComponent(
                        EVENT.upiId
                      )}&am=${total}`}
                      alt="UPI payment QR"
                      width={120}
                      height={120}
                      style={{
                        borderRadius: '12px',
                        border: '1px solid #DAD6C8',
                        flexShrink: 0,
                      }}
                    />
                    <div
                      style={{
                        flex: 1,
                        minWidth: '180px',
                        fontSize: '12px',
                        color: '#575757',
                        lineHeight: 1.55,
                      }}
                    >
                      Scan with any UPI app (GPay / PhonePe / Paytm),<br />
                      then paste the <b>12-digit UTR</b> from your payment
                      receipt below.
                      <div>
                        <button
                          type="button"
                          onClick={handleDownloadQr}
                          style={{
                            marginTop: '8px',
                            padding: '7px 14px',
                            borderRadius: '10px',
                            border: `2px solid ${T.ink}`,
                            background: T.gold,
                            color: T.ink,
                            fontFamily: '"IBM Plex Mono", monospace',
                            fontSize: '10px',
                            fontWeight: 700,
                            letterSpacing: '0.5px',
                            cursor: 'pointer',
                          }}
                        >
                          ⬇ DOWNLOAD QR
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div style={stepLabelStyle}>04 · CONFIRM WITH UTR</div>
                <div
                  style={{
                    display: 'flex',
                    gap: '8px',
                    marginTop: '6px',
                    flexDirection: isTablet ? 'row' : 'column',
                  }}
                >
                  <input
                    className="nb-input"
                    style={{ ...inputStyle, flex: 1 }}
                    placeholder="UTR — 12 digits from your UPI receipt"
                    value={utr}
                    onChange={(e) => setUtr(e.target.value.replace(/\D/g, ''))}
                    inputMode="numeric"
                    maxLength={12}
                  />
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={submitting}
                    style={{
                      ...submitBtnStyle(T),
                      opacity: submitting ? 0.6 : 1,
                      cursor: submitting ? 'wait' : 'pointer',
                    }}
                  >
                    {submitting ? 'SUBMITTING…' : 'SUBMIT BOOKING ✓'}
                  </button>
                </div>
              </div>

              {statusHtml && (
                <div
                  style={{
                    background: statusBg[statusKind],
                    color: statusFg[statusKind],
                    border: '1px solid rgba(20,20,20,0.15)',
                    borderRadius: '12px',
                    padding: '10px 14px',
                    fontSize: '13px',
                    lineHeight: 1.5,
                    wordBreak: 'break-word',
                  }}
                >
                  {statusHtml}
                </div>
              )}
            </div>
          </div>

          {/* FOOTER STRIP */}
          <div
            style={{
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              fontFamily: '"IBM Plex Mono", monospace',
              fontSize: '10px',
              color: hexAlpha(T.cream, 0.5),
              padding: '0 4px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <span>{EVENT.brandLine || 'CSN SIGNATURE EVENTS'}</span>
              <span>
                {EVENT.footerLine || 'UPI VERIFIED · PASSES ON WHATSAPP'}
              </span>
            </div>
            {EVENT.disclaimer && (
              <div
                style={{
                  fontSize: '9px',
                  lineHeight: 1.6,
                  color: hexAlpha(T.cream, 0.38),
                }}
              >
                DISCLAIMER: {EVENT.disclaimer}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  )
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
function hexAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h
  const r = parseInt(full.slice(0, 2), 16) || 0
  const g = parseInt(full.slice(2, 4), 16) || 0
  const b = parseInt(full.slice(4, 6), 16) || 0
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

type Pal = { gold: string; red: string; cream: string; ink: string }

const navBtnStyle = (bg: string): CSSProperties => ({
  fontFamily: '"IBM Plex Mono", monospace',
  fontSize: '10px',
  fontWeight: 600,
  padding: '6px 12px',
  border: '1px solid #FFFBEA',
  borderRadius: '999px',
  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)',
  background: bg,
  textDecoration: 'none',
  display: 'inline-block',
  transition: 'transform 0.15s ease, box-shadow 0.15s ease',
})

const inputStyle: CSSProperties = {
  width: '100%',
  padding: '11px 14px',
  border: '1px solid #DAD6C8',
  borderRadius: '12px',
  background: '#FFFBEA',
  fontSize: '14px',
  fontFamily: '"Plus Jakarta Sans", sans-serif',
  color: '#141414',
  outline: 'none',
}

const stepLabelStyle: CSSProperties = {
  fontFamily: '"IBM Plex Mono", monospace',
  fontSize: '10px',
  fontWeight: 700,
  color: '#888',
  letterSpacing: '0.8px',
}

const stepperBtnStyle: CSSProperties = {
  width: '38px',
  height: '38px',
  border: 'none',
  background: '#141414',
  color: '#FFFBEA',
  fontSize: '18px',
  fontFamily: '"IBM Plex Mono", monospace',
  cursor: 'pointer',
}

const submitBtnStyle = (T: Pal): CSSProperties => ({
  padding: '12px 16px',
  border: `2px solid ${T.ink}`,
  borderRadius: '12px',
  background: T.gold,
  color: T.ink,
  fontFamily: '"Anton", sans-serif',
  fontSize: '16px',
  letterSpacing: '0.5px',
  boxShadow: `0 6px 16px ${hexAlpha(T.gold, 0.35)}`,
  whiteSpace: 'nowrap',
})

const phonePillStyle = (T: Pal): CSSProperties => ({
  fontFamily: '"IBM Plex Mono", monospace',
  fontSize: '11px',
  fontWeight: 600,
  padding: '5px 12px',
  border: `1px solid ${T.gold}`,
  borderRadius: '999px',
  boxShadow: `0 4px 12px ${hexAlpha(T.gold, 0.3)}`,
  background: T.gold,
  textDecoration: 'none',
  color: T.ink,
  display: 'inline-block',
})

function makeGlobalCss(T: {
  bg: string
  panel: string
  gold: string
  red: string
  cream: string
}): string {
  return `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; }

  .font-display { font-family: 'Playfair Display', 'Anton', Georgia, serif; letter-spacing: 0.5px; }

  .bg-pattern {
    background-color: ${T.bg};
    background-image:
      radial-gradient(circle at 15% 20%, ${hexAlpha(T.red, 0.14)} 0%, transparent 40%),
      radial-gradient(circle at 85% 15%, ${hexAlpha(T.gold, 0.13)} 0%, transparent 40%),
      radial-gradient(circle at 75% 85%, ${hexAlpha(T.red, 0.10)} 0%, transparent 40%),
      radial-gradient(circle at 10% 80%, ${hexAlpha(T.cream, 0.06)} 0%, transparent 35%),
      radial-gradient(circle, ${hexAlpha(T.cream, 0.04)} 1px, transparent 1px);
    background-size: 100% 100%, 100% 100%, 100% 100%, 100% 100%, 20px 20px;
    color: ${T.cream};
  }

  @keyframes pulse-glow-red {
    0%, 100% { box-shadow: 0 0 0 0 ${hexAlpha(T.red, 0.55)}, 0 8px 24px ${hexAlpha(T.red, 0.25)}; }
    50%      { box-shadow: 0 0 0 12px ${hexAlpha(T.red, 0)}, 0 8px 24px ${hexAlpha(T.red, 0.4)}; }
  }
  .pulse-glow-red { animation: pulse-glow-red 1.8s ease-out infinite; }

  @keyframes pulse-glow-gold {
    0%, 100% { box-shadow: 0 0 0 0 ${hexAlpha(T.gold, 0.55)}, 0 8px 24px ${hexAlpha(T.gold, 0.2)}; }
    50%      { box-shadow: 0 0 0 10px ${hexAlpha(T.gold, 0)}, 0 8px 24px ${hexAlpha(T.gold, 0.35)}; }
  }
  .pulse-glow-gold { animation: pulse-glow-gold 2s ease-out infinite; }

  @keyframes breathe {
    0%, 100% { transform: scale(1); }
    50%      { transform: scale(1.015); }
  }
  .breathe { animation: breathe 2.4s ease-in-out infinite; }

  @keyframes float-shape {
    0%, 100% { transform: translateY(0) rotate(0deg); }
    50%      { transform: translateY(-14px) rotate(8deg); }
  }
  .float-shape { animation: float-shape 6s ease-in-out infinite; pointer-events: none; }

  .nb-input {
    transition: box-shadow 0.15s ease, transform 0.15s ease, border-color 0.15s ease;
    border: 1px solid #DAD6C8;
  }
  .nb-input:focus {
    border-color: ${T.gold};
    box-shadow: 0 0 0 3px ${hexAlpha(T.gold, 0.3)};
    transform: translate(-1px, -1px);
    outline: none;
  }
`
}
