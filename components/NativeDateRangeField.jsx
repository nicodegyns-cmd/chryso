import React, { useEffect, useRef, useState } from 'react'

function formatShort(iso) {
  if (!iso) return '—'
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return '—'
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

/**
 * Bouton compact + input date natif en overlay (clic = calendrier OS).
 * Après la date de début, le même bouton sert pour la date de fin.
 */
export default function NativeDateRangeField({
  from = '',
  to = '',
  onChange,
  min = '',
  max = '',
}) {
  const [step, setStep] = useState('from') // 'from' | 'to'
  const overlayRef = useRef(null)

  const pickingTo = step === 'to'
  const label = pickingTo && from
    ? `${formatShort(from)} → choisis la fin…`
    : from && to
      ? `${formatShort(from)} → ${formatShort(to)}`
      : from
        ? `${formatShort(from)} → …`
        : 'Choisir une période'

  useEffect(() => {
    if (!pickingTo) return
    const el = overlayRef.current
    if (!el) return
    const t = setTimeout(() => {
      try {
        if (typeof el.showPicker === 'function') el.showPicker()
      } catch { /* iOS peut bloquer : l'utilisateur retape */ }
    }, 80)
    return () => clearTimeout(t)
  }, [pickingTo, from])

  function onFromChange(e) {
    const nextFrom = e.target.value
    if (!nextFrom) return
    let nextTo = to
    if (nextTo && nextTo < nextFrom) nextTo = nextFrom
    onChange?.({ from: nextFrom, to: nextTo })
    setStep('to')
  }

  function onToChange(e) {
    let nextTo = e.target.value
    if (!nextTo) return
    let nextFrom = from
    if (nextFrom && nextTo < nextFrom) {
      nextFrom = nextTo
      nextTo = from
    }
    onChange?.({ from: nextFrom, to: nextTo })
    setStep('from')
  }

  return (
    <div className="native-date-range">
      <div className="native-date-range-face" aria-hidden="true">
        <span className="native-date-range-caption">{pickingTo ? 'Fin' : 'Période'}</span>
        <span className="native-date-range-value">{label}</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <rect x="3.5" y="5.5" width="17" height="15" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8 3.5v4M16 3.5v4M3.5 10h17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>

      {!pickingTo ? (
        <input
          key="from"
          ref={overlayRef}
          type="date"
          className="native-date-range-overlay"
          value={from || ''}
          min={min || undefined}
          max={max || undefined}
          onChange={onFromChange}
          aria-label="Date de début"
        />
      ) : (
        <input
          key="to"
          ref={overlayRef}
          type="date"
          className="native-date-range-overlay"
          value={to || ''}
          min={from || min || undefined}
          max={max || undefined}
          onChange={onToChange}
          aria-label="Date de fin"
        />
      )}
    </div>
  )
}
