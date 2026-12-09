'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import jsQR from 'jsqr'

const STORAGE_KEY = 'scanner_jwt'
const STORAGE_TS = 'scanner_jwt_ts'
const SESSION_MS = 24 * 60 * 60 * 1000 // 24 hours

type ScanResult = {
  result: string
  booking?: {
    id?: string
    name?: string
    tier?: string
    qty?: number
    amount?: number
    phone?: string
    checkedInAt?: string
  }
  reason?: string
  canCheckin?: boolean
}

export default function ScanPage() {
  const [token, setToken] = useState('')
  const [authed, setAuthed] = useState(false)
  const [totpInput, setTotpInput] = useState('')
  const [authing, setAuthing] = useState(false)
  const [authError, setAuthError] = useState('')

  const [scanning, setScanning] = useState(false)
  const [verifyResult, setVerifyResult] = useState<ScanResult | null>(null)
  const [checkingIn, setCheckingIn] = useState(false)
  const [checkinResult, setCheckinResult] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  // ─── Restore 24h session from localStorage on mount ──────────────────────
  useEffect(() => {
    try {
      const savedToken = localStorage.getItem(STORAGE_KEY)
      const savedTs = Number(localStorage.getItem(STORAGE_TS) || 0)
      if (savedToken && savedTs && Date.now() - savedTs < SESSION_MS) {
        setToken(savedToken)
        setAuthed(true)
      } else {
        localStorage.removeItem(STORAGE_KEY)
        localStorage.removeItem(STORAGE_TS)
      }
    } catch {}
  }, [])

  // ─── TOTP auth ────────────────────────────────────────────────────────────
  const handleAuth = async () => {
    if (totpInput.length !== 6) {
      setAuthError('Enter 6 digits')
      return
    }
    setAuthing(true)
    setAuthError('')
    try {
      const res = await fetch('/api/scan/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ totp: totpInput }),
      })
      const j = await res.json()
      if (j.ok) {
        setToken(j.token)
        setAuthed(true)
        try {
          localStorage.setItem(STORAGE_KEY, j.token)
          localStorage.setItem(STORAGE_TS, String(Date.now()))
        } catch {}
      } else {
        setAuthError(j.error === 'INVALID_TOTP' ? 'Wrong code — try again' : 'Auth failed')
      }
    } catch {
      setAuthError('Network error')
    } finally {
      setAuthing(false)
    }
  }

  const lockScanner = () => {
    stopCamera()
    setAuthed(false)
    setToken('')
    setTotpInput('')
    setVerifyResult(null)
    setCheckinResult(null)
    try {
      localStorage.removeItem(STORAGE_KEY)
      localStorage.removeItem(STORAGE_TS)
    } catch {}
  }

  // ─── Camera ───────────────────────────────────────────────────────────────
  const startCamera = useCallback(async () => {
    setVerifyResult(null)
    setCheckinResult(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.setAttribute('playsinline', 'true')
        videoRef.current.play()
      }
      setScanning(true)
    } catch {
      setVerifyResult({ result: 'CAMERA_ERROR', reason: 'Camera permission denied' })
    }
  }, [])

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setScanning(false)
  }, [])

  // ─── Scan loop ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!scanning || !token) return
    let rafId: number
    let cancelled = false

    const tick = () => {
      if (cancelled) return
      const video = videoRef.current
      const canvas = canvasRef.current
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (ctx) {
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: 'dontInvert',
          })
          if (code && code.data && !cooldown && !verifyResult) {
            handleScanResult(code.data)
            return
          }
        }
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => {
      cancelled = true
      cancelAnimationFrame(rafId)
    }
  }, [scanning, token, cooldown, verifyResult])

  // ─── Step 1: Verify QR (does NOT check in) ────────────────────────────────
  const handleScanResult = async (qrData: string) => {
    stopCamera()
    try {
      const res = await fetch('/api/scan/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ qrPayload: qrData }),
      })
      const j = await res.json()
      if (j.ok) {
        setVerifyResult({
          result: j.result,
          booking: j.booking,
          reason: j.reason,
          canCheckin: j.canCheckin,
        })
      } else {
        setVerifyResult({ result: 'ERROR', reason: j.error })
      }
    } catch {
      setVerifyResult({ result: 'ERROR', reason: 'Network error' })
    }
  }

  // ─── Step 2: Check In (only when user taps the button) ────────────────────
  const handleCheckIn = async () => {
    if (!verifyResult?.booking?.id) return
    setCheckingIn(true)
    try {
      const res = await fetch('/api/scan/checkin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ bookingId: verifyResult.booking.id }),
      })
      const j = await res.json()
      if (j.ok && j.result === 'CHECKED_IN') {
        setCheckinResult('✅ Checked In')
      } else if (j.ok && j.result === 'ALREADY_USED') {
        setCheckinResult('⚠️ Already checked in by another scanner')
      } else {
        setCheckinResult(`❌ ${j.result || j.error}`)
      }
    } catch {
      setCheckinResult('❌ Network error')
    } finally {
      setCheckingIn(false)
      setCooldown(true)
      setTimeout(() => {
        setCooldown(false)
        setVerifyResult(null)
        setCheckinResult(null)
        startCamera()
      }, 2000)
    }
  }

  const scanAgain = () => {
    setVerifyResult(null)
    setCheckinResult(null)
    startCamera()
  }

  useEffect(() => () => stopCamera(), [stopCamera])

  // ═══════════════════════════════════════════════════════════════════════════
  //  TOTP gate screen
  // ═══════════════════════════════════════════════════════════════════════════
  if (!authed) {
    return (
      <div style={{ minHeight: '100vh', background: '#0a0a0a', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: 'system-ui, sans-serif', padding: '20px' }}>
        <div style={{ textAlign: 'center', maxWidth: '400px' }}>
          <div style={{ fontSize: '48px', marginBottom: '16px' }}>🎫</div>
          <h1 style={{ fontSize: '24px', margin: '0 0 8px' }}>Gate Scanner</h1>
          <p style={{ color: '#888', fontSize: '14px', margin: '0 0 24px' }}>
            Enter the 6-digit code from Google Authenticator
          </p>
          <input
            type="tel"
            inputMode="numeric"
            maxLength={6}
            value={totpInput}
            onChange={(e) => setTotpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
            onKeyDown={(e) => e.key === 'Enter' && handleAuth()}
            placeholder="000000"
            autoFocus
            style={{
              fontSize: '32px', letterSpacing: '8px', textAlign: 'center', width: '100%',
              padding: '16px', background: '#1a1a1a', border: '2px solid #333', borderRadius: '12px',
              color: '#fff', outline: 'none', marginBottom: '16px',
            }}
          />
          {authError && <div style={{ color: '#ff4444', fontSize: '14px', marginBottom: '16px' }}>{authError}</div>}
          <button
            onClick={handleAuth}
            disabled={authing || totpInput.length !== 6}
            style={{
              width: '100%', padding: '14px', fontSize: '16px', fontWeight: 'bold',
              background: totpInput.length === 6 ? '#00cc66' : '#333', color: '#fff',
              border: 'none', borderRadius: '12px', cursor: totpInput.length === 6 ? 'pointer' : 'not-allowed',
            }}
          >
            {authing ? 'Verifying…' : 'Unlock Scanner'}
          </button>
          <p style={{ color: '#555', fontSize: '11px', marginTop: '16px' }}>
            Session lasts 24 hours — no re-login needed on this device
          </p>
        </div>
      </div>
    )
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Verify result screen — shows guest details + Check In button
  // ═══════════════════════════════════════════════════════════════════════════
  if (verifyResult) {
    const r = verifyResult
    const colors: Record<string, { bg: string; text: string; icon: string }> = {
      VALID: { bg: '#1a1a1a', text: '#00cc66', icon: '🟢' },
      ALREADY_USED: { bg: '#1a1a1a', text: '#ff4444', icon: '🔴' },
      REJECTED: { bg: '#1a1a1a', text: '#ff4444', icon: '🔴' },
      PENDING: { bg: '#1a1a1a', text: '#ffaa00', icon: '🟡' },
      INVALID: { bg: '#1a1a1a', text: '#ff4444', icon: '🔴' },
      NOT_FOUND: { bg: '#1a1a1a', text: '#ff4444', icon: '🔴' },
      ERROR: { bg: '#1a1a1a', text: '#888', icon: '⚠️' },
      CAMERA_ERROR: { bg: '#1a1a1a', text: '#888', icon: '📷' },
    }
    const c = colors[r.result] || colors.ERROR
    const labels: Record<string, string> = {
      VALID: 'Pass Valid — Review Guest',
      ALREADY_USED: 'Already Checked In',
      REJECTED: 'Booking Rejected',
      PENDING: 'Pending Approval',
      INVALID: `Invalid QR (${r.reason})`,
      NOT_FOUND: 'Booking Not Found',
      ERROR: `Error: ${r.reason}`,
      CAMERA_ERROR: r.reason || 'Camera Error',
    }

    return (
      <div style={{ minHeight: '100vh', background: '#0a0a0a', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: 'system-ui, sans-serif', padding: '20px' }}>
        <div style={{ width: '100%', maxWidth: '500px' }}>
          {/* Status header */}
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <div style={{ fontSize: '56px' }}>{c.icon}</div>
            <div style={{ fontSize: '20px', fontWeight: 'bold', color: c.text, marginTop: '8px' }}>
              {labels[r.result]}
            </div>
          </div>

          {/* Guest details card */}
          {r.booking && (
            <div style={{
              background: '#1a1a1a', border: `2px solid ${c.text}`, borderRadius: '16px',
              padding: '24px', marginBottom: '24px',
            }}>
              <div style={{ fontSize: '28px', fontWeight: 'bold', marginBottom: '12px' }}>
                {r.booking.name}
              </div>
              <div style={{ fontSize: '16px', color: '#aaa', lineHeight: 1.8 }}>
                <div>🎫 {r.booking.tier} × {r.booking.qty || 1}</div>
                {r.booking.amount && <div>💰 ₹{r.booking.amount.toLocaleString('en-IN')}</div>}
                {r.booking.phone && <div>📞 {r.booking.phone}</div>}
                {r.booking.checkedInAt && (
                  <div style={{ color: '#ff4444' }}>
                    ⏰ Checked in: {new Date(r.booking.checkedInAt).toLocaleString()}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Check-in confirmation */}
          {checkinResult && (
            <div style={{
              background: '#0a0a0a', border: '2px solid #00cc66', borderRadius: '12px',
              padding: '16px', marginBottom: '16px', textAlign: 'center', fontSize: '20px', fontWeight: 'bold',
            }}>
              {checkinResult}
            </div>
          )}

          {/* Action buttons */}
          {r.canCheckin && !checkinResult && (
            <button
              onClick={handleCheckIn}
              disabled={checkingIn}
              style={{
                width: '100%', padding: '20px', fontSize: '22px', fontWeight: 'bold',
                background: checkingIn ? '#333' : '#00cc66', color: '#000',
                border: 'none', borderRadius: '12px', cursor: checkingIn ? 'wait' : 'pointer',
                marginBottom: '12px',
              }}
            >
              {checkingIn ? 'Checking in…' : '✓ Check In Guest'}
            </button>
          )}

          {!r.canCheckin && !checkinResult && (
            <button
              onClick={scanAgain}
              style={{
                width: '100%', padding: '16px', fontSize: '18px', fontWeight: 'bold',
                background: '#fff', color: '#000', border: 'none', borderRadius: '12px', cursor: 'pointer',
              }}
            >
              Scan Next →
            </button>
          )}

          {checkinResult && (
            <button
              onClick={scanAgain}
              style={{
                width: '100%', padding: '16px', fontSize: '18px', fontWeight: 'bold',
                background: '#fff', color: '#000', border: 'none', borderRadius: '12px', cursor: 'pointer',
              }}
            >
              Scan Next →
            </button>
          )}
        </div>
      </div>
    )
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Scanner screen (camera viewfinder)
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div style={{ minHeight: '100vh', background: '#000', color: '#fff', display: 'flex', flexDirection: 'column', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{
        padding: '16px 20px', background: '#0a0a0a', borderBottom: '1px solid #222',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      }}>
        <div style={{ fontSize: '16px', fontWeight: 'bold' }}>🎫 Gate Scanner</div>
        <button
          onClick={lockScanner}
          style={{ padding: '6px 12px', background: '#333', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontSize: '12px' }}
        >
          Lock
        </button>
      </div>

      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' }}>
        <video ref={videoRef} style={{ width: '100%', maxWidth: '600px', objectFit: 'cover' }} muted />
        <canvas ref={canvasRef} style={{ display: 'none' }} />
        <div style={{
          position: 'absolute', width: '70%', maxWidth: '320px', aspectRatio: '1',
          border: '3px solid rgba(0, 204, 102, 0.8)', borderRadius: '16px',
          boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.4)', pointerEvents: 'none',
        }} />
      </div>

      <div style={{ padding: '16px 20px', background: '#0a0a0a', borderTop: '1px solid #222', textAlign: 'center' }}>
        <div style={{ fontSize: '14px', color: '#888' }}>
          {scanning ? 'Point camera at the guest\'s QR pass' : 'Tap to start camera'}
        </div>
        {cooldown && <div style={{ fontSize: '12px', color: '#ffaa00', marginTop: '4px' }}>Cooldown — wait 2s…</div>}
      </div>

      {!scanning && (
        <button
          onClick={startCamera}
          style={{
            position: 'fixed', bottom: '80px', left: '50%', transform: 'translateX(-50%)',
            padding: '16px 32px', fontSize: '18px', fontWeight: 'bold',
            background: '#00cc66', color: '#000', border: 'none', borderRadius: '12px', cursor: 'pointer',
          }}
        >
          Start Camera
        </button>
      )}
    </div>
  )
}
