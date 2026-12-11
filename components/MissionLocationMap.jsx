import React from 'react'

export default function MissionLocationMap({ lat, lon, height = 200, label }) {
  const latitude = Number(lat)
  const longitude = Number(lon)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null

  const delta = 0.012
  const bbox = [
    longitude - delta,
    latitude - delta * 0.7,
    longitude + delta,
    latitude + delta * 0.7,
  ].join('%2C')

  const embedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${latitude}%2C${longitude}`
  const openUrl = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`

  return (
    <div style={{ marginTop: 8 }}>
      {label && (
        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 6 }}>{label}</div>
      )}
      <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid #d1d5db' }}>
        <iframe
          title="Carte OpenStreetMap"
          src={embedUrl}
          style={{ width: '100%', height, border: 'none', display: 'block' }}
          loading="lazy"
        />
      </div>
      <a
        href={openUrl}
        target="_blank"
        rel="noopener noreferrer"
        style={{ display: 'inline-block', marginTop: 6, fontSize: 12, color: '#059669' }}
      >
        Ouvrir dans OpenStreetMap ↗
      </a>
    </div>
  )
}
