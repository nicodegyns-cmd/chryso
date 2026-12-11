import React, { useEffect, useState } from 'react'
import { DISPONIBILITE_ACTIVITIES } from '../constants/disponibiliteActivities'
import MonthlyAvailabilityCalendar, { MONTHS_FR } from './MonthlyAvailabilityCalendar'

function displayName(entry) {
  const name = [entry.first_name, entry.last_name].filter(Boolean).join(' ').trim()
  return name || entry.email
}

function adminStatusMeta(status) {
  if (status === 'validated') return { label: 'Validé', bg: '#ecfdf5', color: '#047857', border: '#6ee7b7' }
  if (status === 'rejected') return { label: 'Refusé', bg: '#fef2f2', color: '#dc2626', border: '#fca5a5' }
  if (status === 'pending') return { label: 'En attente', bg: '#fffbeb', color: '#b45309', border: '#fcd34d' }
  return null
}

function ResponseRow({ entry, onValidate, updatingId }) {
  const st = adminStatusMeta(entry.admin_status || 'pending')
  const busy = updatingId === entry.id
  const isAvailable = entry.status === 'available'

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      padding: '12px 14px',
      background: isAvailable ? 'var(--card)' : 'var(--row-alt)',
      borderRadius: 10,
      border: '1px solid #e5e7eb',
      flexWrap: 'wrap',
    }}>
      <div style={{ flex: 1, minWidth: 160 }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>{displayName(entry)}</div>
        <div style={{ fontSize: 12, color: '#6b7280' }}>
          {[entry.user_role, entry.slot_label && `${entry.slot_label}${entry.start_time ? ` (${entry.start_time}–${entry.end_time})` : ''}`, entry.email].filter(Boolean).join(' · ')}
        </div>
      </div>
      {!isAvailable ? (
        <span className="small-muted" style={{ fontSize: 13 }}>Indisponible</span>
      ) : (
        <>
          {st && (
            <span style={{
              fontSize: 12,
              fontWeight: 600,
              padding: '4px 10px',
              borderRadius: 999,
              background: st.bg,
              color: st.color,
              border: `1px solid ${st.border}`,
            }}>
              {st.label}
            </span>
          )}
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              disabled={busy || entry.admin_status === 'validated'}
              onClick={() => onValidate(entry.id, 'validated')}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                border: '1px solid #6ee7b7',
                background: '#ecfdf5',
                color: '#047857',
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              {busy ? '…' : 'Valider'}
            </button>
            <button
              type="button"
              disabled={busy || entry.admin_status === 'rejected'}
              onClick={() => onValidate(entry.id, 'rejected')}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                border: '1px solid #fca5a5',
                background: '#fef2f2',
                color: '#dc2626',
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              Refuser
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export default function AvailabilityAdminPanel() {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [activity, setActivity] = useState(DISPONIBILITE_ACTIVITIES[0] || '')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [selectedDate, setSelectedDate] = useState(null)
  const [updatingId, setUpdatingId] = useState(null)

  async function fetchData(keepSelection = false) {
    if (!activity) return
    setLoading(true)
    try {
      const r = await fetch(
        `/api/admin/monthly-availability?activity=${encodeURIComponent(activity)}&year=${year}&month=${month}`
      )
      if (!r.ok) throw new Error('fetch failed')
      const json = await r.json()
      setData(json)
      if (!keepSelection) setSelectedDate(null)
    } catch (e) {
      console.error(e)
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchData(false) }, [activity, year, month])

  function shiftMonth(delta) {
    const d = new Date(year, month - 1 + delta, 1)
    setYear(d.getFullYear())
    setMonth(d.getMonth() + 1)
  }

  async function handleValidate(entryId, adminStatus) {
    setUpdatingId(entryId)
    try {
      const r = await fetch(`/api/admin/monthly-availability/${entryId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admin_status: adminStatus }),
      })
      if (!r.ok) throw new Error('update failed')
      await fetchData(true)
    } catch (e) {
      alert('Erreur lors de la mise à jour')
    } finally {
      setUpdatingId(null)
    }
  }

  const entriesOnDate = selectedDate ? (data?.entriesByDate?.[selectedDate] || []) : []
  const availableOnDate = entriesOnDate.filter(e => e.status === 'available')
  const unavailableOnDate = entriesOnDate.filter(e => e.status === 'unavailable')
  const dayStat = selectedDate ? data?.dayStats?.[selectedDate] : null

  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ margin: '0 0 4px 0' }}>Disponibilités du mois</h2>
        <p style={{ margin: 0, fontSize: 13, color: '#6b7280' }}>
          Cliquez sur un jour pour voir les réponses et valider ou refuser les disponibilités.
        </p>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" onClick={() => shiftMonth(-1)}>←</button>
          <strong style={{ minWidth: 140, textAlign: 'center' }}>
            {MONTHS_FR[month - 1]} {year}
          </strong>
          <button type="button" onClick={() => shiftMonth(1)}>→</button>
        </div>
        <select
          value={activity}
          onChange={e => setActivity(e.target.value)}
          style={{ padding: 8, borderRadius: 6, border: '1px solid #d1d5db', background:'var(--card)' }}
        >
          {DISPONIBILITE_ACTIVITIES.map(name => (
            <option key={name} value={name}>{name}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="small-muted">Chargement…</div>
      ) : (
        <div style={{ display: 'grid', gap: 20 }}>
          <div className="card">
            <MonthlyAvailabilityCalendar
              year={year}
              month={month}
              dayMap={Object.fromEntries(
                Object.entries(data?.dayStats || {}).map(([date, stat]) => [
                  date,
                  stat.available > 0 ? 'available' : null,
                ])
              )}
              readOnly
              onDayClick={date => setSelectedDate(date)}
            />
          </div>

          {selectedDate && (
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                <h3 style={{ margin: 0, fontSize: 16 }}>
                  {new Date(selectedDate + 'T12:00:00').toLocaleDateString('fr-FR', {
                    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
                  })}
                </h3>
                {dayStat && (
                  <div style={{ display: 'flex', gap: 10, fontSize: 12, flexWrap: 'wrap' }}>
                    <span style={{ color: '#047857' }}>{dayStat.available} dispo.</span>
                    <span style={{ color: '#b45309' }}>{dayStat.pending} en attente</span>
                    <span style={{ color: '#059669' }}>{dayStat.validated} validé{dayStat.validated > 1 ? 's' : ''}</span>
                    <span style={{ color: '#dc2626' }}>{dayStat.rejected} refusé{dayStat.rejected > 1 ? 's' : ''}</span>
                  </div>
                )}
              </div>

              {entriesOnDate.length === 0 ? (
                <div className="small-muted">Aucune réponse pour ce jour.</div>
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  {availableOnDate.length > 0 && (
                    <>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#047857', textTransform: 'uppercase' }}>
                        Disponibles ({availableOnDate.length})
                      </div>
                      {availableOnDate.map(entry => (
                        <ResponseRow
                          key={entry.id}
                          entry={entry}
                          onValidate={handleValidate}
                          updatingId={updatingId}
                        />
                      ))}
                    </>
                  )}
                  {unavailableOnDate.length > 0 && (
                    <>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', marginTop: availableOnDate.length ? 8 : 0 }}>
                        Indisponibles ({unavailableOnDate.length})
                      </div>
                      {unavailableOnDate.map(entry => (
                        <ResponseRow key={entry.id} entry={entry} onValidate={handleValidate} updatingId={updatingId} />
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {data?.users?.length > 0 && (
            <div className="card" style={{ overflowX: 'auto' }}>
              <h3 style={{ margin: '0 0 12px 0', fontSize: 16 }}>Vue par utilisateur</h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: 600 }}>
                <thead>
                  <tr style={{ background:'var(--row-alt)' }}>
                    <th style={{ padding: 8, textAlign: 'left', position: 'sticky', left: 0, background:'var(--row-alt)' }}>Utilisateur</th>
                    {Array.from({ length: new Date(year, month, 0).getDate() }, (_, i) => i + 1).map(day => (
                      <th key={day} style={{ padding: 4, textAlign: 'center', minWidth: 22 }}>{day}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.users.map(user => (
                    <tr key={user.email} style={{ borderTop: '1px solid #f3f4f6' }}>
                      <td style={{ padding: 8, whiteSpace: 'nowrap', position: 'sticky', left: 0, background:'var(--card)' }}>
                        {displayName(user)}
                      </td>
                      {Array.from({ length: new Date(year, month, 0).getDate() }, (_, i) => {
                        const day = i + 1
                        const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                        const status = user.days?.[date]
                        return (
                          <td
                            key={date}
                            style={{
                              padding: 2,
                              textAlign: 'center',
                              cursor: 'pointer',
                              background: selectedDate === date ? '#f0fdf4' : 'transparent',
                            }}
                            onClick={() => setSelectedDate(date)}
                          >
                            {status === 'available' ? (
                              <span style={{ color: '#059669' }}>●</span>
                            ) : status === 'unavailable' ? (
                              <span style={{ color: '#dc2626' }}>●</span>
                            ) : (
                              <span style={{ color: '#e5e7eb' }}>·</span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
