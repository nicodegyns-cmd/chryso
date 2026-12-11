import React from 'react'
import { emptyAmbulanceSlot } from '../constants/disponibiliteActivities'

function formatDisplay(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

const inputStyle = {
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid #d1d5db',
  fontSize: 13,
}

export default function AmbulanceSlotsEditor({ dates = [], onChange }) {
  function updateDate(slotDate, updater) {
    onChange(dates.map(d => (d.slot_date === slotDate ? updater(d) : d)))
  }

  function addSlot(slotDate) {
    updateDate(slotDate, d => ({
      ...d,
      slots: [...(d.slots || []), emptyAmbulanceSlot()],
    }))
  }

  function removeSlot(slotDate, index) {
    updateDate(slotDate, d => ({
      ...d,
      slots: (d.slots || []).filter((_, i) => i !== index),
    }))
  }

  function updateSlot(slotDate, index, field, value) {
    updateDate(slotDate, d => ({
      ...d,
      slots: (d.slots || []).map((s, i) => (i === index ? { ...s, [field]: value } : s)),
    }))
  }

  if (!dates.length) {
    return (
      <div className="small-muted" style={{ fontSize: 13 }}>
        Sélectionnez des jours dans le calendrier, puis définissez les horaires et besoins par rôle.
      </div>
    )
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color:'var(--text-secondary)' }}>
        Horaires et besoins par jour
      </div>
      {dates.map(dateEntry => (
        <div
          key={dateEntry.slot_date}
          style={{
            padding: 12,
            borderRadius: 10,
            border: '1px solid #bbf7d0',
            background: '#f0fdf4',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10, color: '#047857' }}>
            {formatDisplay(dateEntry.slot_date)}
          </div>

          {(dateEntry.slots || []).map((slot, index) => (
            <div
              key={`${dateEntry.slot_date}-${index}`}
              style={{
                marginBottom: 8,
                paddingBottom: 8,
                borderBottom: index < (dateEntry.slots?.length || 0) - 1 ? '1px solid #d1fae5' : 'none',
              }}
            >
              <div style={{ marginBottom: 8 }}>
                <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Titre du créneau</label>
                <input
                  type="text"
                  value={slot.title || ''}
                  onChange={e => updateSlot(dateEntry.slot_date, index, 'title', e.target.value)}
                  placeholder="Ex. Garde jour, Permanence matin…"
                  style={{ ...inputStyle, width: '100%' }}
                />
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))',
                  gap: 8,
                  alignItems: 'end',
                }}
              >
              <div>
                <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Début</label>
                <input
                  type="time"
                  value={slot.start_time || ''}
                  onChange={e => updateSlot(dateEntry.slot_date, index, 'start_time', e.target.value)}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Fin</label>
                <input
                  type="time"
                  value={slot.end_time || ''}
                  onChange={e => updateSlot(dateEntry.slot_date, index, 'end_time', e.target.value)}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>INFI</label>
                <input
                  type="number"
                  min={0}
                  value={slot.infi_needed ?? 0}
                  onChange={e => updateSlot(dateEntry.slot_date, index, 'infi_needed', Number(e.target.value))}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>MED</label>
                <input
                  type="number"
                  min={0}
                  value={slot.med_needed ?? 0}
                  onChange={e => updateSlot(dateEntry.slot_date, index, 'med_needed', Number(e.target.value))}
                  style={inputStyle}
                />
              </div>
              <button
                type="button"
                onClick={() => removeSlot(dateEntry.slot_date, index)}
                disabled={(dateEntry.slots || []).length <= 1}
                style={{
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: '1px solid #fca5a5',
                  background:'var(--card)',
                  color: '#dc2626',
                  cursor: (dateEntry.slots || []).length <= 1 ? 'not-allowed' : 'pointer',
                  fontSize: 12,
                  opacity: (dateEntry.slots || []).length <= 1 ? 0.5 : 1,
                }}
              >
                Supprimer
              </button>
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={() => addSlot(dateEntry.slot_date)}
            style={{
              marginTop: 4,
              padding: '6px 12px',
              borderRadius: 6,
              border: '1px solid #6ee7b7',
              background:'var(--card)',
              color: '#047857',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            + Ajouter un créneau
          </button>
        </div>
      ))}
    </div>
  )
}
