import React, { useMemo, useState } from 'react'

const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]
const DAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

function toIsoDate(value) {
  if (!value) return null
  const s = String(value).slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null
}

function toLocalISODate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatLongDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
}

function countValidatedByRole(available, roleKeyword) {
  return available.filter(r => {
    if (r.admin_status !== 'validated') return false
    return String(r.user_role || '').toUpperCase().includes(roleKeyword)
  }).length
}

function getDayStats(dateEntry, responses) {
  const slots = dateEntry.slots || []
  let available = 0
  let validated = 0
  let pending = 0
  let neededInfi = 0
  let neededMed = 0
  let validatedInfi = 0
  let validatedMed = 0

  for (const slot of slots) {
    neededInfi += Number(slot.infi_needed) || 0
    neededMed += Number(slot.med_needed) || 0
    const slotRes = (responses || []).filter(r => r.slot_id === slot.id && r.response === 'available')
    available += slotRes.length
    validated += slotRes.filter(r => r.admin_status === 'validated').length
    pending += slotRes.filter(r => r.admin_status === 'pending' || !r.admin_status).length
    validatedInfi += countValidatedByRole(slotRes, 'INFI')
    validatedMed += countValidatedByRole(slotRes, 'MED')
  }

  const totalNeeded = neededInfi + neededMed
  const totalValidated = validatedInfi + validatedMed
  const isComplete = totalNeeded > 0 && totalValidated >= totalNeeded

  return {
    available,
    validated,
    pending,
    neededInfi,
    neededMed,
    validatedInfi,
    validatedMed,
    slotsCount: slots.length,
    isComplete,
    hasActivity: available > 0 || pending > 0,
  }
}

function cellStyle(stats, isSelected, isToday, hasDate) {
  if (!hasDate) return { background:'var(--row-alt)', cursor: 'default' }
  if (isSelected) return { background: '#a7f3d0', border: '2px solid #059669', cursor: 'pointer' }
  if (stats?.isComplete) return { background: '#d1fae5', cursor: 'pointer' }
  if (stats?.pending > 0) return { background: '#fef3c7', cursor: 'pointer' }
  if (stats?.available > 0) return { background: '#ecfdf5', cursor: 'pointer' }
  if (hasDate) return { background: '#f0fdf4', cursor: 'pointer', border: '1px dashed #bbf7d0' }
  return { background:'var(--card)', cursor: 'default' }
}

export default function AmbulanceResponsesCalendar({
  dates = [],
  responses = [],
  children,
}) {
  const dateByIso = useMemo(() => {
    const map = {}
    for (const d of dates) {
      const iso = toIsoDate(d.slot_date)
      if (iso) map[iso] = d
    }
    return map
  }, [dates])

  const sortedIsos = useMemo(() => Object.keys(dateByIso).sort(), [dateByIso])

  const [viewDate, setViewDate] = useState(() => {
    const first = sortedIsos[0]
    if (first) {
      const [y, m] = first.split('-').map(Number)
      return new Date(y, m - 1, 1)
    }
    return new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  })

  const [selectedIso, setSelectedIso] = useState(sortedIsos[0] || null)

  const statsByIso = useMemo(() => {
    const out = {}
    for (const iso of sortedIsos) {
      out[iso] = getDayStats(dateByIso[iso], responses)
    }
    return out
  }, [sortedIsos, dateByIso, responses])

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

  const todayKey = toLocalISODate(new Date())
  const selectedDate = selectedIso ? dateByIso[selectedIso] : null

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <button type="button" onClick={() => setViewDate(new Date(year, month - 1, 1))} style={navBtn}>‹</button>
        <div style={{ fontWeight: 700, fontSize: 16 }}>{MONTHS_FR[month]} {year}</div>
        <button type="button" onClick={() => setViewDate(new Date(year, month + 1, 1))} style={navBtn}>›</button>
      </div>

      <div style={{ display: 'flex', gap: 16, marginBottom: 12, flexWrap: 'wrap', fontSize: 11, color: '#6b7280' }}>
        <LegendDot bg="#d1fae5" border="#6ee7b7" label="Complet" />
        <LegendDot bg="#fef3c7" border="#fcd34d" label="En attente" />
        <LegendDot bg="#ecfdf5" border="#bbf7d0" label="Inscriptions" />
        <LegendDot bg="#f0fdf4" border="#bbf7d0" dashed label="Aucune réponse" />
      </div>

      <div style={{ background:'var(--card)', borderRadius: 12, border: '1px solid #e5e7eb', overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', background:'var(--row-alt)', borderBottom: '1px solid #e5e7eb' }}>
          {DAYS_FR.map((d, i) => (
            <div key={d} style={{ padding: '8px 0', textAlign: 'center', fontSize: 11, fontWeight: 700, color: i >= 5 ? '#059669' : '#6b7280' }}>
              {d}
            </div>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
          {cells.map((day, i) => {
            if (!day) {
              return <div key={`b-${i}`} style={{ minHeight: 72, background:'var(--row-alt)' }} />
            }

            const iso = toLocalISODate(day)
            const dateEntry = dateByIso[iso]
            const stats = statsByIso[iso]
            const hasDate = !!dateEntry
            const isSelected = selectedIso === iso
            const isToday = iso === todayKey
            const base = cellStyle(stats, isSelected, isToday, hasDate)

            return (
              <button
                key={iso}
                type="button"
                disabled={!hasDate}
                onClick={() => hasDate && setSelectedIso(iso)}
                style={{
                  minHeight: 72,
                  padding: '6px 4px',
                  border: 'none',
                  borderRight: (i + 1) % 7 !== 0 ? '1px solid #f3f4f6' : 'none',
                  borderBottom: i < cells.length - 7 ? '1px solid #f3f4f6' : 'none',
                  textAlign: 'left',
                  ...base,
                  opacity: hasDate ? 1 : 0.35,
                }}
              >
                <div style={{
                  fontSize: 13,
                  fontWeight: isToday || isSelected ? 800 : 600,
                  color: isToday ? '#047857' : '#374151',
                  marginBottom: 4,
                }}>
                  {day.getDate()}
                </div>

                {hasDate && stats && (
                  <div style={{ fontSize: 10, lineHeight: 1.35 }}>
                    <div style={{ fontWeight: 700, color: '#047857' }}>
                      {stats.available} inscrit{stats.available > 1 ? 's' : ''}
                    </div>
                    {stats.pending > 0 && (
                      <div style={{ color: '#b45309', fontWeight: 600 }}>{stats.pending} attente</div>
                    )}
                    {stats.validated > 0 && (
                      <div style={{ color: '#059669' }}>{stats.validated} validé{stats.validated > 1 ? 's' : ''}</div>
                    )}
                    <div style={{ color: '#6b7280', marginTop: 2 }}>
                      {stats.slotsCount} créneau{stats.slotsCount > 1 ? 'x' : ''}
                    </div>
                  </div>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {selectedDate ? (
        <div style={{ marginTop: 20 }}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 12,
            flexWrap: 'wrap',
            gap: 8,
          }}>
            <h4 style={{ margin: 0, fontSize: 16, color: '#065f46' }}>
              {formatLongDate(selectedIso)}
            </h4>
            {statsByIso[selectedIso] && (
              <div style={{ fontSize: 13, color: '#047857', fontWeight: 600 }}>
                {statsByIso[selectedIso].available} inscription(s)
                {' · '}{statsByIso[selectedIso].validatedInfi}/{statsByIso[selectedIso].neededInfi} INFI
                {' · '}{statsByIso[selectedIso].validatedMed}/{statsByIso[selectedIso].neededMed} MED validés
              </div>
            )}
          </div>
          {children(selectedDate, formatLongDate(selectedIso))}
        </div>
      ) : (
        <div className="small-muted" style={{ marginTop: 16, fontSize: 13 }}>
          Cliquez sur un jour du calendrier pour voir les créneaux et valider les inscriptions.
        </div>
      )}
    </div>
  )
}

function LegendDot({ bg, border, label, dashed }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span style={{
        width: 14,
        height: 14,
        borderRadius: 4,
        background: bg,
        border: dashed ? `1px dashed ${border}` : `1px solid ${border}`,
      }} />
      {label}
    </span>
  )
}

const navBtn = {
  width: 34,
  height: 34,
  borderRadius: 8,
  border: '1px solid #e5e7eb',
  background:'var(--card)',
  cursor: 'pointer',
  fontSize: 18,
  fontWeight: 700,
}
