'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import jsQR from 'jsqr'

export default function ScanPage() {
  const [authed, setAuthed] = useState(false)
  const [totpInput, setTotpInput] = useState('')
  const [authing, setAuthing] = useState(false)
  const [authError, setAuthError] = useState('')
  const [token, setToken] = useState('')

  const [scanning, setScanning] = useState(false)
  const [result, setResult] = useState<null | {
    result: string
    booking?: any
    reason?: string
  }>(null)
  const [cooldown, setCooldown] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  // ─── TOTP auth ─────────────────────────────────────────────────────────────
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
      } else {
        setAuthError(j.error === 'INVALID_TOTP' ? 'Wrong code' : 'Auth failed')
      }
    } catch {
      setAuthError('Network error')
    } finally {
      setAuthing(false)
    }
  }

  // ─── Camera + scanning ─────────────────────────────────────────────────────
  const startCamera = useCallback(async () => {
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
      setResult(null)
    } catch (err) {
      setResult({
        result: 'CAMERA_ERROR',
        reason: 'Camera permission denied or not available',
      })
    }
  }, [])

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setScanning(false)
  }, [])

  // ─── Scan loop ─────────────────────────────────────────────────────────────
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
          if (code && code.data && !cooldown) {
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
  }, [scanning, token, cooldown])

  // ─── Handle scan result ────────────────────────────────────────────────────
  const handleScanResult = async (qrData: string) => {
    setCooldown(true)
    stopCamera()

    try {
      const res = await fetch('/api/scan/checkin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ qrPayload: qrData }),
      })
      const j = await res.json()
      if (j.ok) {
        setResult({ result: j.result, booking: j.booking, reason: j.reason })
      } else {
        setResult({ result: 'ERROR', reason: j.error })
      }
    } catch {
      setResult({ result: 'ERROR', reason: 'Network error' })
    } finally {
      // 3-second cooldown before allowing next scan
      setTimeout(() => setCooldown(false), 3000)
    }
  }

  const scanAgain = () => {
    setResult(null)
    startCamera()
  }

  // ─── Cleanup on unmount ────────────────────────────────────────────────────
  useEffect(() => {
    return () => stopCamera()
  }, [stopCamera])

  // ─── TOTP gate screen ──────────────────────────────────────────────────────
  if (!authed) {
    return (
      <div style={{
        minHeight: '100vh',
        background: '#0a0a0a',
        color: '#fff',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'system-ui, sans-serif',
        padding: '20px',
      }}>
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
              fontSize: '32px',
              letterSpacing: '8px',
              textAlign: 'center',
              width: '100%',
              padding: '16px',
              background: '#1a1a1a',
              border: '2px solid #333',
              borderRadius: '12px',
              color: '#fff',
              outline: 'none',
              marginBottom: '16px',
            }}
          />
          {authError && (
            <div style={{ color: '#ff4444', fontSize: '14px', marginBottom: '16px' }}>
              {authError}
            </div>
          )}
          <button
            onClick={handleAuth}
            disabled={authing || totpInput.length !== 6}
            style={{
              width: '100%',
              padding: '14px',
              fontSize: '16px',
              fontWeight: 'bold',
              background: totpInput.length === 6 ? '#00cc66' : '#333',
              color: '#fff',
              border: 'none',
              borderRadius: '12px',
              cursor: totpInput.length === 6 ? 'pointer' : 'not-allowed',
            }}
          >
            {authing ? 'Verifying…' : 'Unlock Scanner'}
          </button>
        </div>
      </div>
    )
  }

  // ─── Result screen ─────────────────────────────────────────────────────────
  if (result) {
    const colors: Record<string, { bg: string; text: string; icon: string }> = {
      VALID: { bg: '#00cc66', text: '#000', icon: '🟢' },
      ALREADY_USED: { bg: '#ff4444', text: '#fff', icon: '🔴' },
      REJECTED: { bg: '#ff4444', text: '#fff', icon: '🔴' },
      PENDING: { bg: '#ffaa00', text: '#000', icon: '🟡' },
      INVALID: { bg: '#ff4444', text: '#fff', icon: '🔴' },
      NOT_FOUND: { bg: '#ff4444', text: '#fff', icon: '🔴' },
      ERROR: { bg: '#666', text: '#fff', icon: '⚠️' },
      CAMERA_ERROR: { bg: '#666', text: '#fff', icon: '📷' },
    }
    const c = colors[result.result] || colors.ERROR

    return (
      <div style={{
        minHeight: '100vh',
        background: '#0a0a0a',
        color: '#fff',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'system-ui, sans-serif',
        padding: '20px',
      }}>
        <div style={{
          background: c.bg,
          color: c.text,
          borderRadius: '24px',
          padding: '40px',
          textAlign: 'center',
          width: '100%',
          maxWidth: '500px',
        }}>
          <div style={{ fontSize: '72px', marginBottom: '16px' }}>{c.icon}</div>
          <div style={{ fontSize: '28px', fontWeight: 'bold', marginBottom: '16px' }}>
            {result.result === 'VALID' && 'VALID — Checked In'}
            {result.result === 'ALREADY_USED' && 'ALREADY USED'}
            {result.result === 'REJECTED' && 'REJECTED'}
            {result.result === 'PENDING' && 'PENDING APPROVAL'}
            {result.result === 'INVALID' && `INVALID (${result.reason})`}
            {result.result === 'NOT_FOUND' && 'NOT FOUND'}
            {result.result === 'ERROR' && `Error: ${result.reason}`}
            {result.result === 'CAMERA_ERROR' && result.reason}
          </div>
          {result.booking && (
            <div style={{ fontSize: '18px', lineHeight: 1.6 }}>
              <div style={{ fontWeight: 'bold', marginBottom: '8px' }}>
                {result.booking.name}
              </div>
              <div>{result.booking.tier} × {result.booking.qty}</div>
              {result.booking.amount && (
                <div style={{ color: 'rgba(0,0,0,0.6)' }}>
                  ₹{result.booking.amount.toLocaleString('en-IN')}
                </div>
              )}
              {result.booking.phone && (
                <div style={{ fontSize: '14px', marginTop: '8px', opacity: 0.7 }}>
                  📞 {result.booking.phone}
                </div>
              )}
            </div>
          )}
        </div>
        <button
          onClick={scanAgain}
          style={{
            marginTop: '24px',
            padding: '16px 32px',
            fontSize: '18px',
            fontWeight: 'bold',
            background: '#fff',
            color: '#000',
            border: 'none',
            borderRadius: '12px',
            cursor: 'pointer',
          }}
        >
          Scan Next →
        </button>
      </div>
    )
  }

  // ─── Scanner screen (camera viewfinder) ────────────────────────────────────
  return (
    <div style={{
      minHeight: '100vh',
      background: '#000',
      color: '#fff',
      display: 'flex',
      flexDirection: 'column',
      fontFamily: 'system-ui, sans-serif',
    }}>
      <div style={{
        padding: '16px 20px',
        background: '#0a0a0a',
        borderBottom: '1px solid #222',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}>
        <div style={{ fontSize: '16px', fontWeight: 'bold' }}>🎫 Gate Scanner</div>
        <button
          onClick={() => {
            stopCamera()
            setAuthed(false)
            setToken('')
            setTotpInput('')
          }}
          style={{
            padding: '6px 12px',
            background: '#333',
            color: '#fff',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
            fontSize: '12px',
          }}
        >
          Lock
        </button>
      </div>

      <div style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'hidden',
      }}>
        <video
          ref={videoRef}
          style={{
            width: '100%',
            maxWidth: '600px',
            objectFit: 'cover',
          }}
          muted
        />
        <canvas ref={canvasRef} style={{ display: 'none' }} />

        {/* Scan frame overlay */}
        <div style={{
          position: 'absolute',
          width: '70%',
          maxWidth: '320px',
          aspectRatio: '1',
          border: '3px solid rgba(0, 204, 102, 0.8)',
          borderRadius: '16px',
          boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.4)',
          pointerEvents: 'none',
        }} />
      </div>

      <div style={{
        padding: '16px 20px',
        background: '#0a0a0a',
        borderTop: '1px solid #222',
        textAlign: 'center',
      }}>
        <div style={{ fontSize: '14px', color: '#888' }}>
          Point camera at the guest's QR pass
        </div>
        {cooldown && (
          <div style={{ fontSize: '12px', color: '#ffaa00', marginTop: '4px' }}>
            Cooldown — wait 3s before next scan
          </div>
        )}
      </div>

      {!scanning && (
        <button
          onClick={startCamera}
          style={{
            position: 'fixed',
            bottom: '80px',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '16px 32px',
            fontSize: '18px',
            fontWeight: 'bold',
            background: '#00cc66',
            color: '#000',
            border: 'none',
            borderRadius: '12px',
            cursor: 'pointer',
          }}
        >
          Start Camera
        </button>
      )}
    </div>
  )
}
