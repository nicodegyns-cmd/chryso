import React, { useState } from 'react'
import { isAmbulanceActivity } from '../constants/disponibiliteActivities'
import AmbulanceResponsesCalendar from './AmbulanceResponsesCalendar'
import MissionLocationsMap from './MissionLocationsMap'

function formatDate(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

function displayName(r) {
  const name = [r.first_name, r.last_name].filter(Boolean).join(' ').trim()
  if (name) return name
  if (r.email) return r.email
  if (r.user_email) return r.user_email
  return 'Utilisateur'
}

function adminStatusMeta(status) {
  if (status === 'validated') return { label: 'Validé', bg: '#ecfdf5', color: '#047857', border: '#6ee7b7' }
  if (status === 'rejected') return { label: 'Refusé', bg: '#fef2f2', color: '#dc2626', border: '#fca5a5' }
  if (status === 'pending') return { label: 'En attente', bg: '#fffbeb', color: '#b45309', border: '#fcd34d' }
  return null
}

function countValidatedByRole(available, roleKeyword) {
  return available.filter(r => {
    if (r.admin_status !== 'validated') return false
    const role = String(r.user_role || '').toUpperCase()
    return role.includes(roleKeyword)
  }).length
}

function SlotCard({ slot, dateLabel, responses, onValidate, updatingId }) {
  const slotResponses = (responses || []).filter(r => r.slot_id === slot.id)
  const available = slotResponses.filter(r => r.response === 'available')
  const unavailable = slotResponses.filter(r => r.response === 'unavailable')

  const validatedInfi = countValidatedByRole(available, 'INFI')
  const validatedMed = countValidatedByRole(available, 'MED')

  return (
    <div style={{
      border: '1px solid #e5e7eb',
      borderRadius: 12,
      overflow: 'hidden',
      background:'var(--card)',
    }}>
      <div style={{
        padding: '14px 16px',
        background: 'linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 100%)',
        borderBottom: '1px solid #d1fae5',
      }}>
        <div style={{ fontWeight: 700, fontSize: 15, color: '#065f46', marginBottom: 4 }}>
          {slot.title || 'Créneau'} — {slot.start_time} – {slot.end_time}
        </div>
        <div style={{ fontSize: 13, color: '#047857' }}>
          {dateLabel}
        </div>
        <div style={{ display: 'flex', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
          <span style={needBadgeStyle}>
            Besoin : {slot.infi_needed} INFI · {slot.med_needed} MED
          </span>
          <span style={{ ...needBadgeStyle, background:'var(--card)' }}>
            Validés : {validatedInfi}/{slot.infi_needed} INFI · {validatedMed}/{slot.med_needed} MED
          </span>
          <span style={{ ...needBadgeStyle, background:'var(--card)' }}>
            {available.length} inscription{available.length > 1 ? 's' : ''}
          </span>
        </div>
      </div>

      <div style={{ padding: 16 }}>
        {available.length === 0 && unavailable.length === 0 ? (
          <div className="small-muted" style={{ fontSize: 13 }}>Aucune réponse pour ce créneau.</div>
        ) : (
          <>
            {available.length > 0 && (
              <div style={{ marginBottom: unavailable.length ? 16 : 0 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color:'var(--text-secondary)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Inscrits (disponibles)
                </div>
                <div style={{ display: 'grid', gap: 8 }}>
                  {available.map(r => (
                    <ResponseRow key={r.id} r={r} onValidate={onValidate} updatingId={updatingId} />
                  ))}
                </div>
              </div>
            )}
            {unavailable.length > 0 && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#9ca3af', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Indisponibles
                </div>
                <div style={{ display: 'grid', gap: 6 }}>
                  {unavailable.map(r => (
                    <div key={r.id} style={{ ...rowStyle, opacity: 0.75, background:'var(--row-alt)' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{displayName(r)}</div>
                        {r.user_role && <div className="small-muted" style={{ fontSize: 12 }}>{r.user_role}</div>}
                      </div>
                      <span style={{ fontSize: 12, color: '#6b7280' }}>Indisponible</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function ResponseRow({ r, onValidate, updatingId }) {
  const st = adminStatusMeta(r.admin_status || 'pending')
  const busy = updatingId === r.id

  return (
    <div style={rowStyle}>
      <div style={{ flex: 1, minWidth: 160 }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>{displayName(r)}</div>
        <div style={{ fontSize: 12, color: '#6b7280' }}>
          {[r.user_role, r.email || r.user_email].filter(Boolean).join(' · ')}
        </div>
      </div>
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
          disabled={busy || r.admin_status === 'validated'}
          onClick={() => onValidate(r.id, 'validated')}
          style={btnValidate}
        >
          {busy ? '…' : 'Valider'}
        </button>
        <button
          type="button"
          disabled={busy || r.admin_status === 'rejected'}
          onClick={() => onValidate(r.id, 'rejected')}
          style={btnReject}
        >
          Refuser
        </button>
      </div>
    </div>
  )
}

function DateSection({ date, responses, onValidate, updatingId, hasSlots }) {
  const dateLabel = formatDate(date.slot_date)

  if (hasSlots) {
    return (
      <div style={{ display: 'grid', gap: 12 }}>
        {(date.slots || []).map(slot => (
          <SlotCard
            key={slot.id}
            slot={slot}
            dateLabel={dateLabel}
            responses={responses}
            onValidate={onValidate}
            updatingId={updatingId}
          />
        ))}
      </div>
    )
  }

  const dateResponses = (responses || []).filter(r => r.date_id === date.id && !r.slot_id)
  const available = dateResponses.filter(r => r.response === 'available')
  const unavailable = dateResponses.filter(r => r.response === 'unavailable')

  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 12, padding: 16, background:'var(--card)' }}>
      <div style={{ fontWeight: 700, marginBottom: 12 }}>{dateLabel}{date.label ? ` — ${date.label}` : ''}</div>
      {available.length === 0 && unavailable.length === 0 ? (
        <div className="small-muted">Aucune réponse.</div>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          {available.map(r => (
            <ResponseRow key={r.id} r={r} onValidate={onValidate} updatingId={updatingId} />
          ))}
          {unavailable.map(r => (
            <div key={r.id} style={{ ...rowStyle, opacity: 0.75 }}>
              <div style={{ fontWeight: 600 }}>{displayName(r)}</div>
              <span className="small-muted">Indisponible</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function AvailabilityResponsesPanel({ detail, onClose, onRefresh }) {
  const [updatingId, setUpdatingId] = useState(null)
  const item = detail?.item
  const responses = detail?.responses || []
  const dates = detail?.dates || []

  async function handleValidate(responseId, adminStatus) {
    setUpdatingId(responseId)
    try {
      const r = await fetch(`/api/admin/availability/responses/${responseId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admin_status: adminStatus }),
      })
      if (!r.ok) throw new Error('update failed')
      await onRefresh?.()
    } catch (e) {
      alert('Erreur lors de la mise à jour')
    } finally {
      setUpdatingId(null)
    }
  }

  if (!item) return null

  const totalAvailable = responses.filter(r => r.response === 'available').length
  const totalValidated = responses.filter(r => r.admin_status === 'validated').length
  const totalPending = responses.filter(r => r.response === 'available' && (r.admin_status === 'pending' || !r.admin_status)).length
  const useCalendar = isAmbulanceActivity(item.activity_label) && dates.some(d => (d.slots || []).length > 0)

  return (
    <div className="card" style={{ marginTop: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 20 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span style={{
              background: '#059669',
              color: '#fff',
              fontSize: 12,
              fontWeight: 700,
              padding: '4px 10px',
              borderRadius: 6,
            }}>
              {item.activity_label || 'Activité'}
            </span>
            <span style={{
              fontSize: 12,
              fontWeight: 600,
              color: item.status === 'open' ? '#047857' : '#6b7280',
            }}>
              {item.status === 'open' ? 'Ouvert' : 'Clôturé'}
            </span>
          </div>
          <h3 style={{ margin: '0 0 6px 0', fontSize: 20 }}>{item.title}</h3>
          {item.description && (
            <p style={{ margin: '0 0 8px 0', color:'var(--text-secondary)', fontSize: 14 }}>{item.description}</p>
          )}
          {item.mission_location && (
            <div style={{ margin: '0 0 8px 0', fontSize: 14, color:'var(--text-secondary)' }}>
              📍 <strong>Lieu de mission :</strong> {item.mission_location}
              {item.mission_time && (
                <span> · <strong>Heure :</strong> {item.mission_time}</span>
              )}
            </div>
          )}
          {!item.mission_location && item.mission_time && (
            <div style={{ margin: '0 0 8px 0', fontSize: 14, color:'var(--text-secondary)' }}>
              🕐 <strong>Heure sur lieu de mission :</strong> {item.mission_time}
            </div>
          )}
          {item.departure_location && (
            <div style={{ margin: '0 0 8px 0', fontSize: 14, color:'var(--text-secondary)' }}>
              🚩 <strong>Point de départ :</strong> {item.departure_location}
              {item.meeting_time && (
                <span> · <strong>Rendez-vous à</strong> {item.meeting_time}</span>
              )}
            </div>
          )}
          {!item.departure_location && item.meeting_time && (
            <div style={{ margin: '0 0 8px 0', fontSize: 14, color:'var(--text-secondary)' }}>
              🕐 <strong>Rendez-vous à</strong> {item.meeting_time}
            </div>
          )}
          <MissionLocationsMap
            missionLat={item.mission_lat}
            missionLon={item.mission_lon}
            departureLat={item.departure_lat}
            departureLon={item.departure_lon}
            height={220}
          />
          <div className="small-muted" style={{ fontSize: 13 }}>
            {item.deadline_date ? `Réponses acceptées jusqu'au ${formatDate(item.deadline_date)}` : 'Sans date limite'}
            {' · '}{dates.length} jour{dates.length > 1 ? 's' : ''}
          </div>
        </div>
        <button type="button" onClick={onClose}>Fermer</button>
      </div>

      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <StatBox label="Disponibles" value={totalAvailable} color="#047857" bg="#ecfdf5" />
        <StatBox label="En attente" value={totalPending} color="#b45309" bg="#fffbeb" />
        <StatBox label="Validés" value={totalValidated} color="#059669" bg="#f0fdf4" />
      </div>

      {useCalendar ? (
        <AmbulanceResponsesCalendar dates={dates} responses={responses}>
          {(dateEntry, dateLabel) => (
            <div style={{ display: 'grid', gap: 12 }}>
              {(dateEntry.slots || []).map(slot => (
                <SlotCard
                  key={slot.id}
                  slot={slot}
                  dateLabel={dateLabel}
                  responses={responses}
                  onValidate={handleValidate}
                  updatingId={updatingId}
                />
              ))}
            </div>
          )}
        </AmbulanceResponsesCalendar>
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          {dates.map(d => (
            <DateSection
              key={d.id}
              date={d}
              responses={responses}
              onValidate={handleValidate}
              updatingId={updatingId}
              hasSlots={(d.slots || []).length > 0}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function StatBox({ label, value, color, bg }) {
  return (
    <div style={{ flex: '1 1 120px', minWidth: 120, padding: '12px 16px', borderRadius: 10, background: bg, border: '1px solid #e5e7eb' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 800, color }}>{value}</div>
    </div>
  )
}

const needBadgeStyle = {
  fontSize: 12,
  fontWeight: 600,
  padding: '4px 10px',
  borderRadius: 6,
  background: '#ecfdf5',
  color: '#047857',
  border: '1px solid #bbf7d0',
}

const rowStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  flexWrap: 'wrap',
  padding: '10px 12px',
  borderRadius: 8,
  border: '1px solid #e5e7eb',
  background:'var(--card)',
}

const btnValidate = {
  padding: '6px 12px',
  borderRadius: 6,
  border: 'none',
  background: '#059669',
  color: '#fff',
  fontWeight: 600,
  fontSize: 12,
  cursor: 'pointer',
}

const btnReject = {
  padding: '6px 12px',
  borderRadius: 6,
  border: '1px solid #fca5a5',
  background:'var(--card)',
  color: '#dc2626',
  fontWeight: 600,
  fontSize: 12,
  cursor: 'pointer',
}
