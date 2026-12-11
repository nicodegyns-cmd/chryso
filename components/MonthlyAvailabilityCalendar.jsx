import React from 'react'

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

function dayStyle(status, isPast, isToday) {
  if (isPast) {
    return {
      background: '#f3f4f6',
      color: '#9ca3af',
      border: '1px solid #e5e7eb',
      cursor: 'not-allowed',
    }
  }
  if (status === 'available') {
    return {
      background: '#ecfdf5',
      color: '#047857',
      border: '2px solid #059669',
      fontWeight: 700,
    }
  }
  if (status === 'partial') {
    return {
      background: '#f0fdf4',
      color: '#047857',
      border: '2px dashed #6ee7b7',
      fontWeight: 600,
    }
  }
  if (status === 'unavailable') {
    return {
      background: '#fef2f2',
      color: '#dc2626',
      border: '2px solid #fca5a5',
      fontWeight: 700,
    }
  }
  return {
    background:'var(--card)',
    color:'var(--text-secondary)',
    border: isToday ? '2px solid #2563eb' : '1px solid #d1d5db',
  }
}

export default function MonthlyAvailabilityCalendar({
  year,
  month,
  dayMap = {},
  selectedDate = null,
  onDayClick,
  readOnly = false,
  lockToCurrentMonth = false,
}) {
  const viewDate = new Date(year, month - 1, 1)
  const viewYear = viewDate.getFullYear()
  const viewMonth = viewDate.getMonth()
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const firstDow = new Date(viewYear, viewMonth, 1).getDay()
  const blanks = firstDow === 0 ? 6 : firstDow - 1

  const cells = [
    ...Array(blanks).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(viewYear, viewMonth, i + 1)),
  ]
  while (cells.length % 7 !== 0) cells.push(null)

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayKey = toLocalISODate(today)

  const now = new Date()
  const isCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth()

  return (
    <div>
      <div style={{ textAlign: 'center', fontWeight: 700, marginBottom: 12, fontSize: 16 }}>
        {MONTHS_FR[viewMonth]} {viewYear}
        {lockToCurrentMonth && !isCurrentMonth && (
          <span style={{ display: 'block', fontSize: 12, fontWeight: 500, color: '#b45309', marginTop: 4 }}>
            Seul le mois en cours est modifiable
          </span>
        )}
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(7, 1fr)',
        gap: 4,
        marginBottom: 8,
      }}>
        {DAYS_FR.map(d => (
          <div key={d} style={{ textAlign: 'center', fontSize: 11, fontWeight: 600, color: '#6b7280', padding: 4 }}>
            {d}
          </div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`blank-${i}`} />
          const key = toLocalISODate(day)
          const isPast = day < today
          const isToday = key === todayKey
          const status = dayMap[key] || null
          const isSelected = selectedDate === key
          const styles = {
            ...dayStyle(status, isPast, isToday),
            ...(isSelected ? { boxShadow: '0 0 0 3px rgba(37, 99, 235, 0.35)' } : {}),
          }

          return (
            <button
              key={key}
              type="button"
              disabled={readOnly || isPast || (lockToCurrentMonth && !isCurrentMonth)}
              onClick={() => onDayClick?.(key, status)}
              style={{
                ...styles,
                borderRadius: 8,
                padding: '10px 4px',
                fontSize: 13,
                cursor: readOnly || isPast ? 'default' : 'pointer',
                minHeight: 42,
              }}
              title={
                status === 'available' ? 'Créneaux sélectionnés'
                  : status === 'partial' ? 'Créneaux partiels'
                    : status === 'unavailable' ? 'Indisponible'
                      : 'Cliquer pour choisir des créneaux'
              }
            >
              {day.getDate()}
            </button>
          )
        })}
      </div>

      {!readOnly && (
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12, color: '#6b7280' }}>
          <span><span style={{ color: '#059669' }}>■</span> Tous créneaux</span>
          <span><span style={{ color: '#6ee7b7' }}>▢</span> Partiel</span>
          <span><span style={{ color: '#dc2626' }}>■</span> Indisponible</span>
          <span className="small-muted">Cliquez sur un jour pour choisir les horaires</span>
        </div>
      )}
    </div>
  )
}

export { MONTHS_FR, toLocalISODate }
