import React, { useState } from 'react'
import { emptyAmbulanceSlot } from '../constants/disponibiliteActivities'

const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]
const DAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

function toLocalISODate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatDisplay(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
}

export default function MultiDateCalendar({ value = [], onChange, ambulanceMode = false }) {
  const [viewDate, setViewDate] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })

  const selectedSet = new Set((value || []).map(d => d.slot_date))
  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()

  const firstDow = new Date(year, month, 1).getDay()
  const blanks = firstDow === 0 ? 6 : firstDow - 1
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = [
    ...Array(blanks).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(year, month, i + 1)),
  ]
  while (cells.length % 7 !== 0) cells.push(null)

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayKey = toLocalISODate(today)

  function toggleDate(day) {
    const key = toLocalISODate(day)
    if (selectedSet.has(key)) {
      onChange(value.filter(d => d.slot_date !== key))
    } else {
      const entry = ambulanceMode
        ? { slot_date: key, slots: [emptyAmbulanceSlot()] }
        : { slot_date: key, label: '' }
      onChange([...value, entry].sort((a, b) => a.slot_date.localeCompare(b.slot_date)))
    }
  }

  function selectAllMonth() {
    const newDates = []
    for (let day = 1; day <= daysInMonth; day++) {
      const key = toLocalISODate(new Date(year, month, day))
      const existing = value.find(d => d.slot_date === key)
      newDates.push(existing || { slot_date: key, slots: [emptyAmbulanceSlot()] })
    }
    onChange(newDates)
  }

  function updateLabel(slotDate, label) {
    onChange(value.map(d => (d.slot_date === slotDate ? { ...d, label } : d)))
  }

  function removeDate(slotDate) {
    onChange(value.filter(d => d.slot_date !== slotDate))
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <button
          type="button"
          onClick={() => setViewDate(new Date(year, month - 1, 1))}
          style={navBtnStyle}
          aria-label="Mois précédent"
        >
          ‹
        </button>
        <div style={{ fontWeight: 700, fontSize: 15, color:'var(--text)' }}>
          {MONTHS_FR[month]} {year}
        </div>
        <button
          type="button"
          onClick={() => setViewDate(new Date(year, month + 1, 1))}
          style={navBtnStyle}
          aria-label="Mois suivant"
        >
          ›
        </button>
      </div>

      <div style={{ background:'var(--card)', borderRadius: 10, border: '1px solid #d1d5db', overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderBottom: '1px solid #e5e7eb', background:'var(--row-alt)' }}>
          {DAYS_FR.map((d, i) => (
            <div
              key={d}
              style={{
                padding: '8px 0',
                textAlign: 'center',
                fontSize: 11,
                fontWeight: 700,
                color: i >= 5 ? '#059669' : '#6b7280',
              }}
            >
              {d}
            </div>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
          {cells.map((day, i) => {
            if (!day) {
              return <div key={`blank-${i}`} style={{ minHeight: 40, background: '#fafafa' }} />
            }

            const key = toLocalISODate(day)
            const isSelected = selectedSet.has(key)
            const isToday = key === todayKey
            const isWeekend = day.getDay() === 0 || day.getDay() === 6

            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleDate(day)}
                style={{
                  minHeight: 40,
                  border: 'none',
                  borderRight: (i + 1) % 7 !== 0 ? '1px solid #f3f4f6' : 'none',
                  borderBottom: i < cells.length - 7 ? '1px solid #f3f4f6' : 'none',
                  background: isSelected ? '#d1fae5' : isToday ? '#fefce8' : isWeekend ? '#fafafa' : '#fff',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: isSelected || isToday ? 700 : 500,
                  color: isSelected ? '#047857' : isToday ? '#a16207' : '#374151',
                  transition: 'background 0.12s',
                }}
              >
                {day.getDate()}
              </button>
            )
          })}
        </div>
      </div>

      <div className="small-muted" style={{ marginTop: 8, fontSize: 12 }}>
        {ambulanceMode
          ? 'Cliquez sur les jours ou sélectionnez tout le mois, puis définissez les horaires ci-dessous.'
          : 'Cliquez sur les jours pour les sélectionner ou désélectionner.'}
      </div>

      {ambulanceMode && (
        <button
          type="button"
          onClick={selectAllMonth}
          style={{
            marginTop: 8,
            padding: '6px 12px',
            borderRadius: 6,
            border: '1px solid #6ee7b7',
            background: '#ecfdf5',
            color: '#047857',
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          Sélectionner tout le mois
        </button>
      )}

      {value.length > 0 && ambulanceMode && (
        <div className="small-muted" style={{ marginTop: 8, fontSize: 12, fontWeight: 600 }}>
          {value.length} jour{value.length > 1 ? 's' : ''} sélectionné{value.length > 1 ? 's' : ''}
        </div>
      )}

      {value.length > 0 && !ambulanceMode && (
        <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color:'var(--text-secondary)' }}>
            {value.length} date{value.length > 1 ? 's' : ''} sélectionnée{value.length > 1 ? 's' : ''}
          </div>
          {value.map(d => (
            <div
              key={d.slot_date}
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                flexWrap: 'wrap',
                padding: '8px 10px',
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: 8,
              }}
            >
              <span style={{ fontWeight: 600, fontSize: 13, minWidth: 180 }}>
                {formatDisplay(d.slot_date)}
              </span>
              <input
                type="text"
                value={d.label || ''}
                onChange={e => updateLabel(d.slot_date, e.target.value)}
                placeholder="Libellé (optionnel)"
                style={{
                  flex: 1,
                  minWidth: 140,
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: '1px solid #d1d5db',
                  fontSize: 13,
                }}
              />
              <button
                type="button"
                onClick={() => removeDate(d.slot_date)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: '1px solid #fca5a5',
                  background:'var(--card)',
                  color: '#dc2626',
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                Retirer
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const navBtnStyle = {
  width: 34,
  height: 34,
  borderRadius: 8,
  border: '1px solid #e5e7eb',
  background:'var(--card)',
  cursor: 'pointer',
  fontSize: 18,
  fontWeight: 700,
  color:'var(--text-secondary)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
}
