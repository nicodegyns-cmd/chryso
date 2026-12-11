import React, { useEffect, useState } from 'react'
import { DISPONIBILITE_ACTIVITIES, getTimeSlotsForActivity, filterTimeSlotsForRole } from '../constants/disponibiliteActivities'
import { useLocalStorage } from '../hooks/useLocalStorage'
import MonthlyAvailabilityCalendar, { MONTHS_FR } from './MonthlyAvailabilityCalendar'
import DaySlotPicker from './DaySlotPicker'

function entriesToState(entries) {
  const state = {}
  for (const e of entries || []) {
    state[e.date] = {
      unavailable: Boolean(e.unavailable),
      slotKeys: (e.slots || []).map(s => s.slot_key),
    }
  }
  return state
}

function stateToDayMap(dayState, offeredCount) {
  const map = {}
  for (const [date, entry] of Object.entries(dayState)) {
    if (entry.unavailable) map[date] = 'unavailable'
    else if (entry.slotKeys?.length) map[date] = entry.slotKeys.length >= offeredCount ? 'available' : 'partial'
    else map[date] = null
  }
  return map
}

function stateToEntries(dayState) {
  return Object.entries(dayState).map(([date, entry]) => {
    if (entry.unavailable) return { date, unavailable: true, slot_keys: [] }
    if (entry.slotKeys?.length) return { date, unavailable: false, slot_keys: entry.slotKeys }
    return null
  }).filter(Boolean)
}

export default function AvailabilityUserPanel({ email }) {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  const userRole = useLocalStorage('role', '')

  const defaultActivity = DISPONIBILITE_ACTIVITIES[0] || 'IMA'
  const [activity, setActivity] = useState(defaultActivity)
  const [offeredSlots, setOfferedSlots] = useState(() => getTimeSlotsForActivity(defaultActivity))
  const [dayState, setDayState] = useState({})
  const [selectedDate, setSelectedDate] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (!activity) return

    setOfferedSlots(filterTimeSlotsForRole(getTimeSlotsForActivity(activity), userRole))

    if (!email) {
      setDayState({})
      setLoading(false)
      return
    }

    let cancelled = false
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 15000)

    setLoading(true)
    setDirty(false)
    setSelectedDate(null)

    const roleParam = userRole ? `&user_role=${encodeURIComponent(userRole)}` : ''

    fetch(
      `/api/user/monthly-availability?email=${encodeURIComponent(email)}&activity=${encodeURIComponent(activity)}&year=${year}&month=${month}${roleParam}`,
      { signal: controller.signal },
    )
      .then(r => r.ok ? r.json() : { entries: [], offered_slots: filterTimeSlotsForRole(getTimeSlotsForActivity(activity), userRole) })
      .then(data => {
        if (cancelled) return
        const slots = data.offered_slots?.length
          ? data.offered_slots
          : filterTimeSlotsForRole(getTimeSlotsForActivity(activity), userRole)
        setOfferedSlots(slots)
        setDayState(entriesToState(data.entries))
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
  }, [email, activity, year, month, userRole])

  function handleDayClick(dateKey) {
    setSelectedDate(dateKey)
  }

  function updateDay(date, updater) {
    setDayState(prev => {
      const current = prev[date] || { unavailable: false, slotKeys: [] }
      const next = updater({ ...current, slotKeys: [...(current.slotKeys || [])] })
      const updated = { ...prev }
      if (!next.unavailable && !next.slotKeys?.length) delete updated[date]
      else updated[date] = next
      return updated
    })
    setDirty(true)
  }

  function handleToggleSlot(slotKey) {
    if (!selectedDate) return
    updateDay(selectedDate, entry => {
      if (entry.unavailable) {
        return { unavailable: false, slotKeys: [slotKey] }
      }
      const keys = new Set(entry.slotKeys || [])
      if (keys.has(slotKey)) keys.delete(slotKey)
      else keys.add(slotKey)
      return { unavailable: false, slotKeys: [...keys] }
    })
  }

  function handleSetUnavailable() {
    if (!selectedDate) return
    updateDay(selectedDate, entry => ({
      unavailable: !entry.unavailable,
      slotKeys: [],
    }))
  }

  function handleClearDay() {
    if (!selectedDate) return
    setDayState(prev => {
      const next = { ...prev }
      delete next[selectedDate]
      return next
    })
    setDirty(true)
  }

  async function handleSave() {
    if (!email || !activity) return
    setSaving(true)
    try {
      const entries = stateToEntries(dayState)
      const userRole = typeof window !== 'undefined' ? localStorage.getItem('role') || '' : ''
      const r = await fetch('/api/user/monthly-availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          activity_label: activity,
          year,
          month,
          entries,
          user_role: userRole,
        }),
      })
      if (!r.ok) throw new Error('save failed')
      const data = await r.json()
      setOfferedSlots(data.offered_slots || offeredSlots)
      setDayState(entriesToState(data.entries))
      setDirty(false)
    } catch (e) {
      alert('Erreur lors de l\'enregistrement')
    } finally {
      setSaving(false)
    }
  }

  const dayMap = stateToDayMap(dayState, offeredSlots.length)
  const selectedEntry = selectedDate ? dayState[selectedDate] : null
  const slotCount = Object.values(dayState).reduce((n, e) => n + (e.slotKeys?.length || 0), 0)
  const monthLabel = `${MONTHS_FR[month - 1]} ${year}`

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div>
          <h3 style={{ margin: '0 0 4px 0' }}>Mes disponibilités — {monthLabel}</h3>
          <p style={{ margin: 0, fontSize: 13, color: '#6b7280' }}>
            Cliquez sur un jour du calendrier, puis choisissez vos créneaux horaires.
          </p>
        </div>
        <button className="primary" onClick={handleSave} disabled={saving || !dirty || loading}>
          {saving ? 'Enregistrement…' : dirty ? 'Enregistrer' : 'Enregistré'}
        </button>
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
                borderColor: activity === name ? '#059669' : '#d1d5db',
                background: activity === name ? '#ecfdf5' : '#fff',
                color: activity === name ? '#047857' : '#374151',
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

      {!email && (
        <div style={{ marginBottom: 12, padding: 12, borderRadius: 8, background: '#fffbeb', color: '#92400e', fontSize: 13 }}>
          Connectez-vous pour enregistrer vos disponibilités.
        </div>
      )}

      {loading && <div className="small-muted" style={{ marginBottom: 8 }}>Chargement de vos disponibilités…</div>}

      <MonthlyAvailabilityCalendar
        year={year}
        month={month}
        dayMap={dayMap}
        selectedDate={selectedDate}
        onDayClick={handleDayClick}
        lockToCurrentMonth
      />

      <DaySlotPicker
        date={selectedDate}
        offeredSlots={offeredSlots}
        unavailable={selectedEntry?.unavailable || false}
        selectedSlotKeys={selectedEntry?.slotKeys || []}
        onToggleSlot={handleToggleSlot}
        onSetUnavailable={handleSetUnavailable}
        onClearDay={handleClearDay}
      />

      <div className="small-muted" style={{ marginTop: 12, fontSize: 13 }}>
        {slotCount} créneau{slotCount > 1 ? 'x' : ''} sélectionné{slotCount > 1 ? 's' : ''} pour <strong>{activity}</strong>
      </div>
    </div>
  )
}
