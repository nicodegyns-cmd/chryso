import React from 'react'

function slotBtnStyle(active) {
  return {
    padding: '10px 14px',
    borderRadius: 8,
    border: '2px solid',
    borderColor: active ? '#059669' : '#d1d5db',
    background: active ? '#ecfdf5' : '#fff',
    color: active ? '#047857' : '#374151',
    fontWeight: active ? 700 : 500,
    cursor: 'pointer',
    fontSize: 14,
    textAlign: 'left',
    width: '100%',
  }
}

export default function DaySlotPicker({
  date,
  offeredSlots = [],
  unavailable = false,
  selectedSlotKeys = [],
  onToggleSlot,
  onSetUnavailable,
  onClearDay,
}) {
  if (!date) return null

  const dateLabel = new Date(date + 'T12:00:00').toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  return (
    <div style={{
      marginTop: 16,
      padding: 16,
      borderRadius: 12,
      border: '1px solid #d1d5db',
      background:'var(--row-alt)',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 2 }}>Jour sélectionné</div>
          <div style={{ fontWeight: 700, fontSize: 16, color:'var(--text)' }}>{dateLabel}</div>
        </div>
        <button type="button" onClick={onClearDay} style={{ fontSize: 12, color: '#6b7280' }}>
          Effacer ce jour
        </button>
      </div>

      <p style={{ margin: '0 0 12px 0', fontSize: 13, color: '#6b7280' }}>
        Sélectionnez les créneaux où vous êtes disponible :
      </p>

      <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
        {offeredSlots.map(slot => {
          const active = !unavailable && selectedSlotKeys.includes(slot.key)
          return (
            <button
              key={slot.key}
              type="button"
              onClick={() => onToggleSlot(slot.key)}
              style={slotBtnStyle(active)}
            >
              <div>{slot.label}</div>
              <div style={{ fontSize: 12, fontWeight: 400, color: '#6b7280', marginTop: 2 }}>
                {slot.start_time} – {slot.end_time}
              </div>
            </button>
          )
        })}
      </div>

      <button
        type="button"
        onClick={onSetUnavailable}
        style={{
          ...slotBtnStyle(unavailable),
          borderColor: unavailable ? '#fca5a5' : '#d1d5db',
          background: unavailable ? '#fef2f2' : '#fff',
          color: unavailable ? '#dc2626' : '#374151',
        }}
      >
        Indisponible toute la journée
      </button>
    </div>
  )
}
