import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import MissionLocationPicker from './MissionLocationPicker'

const CUSTOM_VALUE = '__custom__'

export default function DeparturePointSelect({
  departureLocation,
  departureLat,
  departureLon,
  onChange,
}) {
  const [points, setPoints] = useState([])
  const [loading, setLoading] = useState(true)
  const [selection, setSelection] = useState('')
  const initializedRef = useRef(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetch('/api/admin/etablissement/departure-points')
      .then(r => r.ok ? r.json() : { items: [] })
      .then(data => {
        if (cancelled) return
        const items = data.items || []
        setPoints(items)

        if (!initializedRef.current) {
          initializedRef.current = true
          if (departureLocation && departureLat != null && departureLon != null) {
            const match = items.find(p =>
              Number(p.lat) === Number(departureLat) && Number(p.lon) === Number(departureLon)
            )
            setSelection(match ? String(match.id) : CUSTOM_VALUE)
          } else if (items.length) {
            const def = items.find(p => p.is_default) || items[0]
            setSelection(String(def.id))
            onChange({
              departure_location: def.address,
              departure_lat: def.lat,
              departure_lon: def.lon,
            })
          } else {
            setSelection('')
          }
        }
      })
      .catch(() => setPoints([]))
      .finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  }, [])

  function applyPoint(point) {
    onChange({
      departure_location: point.address,
      departure_lat: point.lat,
      departure_lon: point.lon,
    })
  }

  function handleSelectChange(e) {
    const value = e.target.value
    setSelection(value)
    if (!value) {
      onChange({ departure_location: '', departure_lat: null, departure_lon: null })
      return
    }
    if (value === CUSTOM_VALUE) {
      onChange({ departure_location: '', departure_lat: null, departure_lon: null })
      return
    }
    const point = points.find(p => String(p.id) === value)
    if (point) applyPoint(point)
  }

  const showCustomPicker = selection === CUSTOM_VALUE || (!points.length && !loading)

  return (
    <div>
      {loading ? (
        <div className="small-muted" style={{ fontSize: 12, marginBottom: 8 }}>Chargement des points de départ…</div>
      ) : points.length > 0 ? (
        <>
          <select
            value={selection}
            onChange={handleSelectChange}
            style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #d1d5db', background:'var(--card)', marginBottom: 8 }}
          >
            <option value="">— Choisir un point de départ —</option>
            {points.map(point => (
              <option key={point.id} value={String(point.id)}>
                {point.name}{point.is_default ? ' (par défaut)' : ''}
              </option>
            ))}
            <option value={CUSTOM_VALUE}>Autre adresse…</option>
          </select>
          {selection && selection !== CUSTOM_VALUE && (
            <div className="small-muted" style={{ fontSize: 12, marginBottom: 8 }}>
              {departureLocation}
            </div>
          )}
        </>
      ) : (
        <div className="small-muted" style={{ fontSize: 12, marginBottom: 8 }}>
          Aucun point enregistré.{' '}
          <Link href="/admin/etablissement" style={{ color: '#059669' }}>
            Ajouter dans Mon établissement
          </Link>
        </div>
      )}

      {showCustomPicker && (
        <MissionLocationPicker
          value={departureLocation}
          lat={departureLat}
          lon={departureLon}
          showMap={false}
          placeholder="Point de départ…"
          hint="3 caractères min., sélectionnez dans la liste."
          onChange={({ address, lat, lon }) => onChange({
            departure_location: address,
            departure_lat: lat,
            departure_lon: lon,
          })}
        />
      )}

      {points.length > 0 && (
        <Link href="/admin/etablissement" style={{ display: 'inline-block', marginTop: 6, fontSize: 12, color: '#059669' }}>
          Gérer les points de départ →
        </Link>
      )}
    </div>
  )
}
