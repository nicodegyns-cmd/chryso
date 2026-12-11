import { useEffect, useState } from 'react'

const MESSAGE =
  'Joyeuse Fête nationale belge ! Bonne fête à toutes et à tous 🇧🇪'

function isBelgianNationalDay() {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Brussels',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(new Date())
    const month = Number(parts.find((p) => p.type === 'month')?.value)
    const day = Number(parts.find((p) => p.type === 'day')?.value)
    return month === 7 && day === 21
  } catch {
    const d = new Date()
    return d.getMonth() === 6 && d.getDate() === 21
  }
}

export default function BelgianNationalDayBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    setVisible(isBelgianNationalDay())
  }, [])

  if (!visible) return null

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        width: '100%',
        position: 'relative',
        zIndex: 9998,
        boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
      }}
    >
      {/* Drapeau belge : noir / jaune / rouge */}
      <div
        aria-hidden="true"
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr 1fr',
          height: 6,
        }}
      >
        <div style={{ background: '#000000' }} />
        <div style={{ background: '#FDDA24' }} />
        <div style={{ background: '#EF3340' }} />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: '11px 16px',
          background: 'linear-gradient(90deg, #111111 0%, #1a1a1a 35%, #3b0a0a 70%, #5c1010 100%)',
          color: '#fffef5',
          textAlign: 'center',
          fontSize: 14,
          fontWeight: 600,
          lineHeight: 1.45,
          letterSpacing: '0.01em',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            width: 28,
            height: 18,
            borderRadius: 2,
            overflow: 'hidden',
            border: '1px solid rgba(255,255,255,0.35)',
            flexShrink: 0,
            boxShadow: '0 1px 3px rgba(0,0,0,0.35)',
          }}
        >
          <span style={{ flex: 1, background: '#000' }} />
          <span style={{ flex: 1, background: '#FDDA24' }} />
          <span style={{ flex: 1, background: '#EF3340' }} />
        </span>
        <span>{MESSAGE}</span>
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            width: 28,
            height: 18,
            borderRadius: 2,
            overflow: 'hidden',
            border: '1px solid rgba(255,255,255,0.35)',
            flexShrink: 0,
            boxShadow: '0 1px 3px rgba(0,0,0,0.35)',
          }}
        >
          <span style={{ flex: 1, background: '#000' }} />
          <span style={{ flex: 1, background: '#FDDA24' }} />
          <span style={{ flex: 1, background: '#EF3340' }} />
        </span>
      </div>
    </div>
  )
}
