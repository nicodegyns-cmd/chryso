import React, { useState } from 'react'
import { DISPONIBILITE_ACTIVITIES, isAmbulanceActivity } from '../constants/disponibiliteActivities'
import MissionLocationPicker from './MissionLocationPicker'
import DeparturePointSelect from './DeparturePointSelect'
import MultiDateCalendar from './MultiDateCalendar'
import AmbulanceSlotsEditor from './AmbulanceSlotsEditor'
import MissionLocationsMap from './MissionLocationsMap'

const EMPTY_FORM = {
  activity_label: '',
  title: '',
  mission_location: '',
  mission_lat: null,
  mission_lon: null,
  mission_time: '',
  departure_location: '',
  departure_lat: null,
  departure_lon: null,
  meeting_time: '',
  description: '',
  deadline_date: '',
  selectedDates: [],
}

const FORM_TABS = [
  { id: 'informations', label: 'Informations' },
  { id: 'dates', label: 'Dates & créneaux' },
  { id: 'complements', label: 'Compléments' },
]

const inputStyle = {
  width: '100%',
  padding: 8,
  borderRadius: 6,
  border: '1px solid #d1d5db',
  fontSize: 14,
}

function tabButtonStyle(active) {
  return {
    padding: '10px 18px',
    border: 'none',
    cursor: 'pointer',
    fontSize: 14,
    fontWeight: active ? 700 : 500,
    color: active ? '#1d4ed8' : '#6b7280',
    background: 'transparent',
    borderBottom: active ? '2px solid #2563eb' : '2px solid transparent',
    marginBottom: -1,
  }
}

function isCoord(lat, lon) {
  return Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))
}

const ERROR_LABELS = {
  title_required: 'Le titre est obligatoire.',
  mission_location_required: 'Le lieu de mission est obligatoire.',
  mission_coords_required: 'Sélectionnez le lieu de mission dans la liste de suggestions.',
  activity_required: 'Choisissez une activité.',
  dates_required: 'Sélectionnez au moins une date.',
  ambulance_slots_required: 'Définissez les créneaux pour chaque jour (Ambulance).',
  ambulance_slot_times_required: 'Renseignez les horaires de chaque créneau.',
  ambulance_slot_title_required: 'Chaque créneau doit avoir un titre.',
  ambulance_slot_roles_required: 'Indiquez au moins un besoin INFI ou MED par créneau.',
}

export default function CreateMissionForm({ onCreated }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [tab, setTab] = useState('informations')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(false)

  const ambulanceMode = isAmbulanceActivity(form.activity_label)

  function updateField(field, value) {
    setForm(prev => ({ ...prev, [field]: value }))
    setError(null)
    setSuccess(false)
  }

  function resetForm() {
    setForm(EMPTY_FORM)
    setTab('informations')
    setError(null)
    setSuccess(false)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSuccess(false)

    if (!form.activity_label) {
      setError(ERROR_LABELS.activity_required)
      setTab('informations')
      return
    }
    if (!form.title.trim()) {
      setError(ERROR_LABELS.title_required)
      setTab('informations')
      return
    }
    if (!form.mission_location.trim() || !isCoord(form.mission_lat, form.mission_lon)) {
      setError(ERROR_LABELS.mission_coords_required)
      setTab('informations')
      return
    }
    if (!form.selectedDates.length) {
      setError(ERROR_LABELS.dates_required)
      setTab('dates')
      return
    }

    setSaving(true)
    try {
      const adminEmail = typeof window !== 'undefined' ? localStorage.getItem('email') || '' : ''
      const r = await fetch('/api/admin/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          admin_email: adminEmail,
          title: form.title.trim(),
          description: form.description.trim() || null,
          activity_label: form.activity_label,
          activity_id: null,
          mission_location: form.mission_location.trim(),
          mission_lat: form.mission_lat,
          mission_lon: form.mission_lon,
          mission_time: form.mission_time || null,
          departure_location: form.departure_location || null,
          departure_lat: form.departure_lat,
          departure_lon: form.departure_lon,
          meeting_time: form.meeting_time || null,
          deadline_date: form.deadline_date || null,
          dates: form.selectedDates,
        }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) {
        const msg = ERROR_LABELS[data.error] || 'Erreur lors de la création de la mission.'
        setError(msg)
        if (['dates_required', 'ambulance_slots_required', 'ambulance_slot_times_required', 'ambulance_slot_title_required', 'ambulance_slot_roles_required'].includes(data.error)) {
          setTab('dates')
        } else {
          setTab('informations')
        }
        return
      }
      setForm(EMPTY_FORM)
      setTab('informations')
      setError(null)
      setSuccess(true)
      onCreated?.(data.item)
    } catch (err) {
      console.error(err)
      setError('Erreur réseau lors de la création.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <div style={{ borderBottom: '1px solid #e5e7eb', marginBottom: 20, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {FORM_TABS.map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            style={tabButtonStyle(tab === t.id)}
          >
            {t.label}
            {t.id === 'dates' && form.selectedDates.length > 0 && (
              <span style={{ marginLeft: 6, fontSize: 11, background: '#dbeafe', color: '#1d4ed8', padding: '1px 6px', borderRadius: 999 }}>
                {form.selectedDates.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && (
        <div style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: '#fef2f2', color: '#b91c1c', fontSize: 13 }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: '#ecfdf5', color: '#047857', fontSize: 13 }}>
          Mission créée avec succès.
        </div>
      )}

      {tab === 'informations' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 6 }}>Activité *</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {DISPONIBILITE_ACTIVITIES.map(name => (
                <button
                  key={name}
                  type="button"
                  onClick={() => updateField('activity_label', name)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 999,
                    border: '1px solid',
                    borderColor: form.activity_label === name ? '#059669' : '#d1d5db',
                    background: form.activity_label === name ? '#ecfdf5' : '#fff',
                    color: form.activity_label === name ? '#047857' : '#374151',
                    fontWeight: form.activity_label === name ? 700 : 500,
                    cursor: 'pointer',
                    fontSize: 13,
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Titre de la mission *</label>
            <input
              type="text"
              value={form.title}
              onChange={e => updateField('title', e.target.value)}
              placeholder="Ex. Garde IMA week-end, Permanence ambulance…"
              style={inputStyle}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Lieu de mission *</label>
            <MissionLocationPicker
              value={form.mission_location}
              lat={form.mission_lat}
              lon={form.mission_lon}
              mapLabel="Lieu de mission"
              onChange={({ address, lat, lon }) => setForm(prev => ({
                ...prev,
                mission_location: address,
                mission_lat: lat,
                mission_lon: lon,
              }))}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Heure sur lieu</label>
              <input
                type="time"
                value={form.mission_time}
                onChange={e => updateField('mission_time', e.target.value)}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Heure de rendez-vous</label>
              <input
                type="time"
                value={form.meeting_time}
                onChange={e => updateField('meeting_time', e.target.value)}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Date limite de réponse</label>
              <input
                type="date"
                value={form.deadline_date}
                onChange={e => updateField('deadline_date', e.target.value)}
                style={inputStyle}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Point de départ</label>
            <DeparturePointSelect
              departureLocation={form.departure_location}
              departureLat={form.departure_lat}
              departureLon={form.departure_lon}
              onChange={({ departure_location, departure_lat, departure_lon }) => setForm(prev => ({
                ...prev,
                departure_location,
                departure_lat,
                departure_lon,
              }))}
            />
          </div>

          {isCoord(form.mission_lat, form.mission_lon) && (
            <MissionLocationsMap
              missionLat={form.mission_lat}
              missionLon={form.mission_lon}
              departureLat={form.departure_lat}
              departureLon={form.departure_lon}
            />
          )}

          <div>
            <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Description</label>
            <textarea
              value={form.description}
              onChange={e => updateField('description', e.target.value)}
              rows={4}
              placeholder="Informations complémentaires pour les intervenants…"
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </div>
        </div>
      )}

      {tab === 'dates' && (
        <div style={{ display: 'grid', gap: 16 }}>
          {!form.activity_label ? (
            <div className="small-muted" style={{ fontSize: 13 }}>
              Choisissez d&apos;abord une activité dans l&apos;onglet <strong>Informations</strong>.
            </div>
          ) : (
            <>
              <MultiDateCalendar
                value={form.selectedDates}
                onChange={selectedDates => updateField('selectedDates', selectedDates)}
                ambulanceMode={ambulanceMode}
              />
              {ambulanceMode && (
                <AmbulanceSlotsEditor
                  dates={form.selectedDates}
                  onChange={selectedDates => updateField('selectedDates', selectedDates)}
                />
              )}
            </>
          )}
        </div>
      )}

      {tab === 'complements' && (
        <div className="small-muted" style={{ fontSize: 13 }}>
          Section réservée à des champs complémentaires (à venir).
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, marginTop: 24, flexWrap: 'wrap' }}>
        <button type="button" onClick={resetForm} disabled={saving} style={{ fontSize: 14 }}>
          Réinitialiser
        </button>
        <button type="submit" className="primary" disabled={saving}>
          {saving ? 'Publication…' : 'Publier la mission'}
        </button>
      </div>
    </form>
  )
}
