'use client'

import { useState, useEffect } from 'react'

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

// ─── Fallback config (shown while fetching /api/event, or if fetch fails) ────
// SECURITY: display only — the server recomputes prices on /api/book.
const FALLBACK_CONFIG = {
  title: '777 VEGAS NIGHT',
  date: '2026-12-12',
  time: '6:00 PM Onwards',
  venue: 'TERRA, Chhatrapati Sambhajinagar',
  description:
    'The Vegas vibe is calling. 777 — a casino-inspired themed party: chips, tables, headline DJ set. Early bird passes, limited availability. Full cover on every tier.',
  disclaimer: 'Vegas Night is a casino-inspired themed party organized purely for entertainment and fun. No real casino, gambling, betting, or money-playing activities are involved. Come, enjoy the music, vibes, and unforgettable.',
  phone1: '9545915160',
  phone2: '8767942663',
  prices: {
    'Couple Pass': 1999,
    'Male Pass': 1799,
    'Female Pass': 999,
  } as Record<string, number>,
  upiId: '9923973380-2@ybl',
  upiPayeeName: 'CSN Signature Events',
  posterUrl: '',
  posterUrl2: '',
}

interface EventConfig {
  title: string
  date: string
  time: string
  venue: string
  description: string
  disclaimer?: string
  phone1: string
  phone2?: string | null
  prices: Record<string, number>
  upiId: string
  upiPayeeName: string
  posterUrl: string
  posterUrl2?: string
}

function inr(n: number) {
  return '₹' + Number(n).toLocaleString('en-IN')
}

type StatusKind = 'error' | 'success' | 'info'

export default function Home() {
  // ─── Viewport-aware responsive state (SSR-safe) ────────────────────────────
  const [isDesktop, setIsDesktop] = useState(false)
  const [isTablet, setIsTablet] = useState(false)

  // ─── Event config (fetched from /api/event — server-side source of truth) ──
  const [EVENT, setEVENT] = useState<EventConfig>(FALLBACK_CONFIG)
  const [eventClosed, setEventClosed] = useState(false)
  const [posterFailed, setPosterFailed] = useState(false)
  const [poster2Failed, setPoster2Failed] = useState(false)

  useEffect(() => {
    const update = () => {
      setIsDesktop(window.innerWidth >= 1024)
      setIsTablet(window.innerWidth >= 640)
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  useEffect(() => {
    fetch('/api/event')
      .then((r) => r.json())
      .then((j) => {
        if (j.ok && j.event) {
          const e = j.event
          setEVENT({
            title: e.title,
            date: e.date,
            time: e.time,
            venue: e.venue,
            description: e.description,
            disclaimer: e.disclaimer || FALLBACK_CONFIG.disclaimer,
            phone1: e.phone1,
            phone2: e.phone2,
            prices: e.prices || {},
            upiId: e.upiId,
            upiPayeeName: e.upiPayeeName,
            posterUrl: e.posterUrl || '',
            posterUrl2: e.posterUrl2 || '',
          })
          setEventClosed(false)
        } else if (j.ok && j.event === null) {
          // No active event — admin closed it (/eventclose)
          setEventClosed(true)
        }
      })
      .catch(() => {
        /* keep fallback config */
      })
  }, [])

  // ─── Booking form state ────────────────────────────────────────────────────
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [tier, setTier] = useState('')
  const [qty, setQty] = useState(1)
  const [utr, setUtr] = useState('')
  const [statusHtml, setStatusHtml] = useState('')
  const [statusKind, setStatusKind] = useState<StatusKind>('info')
  const [submitting, setSubmitting] = useState(false)
  const [showQr, setShowQr] = useState(false)

  // ─── Quantity stepper (no manual typing — prevents manipulation) ────────────
  const incQty = () => setQty((q) => Math.min(10, q + 1))
  const decQty = () => setQty((q) => Math.max(1, q - 1))

  // ─── Derived: total ────────────────────────────────────────────────────────
  const price = tier ? EVENT.prices[tier] || 0 : 0
  const total = price * qty
  const tiers = Object.keys(EVENT.prices)

  const eventDate = new Date(EVENT.date)

  // ─── Form submission ───────────────────────────────────────────────────────
  const showStatus = (html: string, kind: StatusKind) => {
    setStatusHtml(html)
    setStatusKind(kind)
  }

  const handlePayClick = () => {
    // UPI deep link is constructed HERE at click time — it never appears in
    // the page source or DOM before the user chooses to pay. The amount is
    // still re-validated server-side on /api/book.
    const upiUri =
      `upi://pay?pa=${encodeURIComponent(EVENT.upiId)}` +
      `&pn=${encodeURIComponent(EVENT.upiPayeeName)}` +
      `&am=${total}&cu=INR`
    window.location.href = upiUri
    setShowQr(true)
  }

  const handleSubmit = async () => {
    if (name.trim().length < 2) return showStatus('⚠️ Enter name (min 2 letters, max 15).', 'error')
    if (!/^[A-Za-z\s]{2,15}$/.test(name.trim())) return showStatus('⚠️ Name must be letters only (2–15 chars).', 'error')
    if (!/^[6-9]\d{9}$/.test(phone.trim())) return showStatus('⚠️ Invalid WhatsApp (10-digit, starts 6-9).', 'error')
    if (!tier) return showStatus('⚠️ Select a pass tier.', 'error')
    if (!Number.isInteger(qty) || qty < 1 || qty > 10) return showStatus('⚠️ Quantity must be 1–10.', 'error')
    if (!/^\d{12}$/.test(utr.trim())) return showStatus('⚠️ UTR must be 12 digits.', 'error')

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
          // NOTE: no 'amount' field — server computes it itself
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
        setShowQr(false)
      } else {
        const errorMap: Record<string, string> = {
          MISSING_FIELDS: '⚠️ Please fill all fields.',
          INVALID_NAME: '⚠️ Name must be letters only (2–15 chars).',
          INVALID_PHONE: '⚠️ Invalid WhatsApp number.',
          INVALID_TIER_OR_EVENT_CLOSED: '🚫 Bookings are closed for this event.',
          INVALID_QUANTITY: '⚠️ Quantity must be 1–10.',
          INVALID_UTR: '⚠️ UTR must be exactly 12 digits.',
          UTR_ALREADY_USED: '🚫 This UTR was already used. If this is a mistake, contact us on WhatsApp.',
          SERVER_ERROR: '⚠️ Server error. Please retry or contact us.',
          SUPABASE_NOT_CONFIGURED: '⚠️ Booking backend not configured. Contact us.',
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
    info: '#FBF8F3',
  }
  const statusFg: Record<StatusKind, string> = {
    error: '#fff',
    success: '#121212',
    info: '#121212',
  }

  // ─── Closed event state ────────────────────────────────────────────────────
  if (eventClosed) {
    return (
      <div className="bg-pattern" style={{ minHeight: '100vh', color: '#FFFBEA', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', textAlign: 'center' }}>
        <style>{globalCss}</style>
        <div className="font-display" style={{ fontSize: '42px', textTransform: 'uppercase', color: '#c9a84c' }}>
          House Closed
        </div>
        <div style={{ marginTop: '12px', fontSize: '15px', color: 'rgba(255,251,234,0.75)', maxWidth: '420px', lineHeight: 1.6 }}>
          There&apos;s no live event right now. Follow{' '}
          <a href="https://www.instagram.com/csnsignaturevents/" target="_blank" rel="noopener noreferrer" style={{ color: '#75FF9C', fontWeight: 600 }}>
            @csnsignaturevents
          </a>{' '}
          <a href="https://www.instagram.com/eliteevents777/" target="_blank" rel="noopener noreferrer" style={{ color: '#75FF9C', fontWeight: 600 }}>
            @eliteevents777
        </a>{' '}
          for the next one.
        </div>
        <a href={`https://wa.me/91${EVENT.phone1}`} style={{ ...phonePillStyle, marginTop: '20px' }}>
          📞 WhatsApp us
        </a>
      </div>
    )
  }

  return (
    <div className="bg-pattern" style={{
      width: '100vw',
      height: isDesktop ? '100vh' : 'auto',
      minHeight: '100vh',
      overflow: isDesktop ? 'hidden' : 'visible',
      color: '#FFFBEA',
      position: 'relative',
    }}>
      <style>{globalCss}</style>

      {/* Floating decorative shapes in background (hidden on mobile) */}
      {isDesktop && (
        <>
          <div className="float-shape" style={{ position: 'absolute', top: '15%', right: '8%', fontSize: '28px', zIndex: 0, color: '#c9a84c', animationDelay: '0s', opacity: 0.7 }}>♦</div>
          <div className="float-shape" style={{ position: 'absolute', bottom: '20%', left: '32%', fontSize: '22px', zIndex: 0, color: '#75FF9C', animationDelay: '1.5s', opacity: 0.6 }}>♠</div>
          <div className="float-shape" style={{ position: 'absolute', top: '60%', right: '42%', fontSize: '18px', zIndex: 0, color: '#FF7575', animationDelay: '3s', opacity: 0.6 }}>♥</div>
          <div className="float-shape" style={{ position: 'absolute', bottom: '10%', right: '15%', fontSize: '24px', zIndex: 0, color: '#c9a84c', animationDelay: '2s', opacity: 0.5 }}>♣</div>
        </>
      )}

      {/* ═══ TOP BAR — dual branding: organizer + event ═══ */}
      <header style={{
        borderBottom: '1px solid rgba(255, 251, 234, 0.12)',
        background: 'rgba(20, 20, 20, 0.85)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: '8px',
        padding: '0 16px', height: '56px',
        position: 'sticky', top: 0, zIndex: 40,
      }}>
        <a href="/" style={{
          fontFamily: '"IBM Plex Mono", monospace',
          fontSize: isTablet ? '11px' : '9px',
          fontWeight: 700, letterSpacing: '0.5px',
          textDecoration: 'none', color: '#FFFBEA',
          background: 'rgba(255, 251, 234, 0.08)',
          padding: '6px 12px', borderRadius: '999px',
          border: '1px solid rgba(255, 251, 234, 0.15)',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          flexShrink: 1, minWidth: 0,
        }}>
          {isTablet ? '[ ELITE EVENTS × CSN SIGNATURE ® ]' : '[ ELITE EVENTS ® ]'}
        </a>
        <nav style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <a href="https://www.instagram.com/csnsignaturevents/" target="_blank" rel="noopener noreferrer" style={{ ...navBtnStyle('#75FF9C'), color: '#141414', padding: isTablet ? '6px 12px' : '6px 10px', fontSize: isTablet ? '10px' : '9px' }}>
            {isTablet ? 'Instagram ↗' : 'IG ↗'}
          </a>
          <a
        href="https://www.instagram.com/eliteevents777/"
  target="_blank"
  rel="noopener noreferrer"
  style={{ ...navBtnStyle('#FF7145'), color: '#141414', padding: isTablet ? '6px 12px' : '6px 10px', fontSize: isTablet ? '10px' : '9px' }}
>
  {isTablet ? '777 IG ↗' : '777 ↗'}
</a>
          <a href="#booking" style={{ ...navBtnStyle('#c9a84c'), color: '#141414', padding: isTablet ? '6px 12px' : '6px 10px', fontSize: isTablet ? '10px' : '9px' }}>
            Book ♦
          </a>
        </nav>
      </header>

      {/* ═══ MAIN GRID ═══ */}
      <main style={{
        display: 'grid',
        gridTemplateColumns: isDesktop ? '3fr 9fr' : '1fr',
        gap: '12px',
        padding: '16px',
        height: isDesktop ? 'calc(100vh - 56px)' : 'auto',
        minHeight: isDesktop ? undefined : 'calc(100vh - 56px)',
        overflow: isDesktop ? 'auto' : 'visible',
      }}>
        {/* ═══ LEFT: POSTER ═══ */}
        <section style={{
          display: 'flex', flexDirection: 'column', gap: '16px',
          minHeight: 0,
          overflowY: 'auto',
          paddingRight: '4px',
          paddingBottom: '16px',
        }}>
          {/* POSTER 1 */}
          <div style={{
            position: 'relative',
            aspectRatio: '4 / 5',
            width: '100%',
            flexShrink: 0,
          }}>
            {/* Mint offset frame (behind) */}
            <div style={{
              position: 'absolute', inset: 0,
              border: '1px solid rgba(201, 168, 76, 0.6)',
              background: '#c9a84c',
              borderRadius: '24px',
              transform: 'translate(8px, 8px)',
              zIndex: 0,
            }} />
            {/* Orange offset frame (middle) */}
            <div style={{
              position: 'absolute', inset: 0,
              border: '1px solid rgba(255, 113, 69, 0.6)',
              background: '#FF7145',
              borderRadius: '24px',
              transform: 'translate(4px, 4px)',
              zIndex: 1,
            }} />
            {/* Main poster (front) */}
            <div style={{
              position: 'relative', height: '100%', minHeight: 0,
              border: '1px solid rgba(255, 251, 234, 0.2)',
              borderRadius: '24px',
              boxShadow: '0 24px 48px -12px rgba(0, 0, 0, 0.5)',
              background: '#141414',
              overflow: 'hidden',
              zIndex: 2,
            }}>
              {EVENT.posterUrl && !posterFailed ? (
                <img
                  src={EVENT.posterUrl}
                  alt={`${EVENT.title} poster`}
                  onError={() => setPosterFailed(true)}
                  style={{
                    position: 'absolute', inset: 0,
                    width: '100%', height: '100%',
                    objectFit: 'contain',
                  }}
                />
              ) : (
                <div style={{
                  position: 'absolute', inset: 0,
                  display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center',
                  gap: '10px', padding: '20px',
                  background: 'linear-gradient(160deg, #1a1a2e 0%, #0f0f1e 55%, #2d1b3d 100%)',
                  textAlign: 'center',
                }}>
                  <div style={{ fontSize: '44px' }}>♦</div>
                  <div className="font-display" style={{ fontSize: '38px', textTransform: 'uppercase', color: '#c9a84c', lineHeight: 1.05 }}>
                    {EVENT.title}
                  </div>
                  <div style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '12px', color: 'rgba(255,251,234,0.8)', marginTop: '6px' }}>
                    {EVENT.date} · {EVENT.time}
                  </div>
                  <div style={{ fontSize: '11px', color: 'rgba(255,251,234,0.6)', marginTop: '4px' }}>
                    {EVENT.venue}
                  </div>
                </div>
              )}

              {/* LIVE badge */}
              <div className="pulse-glow-amber" style={{
                position: 'absolute', top: '12px', left: '12px',
                zIndex: 10,
                background: '#75FF9C',
                color: '#141414',
                padding: '5px 12px',
                borderRadius: '999px',
                border: '1px solid #141414',
                fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px', fontWeight: 700,
              }}>
                ♦ EARLY BIRD LIVE
              </div>
            </div>
          </div>

          {/* POSTER 2 */}
          <div style={{
            position: 'relative',
            aspectRatio: '4 / 5',
            width: '100%',
            flexShrink: 0,
          }}>
            {/* Mint offset frame (behind) */}
            <div style={{
              position: 'absolute', inset: 0,
              border: '1px solid rgba(201, 168, 76, 0.6)',
              background: '#c9a84c',
              borderRadius: '24px',
              transform: 'translate(8px, 8px)',
              zIndex: 0,
            }} />
            {/* Orange offset frame (middle) */}
            <div style={{
              position: 'absolute', inset: 0,
              border: '1px solid rgba(255, 113, 69, 0.6)',
              background: '#FF7145',
              borderRadius: '24px',
              transform: 'translate(4px, 4px)',
              zIndex: 1,
            }} />
            {/* Main poster (front) */}
            <div style={{
              position: 'relative', height: '100%', minHeight: 0,
              border: '1px solid rgba(255, 251, 234, 0.2)',
              borderRadius: '24px',
              boxShadow: '0 24px 48px -12px rgba(0, 0, 0, 0.5)',
              background: '#141414',
              overflow: 'hidden',
              zIndex: 2,
            }}>
              {EVENT.posterUrl2 && !poster2Failed ? (
                <img
                  src={EVENT.posterUrl2}
                  alt={`${EVENT.title} poster 2`}
                  onError={() => setPoster2Failed(true)}
                  style={{
                    position: 'absolute', inset: 0,
                    width: '100%', height: '100%',
                    objectFit: 'contain',
                  }}
                />
              ) : (
                <div style={{
                  position: 'absolute', inset: 0,
                  display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center',
                  gap: '10px', padding: '20px',
                  background: 'linear-gradient(160deg, #1a1a2e 0%, #0f0f1e 55%, #2d1b3d 100%)',
                  textAlign: 'center',
                }}>
                  <div style={{ fontSize: '44px' }}>♦</div>
                  <div className="font-display" style={{ fontSize: '38px', textTransform: 'uppercase', color: '#c9a84c', lineHeight: 1.05 }}>
                    {EVENT.title}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ═══ RIGHT: EVENT DETAILS + BOOKING FORM ═══ */}
        <section style={{
          display: 'flex', flexDirection: 'column', gap: '12px',
          minHeight: 0,
          overflow: isDesktop ? 'auto' : 'visible',
        }}>
          {/* Event details card */}
          <div style={{
            border: '1px solid rgba(255, 251, 234, 0.15)',
            borderRadius: '24px',
            boxShadow: '0 16px 32px -8px rgba(0, 0, 0, 0.4)',
            background: 'linear-gradient(135deg, #FFFBEA 0%, #FFF4E0 100%)',
            padding: '20px 24px',
            color: '#141414',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginBottom: '12px' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2 className="font-display" style={{ fontSize: '26px', textTransform: 'uppercase', lineHeight: 1.05, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#141414' }}>
                  {EVENT.title}
                </h2>
                <div style={{ fontSize: '13px', color: '#575757', marginTop: '6px', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {EVENT.description}
                </div>
              </div>
              <div
                className="pulse-glow-red"
                style={{
                  textAlign: 'center', padding: '10px 16px',
                  border: '1px solid #FF7145',
                  borderRadius: '16px',
                  background: '#FF7145', color: '#141414', flexShrink: 0,
                  fontFamily: '"Anton", sans-serif',
                }}
              >
                <div className="font-display" style={{ fontSize: '32px', lineHeight: 0.95 }}>
                  {String(eventDate.getDate()).padStart(2, '0')}
                </div>
                <div style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '11px', marginTop: '2px', fontWeight: 600 }}>
                  {MONTHS[eventDate.getMonth()]}
                </div>
              </div>
            </div>

            {/* Disclaimer Added Here */}
            <div style={{
              fontSize: '11px',
              color: '#8B3A1A',
              background: 'rgba(255, 113, 69, 0.1)',
              padding: '10px 12px',
              borderRadius: '8px',
              marginBottom: '16px',
              border: '1px solid rgba(255, 113, 69, 0.3)',
              lineHeight: 1.5
            }}>
              ⚠️ <strong>DISCLAIMER:</strong> {EVENT.disclaimer}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '13px' }}>
              <div>
                <div style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px', color: '#888', letterSpacing: '0.5px' }}>WHEN</div>
                <div className="font-display" style={{ fontSize: '18px', textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: '2px' }}>
                  {EVENT.time}
                </div>
              </div>
              <div>
                <div style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px', color: '#888', letterSpacing: '0.5px' }}>WHERE</div>
                <div style={{ fontSize: '13px', fontWeight: 600, lineHeight: 1.3, marginTop: '2px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {EVENT.venue}
                </div>
              </div>
            </div>
            <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              <a href={`tel:+91${EVENT.phone1}`} style={{ ...phonePillStyle, fontSize: '11px', padding: '4px 10px' }}>{EVENT.phone1}</a>
              {EVENT.phone2 ? (
                <a href={`tel:+91${EVENT.phone2}`} style={{ ...phonePillStyle, fontSize: '11px', padding: '4px 10px' }}>{EVENT.phone2}</a>
              ) : null}
            </div>
          </div>

          {/* Booking form — orange panel + cream inner card */}
          <div id="booking" style={{
            border: '1px solid #FF7145',
            borderRadius: '24px',
            boxShadow: '0 16px 32px -8px rgba(255, 113, 69, 0.35)',
            padding: '20px 24px',
            background: 'linear-gradient(135deg, #FF7145 0%, #FF9269 100%)',
            color: '#141414',
            display: 'flex', flexDirection: 'column',
          }}>
            <div className="font-display" style={{ fontSize: '22px', textTransform: 'uppercase', marginBottom: '12px', letterSpacing: '0.5px', color: '#141414' }}>
              Book Your Pass ♦
            </div>

            <div style={{
              background: 'linear-gradient(135deg, #FFFBEA 0%, #FFF9F0 100%)',
              borderRadius: '16px',
              border: '1px solid rgba(20, 20, 20, 0.08)',
              padding: '16px',
              display: 'flex', flexDirection: 'column', gap: '12px',
            }}>
              {/* STEP 01 — Guest details */}
              <div>
                <div style={stepLabelStyle}>01 · GUEST DETAILS</div>
                <div style={{ display: 'grid', gridTemplateColumns: isTablet ? '1fr 1fr' : '1fr', gap: '8px', marginTop: '6px' }}>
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
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                    inputMode="numeric"
                    maxLength={10}
                    autoComplete="tel"
                  />
                </div>
              </div>

              {/* STEP 02 — Tier + quantity */}
              <div>
                <div style={stepLabelStyle}>02 · PASS TIER</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px', marginTop: '6px' }}>
                  {tiers.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTier(t)}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '12px',
                        border: tier === t ? '2px solid #141414' : '1px solid #DAD6C8',
                        background: tier === t ? '#c9a84c' : '#FFFBEA',
                        boxShadow: tier === t ? '0 6px 16px rgba(20,20,20,0.2)' : 'none',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'transform 0.12s ease, background 0.12s ease',
                      }}
                    >
                      <div style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px', fontWeight: 700, color: '#575757', letterSpacing: '0.5px' }}>
                        {t.toUpperCase()}
                      </div>
                      <div className="font-display" style={{ fontSize: '20px', marginTop: '2px' }}>
                        {inr(EVENT.prices[t])}
                      </div>
                    </button>
                  ))}
                </div>

                <div style={{ marginTop: '8px', fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px', fontWeight: 700, color: '#575757', letterSpacing: '0.5px' }}>
                  ♦ EARLY BIRD · FULL COVER ON ALL TIERS · LIMITED AVAILABILITY
                </div>

                {/* Quantity stepper */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '10px' }}>
                  <div style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px', fontWeight: 700, color: '#575757', letterSpacing: '0.5px' }}>
                    QTY
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0px', border: '1px solid #DAD6C8', borderRadius: '12px', overflow: 'hidden', background: '#FFFBEA' }}>
                    <button type="button" onClick={decQty} disabled={qty <= 1} style={stepperBtnStyle}>
                      −
                    </button>
                    <div style={{ fontFamily: '"IBM Plex Mono", monospace', fontWeight: 700, fontSize: '15px', minWidth: '36px', textAlign: 'center' }}>
                      {qty}
                    </div>
                    <button type="button" onClick={incQty} disabled={qty >= 10} style={stepperBtnStyle}>
                      +
                    </button>
                  </div>
                  <div style={{ fontSize: '12px', color: '#575757', fontFamily: '"IBM Plex Mono", monospace' }}>
                    MAX 10
                  </div>
                </div>
              </div>

              {/* STEP 03 — Pay */}
              <div>
                <div style={stepLabelStyle}>03 · PAY VIA UPI</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px', flexWrap: 'wrap' }}>
                  <div style={{
                    flex: 1, minWidth: '150px',
                    border: '1px dashed #DAD6C8',
                    borderRadius: '12px',
                    padding: '8px 14px',
                    background: '#FFFBEA',
                  }}>
                    <div style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px', color: '#888', letterSpacing: '0.5px' }}>TOTAL</div>
                    <div className="font-display" style={{ fontSize: '28px', lineHeight: 1.1 }}>
                      {inr(total)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#575757', fontFamily: '"IBM Plex Mono", monospace' }}>
                      {tier ? `${tier} × ${qty}` : 'select a tier'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handlePayClick}
                    disabled={!tier || total <= 0}
                    className={tier && total > 0 ? 'breathe' : undefined}
                    style={{
                      ...payBtnStyle,
                      opacity: !tier || total <= 0 ? 0.55 : 1,
                      cursor: !tier || total <= 0 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    PAY {tier ? inr(total) : ''} ↗
                  </button>
                </div>

                {/* UPI QR (server-generated — same payee/amount as the button) */}
                {(showQr || isDesktop) && tier && total > 0 && (
                  <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <img
                      src={`/api/qr?pa=${encodeURIComponent(EVENT.upiId)}&am=${total}`}
                      alt="UPI payment QR"
                      width={120}
                      height={120}
                      style={{ borderRadius: '12px', border: '1px solid #DAD6C8', flexShrink: 0 }}
                    />
                    <div style={{ fontSize: '12px', color: '#575757', lineHeight: 1.55 }}>
                      Scan with any UPI app (GPay / PhonePe / Paytm),<br />
                      then paste the <b>12-digit UTR</b> from your payment receipt below.
                    </div>
                  </div>
                )}
              </div>

              {/* STEP 04 — UTR + submit */}
              <div>
                <div style={stepLabelStyle}>04 · CONFIRM WITH UTR</div>
                <div style={{ display: 'flex', gap: '8px', marginTop: '6px', flexDirection: isTablet ? 'row' : 'column' }}>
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
                      ...submitBtnStyle,
                      opacity: submitting ? 0.6 : 1,
                      cursor: submitting ? 'wait' : 'pointer',
                    }}
                  >
                    {submitting ? 'SUBMITTING…' : 'SUBMIT BOOKING ✓'}
                  </button>
                </div>
              </div>

              {/* Status message */}
              {statusHtml && (
                <div style={{
                  background: statusBg[statusKind],
                  color: statusFg[statusKind],
                  border: '1px solid rgba(20,20,20,0.15)',
                  borderRadius: '12px',
                  padding: '10px 14px',
                  fontSize: '13px',
                  lineHeight: 1.5,
                  wordBreak: 'break-word',
                }}>
                  {statusHtml}
                </div>
              )}
            </div>
          </div>

          {/* Footer strip */}
          <div style={{
            display: 'flex', flexDirection: 'column', gap: '6px',
            fontFamily: '"IBM Plex Mono", monospace',
            fontSize: '10px', color: 'rgba(255, 251, 234, 0.5)',
            padding: '0 4px',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span>PRESENTED BY ELITE EVENTS · IN ASSOCIATION WITH CSN SIGNATURE EVENTS</span>
              <span>UPI VERIFIED · PASSES ON WHATSAPP</span>
            </div>
            <div style={{ fontSize: '9px', lineHeight: 1.6, color: 'rgba(255, 251, 234, 0.38)' }}>
              DISCLAIMER: Vegas Night is a casino-inspired themed party organized purely for entertainment and fun. No real casino, gambling, betting, or money-playing activities are involved.
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}

// ─── Shared styles (tonemaki-inspired + Vegas gold accent) ────────────────────
const navBtnStyle = (bg: string): React.CSSProperties => ({
  fontFamily: '"IBM Plex Mono", monospace',
  fontSize: '10px',
  fontWeight: 600,
  padding: '6px 12px',
  border: '1px solid #FFFBEA',
  borderRadius: '999px',
  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)',
  background: bg,
  textDecoration: 'none',
  color: '#141414',
  display: 'inline-block',
  transition: 'transform 0.15s ease, box-shadow 0.15s ease',
})

const inputStyle: React.CSSProperties = {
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

const stepLabelStyle: React.CSSProperties = {
  fontFamily: '"IBM Plex Mono", monospace',
  fontSize: '10px',
  fontWeight: 700,
  color: '#888',
  letterSpacing: '0.8px',
}

const stepperBtnStyle: React.CSSProperties = {
  width: '38px',
  height: '38px',
  border: 'none',
  background: '#141414',
  color: '#FFFBEA',
  fontSize: '18px',
  fontFamily: '"IBM Plex Mono", monospace',
  cursor: 'pointer',
}

const payBtnStyle: React.CSSProperties = {
  flex: 1,
  minWidth: '150px',
  padding: '12px 16px',
  border: '2px solid #141414',
  borderRadius: '12px',
  background: '#141414',
  color: '#c9a84c',
  fontFamily: '"Anton", sans-serif',
  fontSize: '17px',
  letterSpacing: '0.5px',
  boxShadow: '0 6px 16px rgba(20,20,20,0.25)',
}

const submitBtnStyle: React.CSSProperties = {
  padding: '12px 16px',
  border: '2px solid #141414',
  borderRadius: '12px',
  background: '#FF7145',
  color: '#141414',
  fontFamily: '"Anton", sans-serif',
  fontSize: '16px',
  letterSpacing: '0.5px',
  boxShadow: '0 6px 16px rgba(255, 113, 69, 0.35)',
  whiteSpace: 'nowrap',
}

const phonePillStyle: React.CSSProperties = {
  fontFamily: '"IBM Plex Mono", monospace',
  fontSize: '11px',
  fontWeight: 600,
  padding: '5px 12px',
  border: '1px solid #FF7145',
  borderRadius: '999px',
  boxShadow: '0 4px 12px rgba(255, 113, 69, 0.3)',
  background: '#FF7145',
  textDecoration: 'none',
  color: '#141414',
  display: 'inline-block',
}

// ─── Global CSS injected via <style> tag ─────────────────────────────────────
const globalCss = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; }

  .font-display { font-family: 'Anton', sans-serif; letter-spacing: 0.5px; }

  /* ─── Palette: charcoal bg, cream cards, orange + mint + Vegas gold ─── */
  .bg-pattern {
    background-color: #141414;
    background-image:
      radial-gradient(circle at 15% 20%, rgba(255, 113, 69, 0.18) 0%, transparent 40%),
      radial-gradient(circle at 85% 15%, rgba(201, 168, 76, 0.16) 0%, transparent 40%),
      radial-gradient(circle at 75% 85%, rgba(255, 117, 117, 0.12) 0%, transparent 40%),
      radial-gradient(circle at 10% 80%, rgba(255, 251, 234, 0.06) 0%, transparent 35%),
      radial-gradient(circle, rgba(255, 251, 234, 0.04) 1px, transparent 1px);
    background-size: 100% 100%, 100% 100%, 100% 100%, 100% 100%, 20px 20px;
    color: #FFFBEA;
  }

  @keyframes pulse-glow-red {
    0%, 100% { box-shadow: 0 0 0 0 rgba(255, 113, 69, 0.55), 0 8px 24px rgba(255, 113, 69, 0.25); }
    50%      { box-shadow: 0 0 0 12px rgba(255, 113, 69, 0), 0 8px 24px rgba(255, 113, 69, 0.4); }
  }
  .pulse-glow-red { animation: pulse-glow-red 1.8s ease-out infinite; }

  @keyframes pulse-glow-amber {
    0%, 100% { box-shadow: 0 0 0 0 rgba(117, 255, 156, 0.55), 0 8px 24px rgba(117, 255, 156, 0.2); }
    50%      { box-shadow: 0 0 0 10px rgba(117, 255, 156, 0), 0 8px 24px rgba(117, 255, 156, 0.35); }
  }
  .pulse-glow-amber { animation: pulse-glow-amber 2s ease-out infinite; }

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
    border-color: #FF7145;
    box-shadow: 0 0 0 3px rgba(255, 113, 69, 0.25);
    transform: translate(-1px, -1px);
    outline: none;
  }
`
