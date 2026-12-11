import React, { useEffect, useState } from 'react'
import {
  DISPONIBILITE_ACTIVITIES,
  DISPONIBILITE_SLOT_ROLES,
  DEFAULT_SLOT_ALLOWED_ROLES,
  getTimeSlotsForActivity,
} from '../constants/disponibiliteActivities'

const inputStyle = {
  padding: '8px 10px',
  borderRadius: 6,
  border: '1px solid #d1d5db',
  fontSize: 13,
  width: '100%',
}

function emptySlot() {
  return {
    label: '',
    start_time: '08:00',
    end_time: '18:00',
    allowed_roles: [...DEFAULT_SLOT_ALLOWED_ROLES],
  }
}

function mapSlotFromApi(s) {
  return {
    key: s.key,
    label: s.label,
    start_time: s.start_time,
    end_time: s.end_time,
    allowed_roles: s.allowed_roles?.length ? s.allowed_roles : [...DEFAULT_SLOT_ALLOWED_ROLES],
  }
}

export default function ActivityTimeSlotsEditor() {
  const defaultActivity = DISPONIBILITE_ACTIVITIES[0] || 'IMA'
  const [activity, setActivity] = useState(defaultActivity)
  const [slots, setSlots] = useState(() => getTimeSlotsForActivity(defaultActivity))
  const [isCustom, setIsCustom] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (!activity) return
    let cancelled = false
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 15000)

    setLoading(true)
    setDirty(false)
    setSlots(getTimeSlotsForActivity(activity))

    fetch(`/api/admin/activity-time-slots?activity=${encodeURIComponent(activity)}`, {
      signal: controller.signal,
    })
      .then(r => r.ok ? r.json() : { slots: getTimeSlotsForActivity(activity), is_custom: false })
      .then(data => {
        if (cancelled) return
        const list = (data.slots || []).map(mapSlotFromApi)
        if (list.length) setSlots(list)
        setIsCustom(Boolean(data.is_custom))
      })
      .catch(err => {
        if (err?.name !== 'AbortError') console.error(err)
      })
      .finally(() => {
        clearTimeout(timeoutId)
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
      clearTimeout(timeoutId)
      controller.abort()
    }
  }, [activity])

  function updateSlot(index, field, value) {
    setSlots(prev => prev.map((s, i) => (i === index ? { ...s, [field]: value } : s)))
    setDirty(true)
  }

  function addSlot() {
    setSlots(prev => [...prev, emptySlot()])
    setDirty(true)
  }

  function removeSlot(index) {
    setSlots(prev => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)))
    setDirty(true)
  }

  function moveSlot(index, delta) {
    const next = index + delta
    if (next < 0 || next >= slots.length) return
    setSlots(prev => {
      const copy = [...prev]
      const [item] = copy.splice(index, 1)
      copy.splice(next, 0, item)
      return copy
    })
    setDirty(true)
  }

  function toggleSlotRole(index, role) {
    setSlots(prev => prev.map((s, i) => {
      if (i !== index) return s
      const roles = new Set(s.allowed_roles || [])
      if (roles.has(role)) roles.delete(role)
      else roles.add(role)
      return { ...s, allowed_roles: [...roles] }
    }))
    setDirty(true)
  }

  async function handleSave() {
    setSaving(true)
    try {
      const r = await fetch('/api/admin/activity-time-slots', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activity_label: activity, slots }),
      })
      if (!r.ok) {
        const err = await r.json().catch(() => ({}))
        throw new Error(err.error || 'save failed')
      }
      const data = await r.json()
      setSlots((data.slots || []).map(mapSlotFromApi))
      setIsCustom(true)
      setDirty(false)
    } catch (e) {
      alert('Erreur lors de l\'enregistrement des créneaux')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ margin: '0 0 4px 0' }}>Créneaux horaires par activité</h2>
        <p style={{ margin: 0, fontSize: 13, color: '#6b7280' }}>
          Définissez les horaires proposés aux utilisateurs et les rôles autorisés pour chaque créneau.
        </p>
      </div>

      <div style={{ marginBottom: 16 }}>
        <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 6 }}>Activité</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {DISPONIBILITE_ACTIVITIES.map(name => (
            <button
              key={name}
              type="button"
              onClick={() => setActivity(name)}
              style={{
                padding: '8px 14px',
                borderRadius: 999,
                border: '1px solid',
                borderColor: activity === name ? '#2563eb' : '#d1d5db',
                background: activity === name ? '#eff6ff' : '#fff',
                color: activity === name ? '#1d4ed8' : '#374151',
                fontWeight: activity === name ? 700 : 500,
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      {!isCustom && !loading && (
        <div style={{ marginBottom: 12, padding: 10, borderRadius: 8, background: '#f0f9ff', color: '#0369a1', fontSize: 13 }}>
          Créneaux par défaut affichés. Enregistrez pour personnaliser cette activité.
        </div>
      )}

      {loading && <div className="small-muted" style={{ marginBottom: 8 }}>Synchronisation…</div>}

      <div style={{ display: 'grid', gap: 10 }}>
        {slots.map((slot, index) => (
            <div
              key={`${activity}-${index}`}
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr)) auto',
                gap: 10,
                alignItems: 'end',
                padding: 12,
                borderRadius: 10,
                border: '1px solid #e5e7eb',
                background:'var(--card)',
              }}
            >
              <div>
                <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Libellé</label>
                <input
                  type="text"
                  value={slot.label}
                  onChange={e => updateSlot(index, 'label', e.target.value)}
                  placeholder="Ex. Matin, Journée…"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Début</label>
                <input
                  type="time"
                  value={slot.start_time}
                  onChange={e => updateSlot(index, 'start_time', e.target.value)}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Fin</label>
                <input
                  type="time"
                  value={slot.end_time}
                  onChange={e => updateSlot(index, 'end_time', e.target.value)}
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, color: '#6b7280', marginBottom: 4 }}>Ouvert pour</label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {DISPONIBILITE_SLOT_ROLES.map(role => {
                    const active = (slot.allowed_roles || []).includes(role.value)
                    return (
                      <label
                        key={role.value}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 13,
                          padding: '6px 10px',
                          borderRadius: 999,
                          border: '1px solid',
                          borderColor: active ? '#2563eb' : '#d1d5db',
                          background: active ? '#eff6ff' : '#fff',
                          color: active ? '#1d4ed8' : '#374151',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleSlotRole(index, role.value)}
                          style={{ margin: 0 }}
                        />
                        {role.label}
                      </label>
                    )
                  })}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => moveSlot(index, -1)} disabled={index === 0} title="Monter">↑</button>
                <button type="button" onClick={() => moveSlot(index, 1)} disabled={index === slots.length - 1} title="Descendre">↓</button>
                <button
                  type="button"
                  onClick={() => removeSlot(index)}
                  disabled={slots.length <= 1}
                  style={{ color: '#dc2626' }}
                >
                  Supprimer
                </button>
              </div>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
            <button type="button" onClick={addSlot} style={{ fontSize: 13 }}>
              + Ajouter un créneau
            </button>
            <button
              type="button"
              className="primary"
              onClick={handleSave}
              disabled={saving || !dirty}
            >
              {saving ? 'Enregistrement…' : dirty ? 'Enregistrer les créneaux' : 'Enregistré'}
            </button>
          </div>
      </div>
    </div>
  )
}
