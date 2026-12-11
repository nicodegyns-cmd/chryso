import { useEffect, useState } from 'react'

function todayKeyBrussels() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Brussels',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

export default function BirthdayBanner() {
  const [message, setMessage] = useState(null)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const token = localStorage.getItem('token')
    if (!token) return

    const dayKey = todayKeyBrussels()
    const storageKey = `fenix_birthday_dismissed_${dayKey}`
    try {
      if (localStorage.getItem(storageKey) === '1') {
        setDismissed(true)
        return
      }
    } catch (_) { /* ignore */ }

    let cancelled = false
    ;(async () => {
      try {
        const r = await fetch('/api/user/birthday', {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!r.ok) return
        const data = await r.json()
        if (cancelled || !data?.birthdayToday) return
        const name = (data.firstName || '').trim()
        setMessage(
          name
            ? `Joyeux anniversaire, ${name} ! 🎂 On te souhaite une belle journée.`
            : `Joyeux anniversaire ! 🎂 On te souhaite une belle journée.`
        )
      } catch (_) { /* ignore */ }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  if (!message || dismissed) return null

  function dismiss() {
    setDismissed(true)
    try {
      localStorage.setItem(`fenix_birthday_dismissed_${todayKeyBrussels()}`, '1')
    } catch (_) { /* ignore */ }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        width: '100%',
        position: 'relative',
        zIndex: 9997,
        boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: '12px 40px 12px 16px',
          background: 'linear-gradient(90deg, #7c3aed 0%, #db2777 55%, #f59e0b 100%)',
          color: '#fffef8',
          textAlign: 'center',
          fontSize: 15,
          fontWeight: 700,
          lineHeight: 1.45,
          letterSpacing: '0.01em',
        }}
      >
        <span aria-hidden="true" style={{ fontSize: 20 }}>🎉</span>
        <span>{message}</span>
        <span aria-hidden="true" style={{ fontSize: 20 }}>🎈</span>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Fermer le message d'anniversaire"
        style={{
          position: 'absolute',
          right: 8,
          top: '50%',
          transform: 'translateY(-50%)',
          background: 'rgba(255,255,255,0.2)',
          border: 'none',
          color: '#fff',
          width: 32,
          height: 32,
          borderRadius: 8,
          cursor: 'pointer',
          fontSize: 18,
          lineHeight: 1,
          fontWeight: 700,
        }}
      >
        ×
      </button>
    </div>
  )
}
