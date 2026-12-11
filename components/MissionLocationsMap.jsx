import React, { useEffect, useState } from 'react'
import MissionLocationMap from './MissionLocationMap'

function isCoord(lat, lon) {
  return Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))
}

function formatDistance(meters) {
  if (!Number.isFinite(meters)) return null
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`
  return `${Math.round(meters)} m`
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return null
  const mins = Math.round(seconds / 60)
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

function estimateZoom(depLat, depLon, misLat, misLon) {
  const latSpan = Math.abs(depLat - misLat)
  const lonSpan = Math.abs(depLon - misLon)
  const span = Math.max(latSpan, lonSpan)
  if (span > 2) return 7
  if (span > 1) return 8
  if (span > 0.5) return 9
  if (span > 0.2) return 10
  if (span > 0.08) return 11
  return 12
}

function RouteMap({ departureLat, departureLon, missionLat, missionLon, height }) {
  const depLat = Number(departureLat)
  const depLon = Number(departureLon)
  const misLat = Number(missionLat)
  const misLon = Number(missionLon)
  const [meta, setMeta] = useState(null)

  useEffect(() => {
    let cancelled = false
    const params = new URLSearchParams({
      fromLat: String(depLat),
      fromLon: String(depLon),
      toLat: String(misLat),
      toLon: String(misLon),
    })

    fetch(`/api/route/plan?${params}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!cancelled && data?.distance != null) {
          setMeta({ distance: data.distance, duration: data.duration })
        }
      })
      .catch(() => {})

    return () => { cancelled = true }
  }, [depLat, depLon, misLat, misLon])

  const centerLat = ((depLat + misLat) / 2).toFixed(6)
  const centerLon = ((depLon + misLon) / 2).toFixed(6)
  const zoom = estimateZoom(depLat, depLon, misLat, misLon)

  const embedUrl = [
    'https://map.project-osrm.org/',
    `?z=${zoom}`,
    `&center=${centerLat},${centerLon}`,
    `&loc=${depLat},${depLon}`,
    `&loc=${misLat},${misLon}`,
    '&hl=fr',
    '&srv=0',
  ].join('')

  const directionsUrl = `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${depLat}%2C${depLon}%3B${misLat}%2C${misLon}`

  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 6 }}>
        Trajet : point de départ → lieu de mission
        {meta && (
          <span>
            {' '}
            ({[formatDistance(meta.distance), formatDuration(meta.duration)].filter(Boolean).join(' · ')})
          </span>
        )}
      </div>
      <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid #d1d5db' }}>
        <iframe
          title="Itinéraire OpenStreetMap"
          src={embedUrl}
          style={{ width: '100%', height, border: 'none', display: 'block' }}
          loading="lazy"
        />
      </div>
      <div style={{ display: 'flex', gap: 12, marginTop: 6, flexWrap: 'wrap', fontSize: 12 }}>
        <span><span style={{ color: '#10b981' }}>●</span> Départ</span>
        <span><span style={{ color: '#ef4444' }}>●</span> Mission</span>
        <a href={directionsUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#059669' }}>
          Ouvrir l&apos;itinéraire dans OpenStreetMap ↗
        </a>
      </div>
    </div>
  )
}

export default function MissionLocationsMap({
  missionLat,
  missionLon,
  departureLat,
  departureLon,
  height = 220,
}) {
  const hasMission = isCoord(missionLat, missionLon)
  const hasDeparture = isCoord(departureLat, departureLon)

  if (hasMission && hasDeparture) {
    return (
      <RouteMap
        departureLat={departureLat}
        departureLon={departureLon}
        missionLat={missionLat}
        missionLon={missionLon}
        height={height}
      />
    )
  }

  if (hasMission) {
    return <MissionLocationMap lat={missionLat} lon={missionLon} height={height} label="Lieu de mission" />
  }

  if (hasDeparture) {
    return <MissionLocationMap lat={departureLat} lon={departureLon} height={height} label="Point de départ" />
  }

  return null
}
