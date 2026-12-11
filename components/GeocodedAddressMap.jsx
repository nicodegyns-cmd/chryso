import React, { useEffect, useRef, useState } from 'react'

const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'

let leafletPromise = null

function loadLeaflet() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'))
  if (window.L) return Promise.resolve(window.L)
  if (leafletPromise) return leafletPromise

  leafletPromise = new Promise((resolve, reject) => {
    if (!document.getElementById('leaflet-css')) {
      const link = document.createElement('link')
      link.id = 'leaflet-css'
      link.rel = 'stylesheet'
      link.href = LEAFLET_CSS
      document.head.appendChild(link)
    }

    const existing = document.querySelector(`script[src="${LEAFLET_JS}"]`)
    if (existing) {
      existing.addEventListener('load', () => resolve(window.L))
      existing.addEventListener('error', reject)
      return
    }

    const script = document.createElement('script')
    script.src = LEAFLET_JS
    script.async = true
    script.onload = () => resolve(window.L)
    script.onerror = reject
    document.head.appendChild(script)
  })

  return leafletPromise
}

function googleOpenUrl(address) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

function googleDirectionsUrl(origin, destination) {
  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: 'driving',
  })
  return `https://www.google.com/maps/dir/?${params}`
}

function formatDistance(meters) {
  if (!Number.isFinite(meters)) return null
  if (meters >= 1000) return `${(meters / 1000).toFixed(1).replace('.', ',')} km`
  return `${Math.round(meters)} m`
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return null
  const mins = Math.max(1, Math.round(seconds / 60))
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

const geocodePromises = new Map()
const routePromises = new Map()

function geocodeAddress(query) {
  const key = String(query || '').trim().toLowerCase()
  if (key.length < 3) return Promise.resolve(null)
  if (geocodePromises.has(key)) return geocodePromises.get(key)
  const promise = fetch(`/api/geocode/search?q=${encodeURIComponent(query.trim())}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      const item = data?.items?.[0]
      const lat = Number(item?.lat)
      const lon = Number(item?.lon)
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        geocodePromises.delete(key)
        return null
      }
      return { lat, lon }
    })
    .catch(() => {
      geocodePromises.delete(key)
      return null
    })
  geocodePromises.set(key, promise)
  return promise
}

function drivingRoute(from, to) {
  const key = [
    from.lat.toFixed(5),
    from.lon.toFixed(5),
    to.lat.toFixed(5),
    to.lon.toFixed(5),
  ].join(',')
  if (routePromises.has(key)) return routePromises.get(key)
  const params = new URLSearchParams({
    fromLat: String(from.lat),
    fromLon: String(from.lon),
    toLat: String(to.lat),
    toLon: String(to.lon),
  })
  const promise = fetch(`/api/route/plan?${params}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      const duration = Number(data?.duration)
      const distance = Number(data?.distance)
      if (!Number.isFinite(duration)) {
        routePromises.delete(key)
        return null
      }
      return {
        duration,
        distance,
        traffic: data.traffic === true,
        delay: Number(data.delay) || 0,
      }
    })
    .catch(() => {
      routePromises.delete(key)
      return null
    })
  routePromises.set(key, promise)
  return promise
}

function InteractiveMap({ lat, lon, height }) {
  const containerRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    let map = null

    loadLeaflet().then((L) => {
      if (cancelled || !containerRef.current) return

      map = L.map(containerRef.current, {
        zoomControl: true,
        scrollWheelZoom: true,
        attributionControl: false,
      }).setView([lat, lon], 16)

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map)

      const pin = L.divIcon({
        className: '',
        iconSize: [28, 36],
        iconAnchor: [14, 34],
        html: `<svg width="28" height="36" viewBox="0 0 28 36" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M14 1.5c-6.2 0-11.2 5-11.2 11.2 0 8.4 11.2 21.3 11.2 21.3s11.2-12.9 11.2-21.3C25.2 6.5 20.2 1.5 14 1.5z" fill="#16a34a" stroke="#fff" stroke-width="1.6"/>
          <circle cx="14" cy="12.6" r="4.2" fill="#fff"/>
        </svg>`,
      })
      L.marker([lat, lon], { icon: pin }).addTo(map)
      setTimeout(() => {
        if (!cancelled) map.invalidateSize()
      }, 80)
    }).catch(() => {})

    return () => {
      cancelled = true
      if (map) map.remove()
    }
  }, [lat, lon])

  return (
    <div
      ref={containerRef}
      style={{ width: '100%', height, zIndex: 1 }}
    />
  )
}

export default function GeocodedAddressMap({ address, height = 220, destination = '' }) {
  const query = String(address || '').trim()
  const destinationQuery = String(destination || '').trim()
  const [coords, setCoords] = useState(null)
  const [status, setStatus] = useState(query.length >= 3 ? 'loading' : 'miss')
  const [eta, setEta] = useState(null)
  const [etaStatus, setEtaStatus] = useState(destinationQuery ? 'loading' : 'idle')

  useEffect(() => {
    let cancelled = false
    if (query.length < 3) {
      setStatus('miss')
      setCoords(null)
      return
    }
    setStatus('loading')
    setCoords(null)
    geocodeAddress(query).then((point) => {
      if (cancelled) return
      if (point) {
        setCoords(point)
        setStatus('ok')
      } else {
        setStatus('miss')
      }
    })
    return () => {
      cancelled = true
    }
  }, [query])

  useEffect(() => {
    let cancelled = false
    if (!destinationQuery) {
      setEtaStatus('idle')
      return undefined
    }
    if (status === 'miss' || !coords) {
      setEta(null)
      setEtaStatus(status === 'miss' ? 'miss' : 'loading')
      return undefined
    }
    setEta(null)
    setEtaStatus('loading')
    geocodeAddress(destinationQuery).then((dest) => {
      if (cancelled) return null
      if (!dest) return null
      return drivingRoute(coords, dest)
    }).then((route) => {
      if (cancelled) return
      if (route) {
        setEta(route)
        setEtaStatus('ok')
      } else {
        setEtaStatus('miss')
      }
    }).catch(() => {
      if (!cancelled) setEtaStatus('miss')
    })
    return () => {
      cancelled = true
    }
  }, [coords, destinationQuery, status])

  if (query.length < 3) return null

  const durationLabel = eta ? formatDuration(eta.duration) : null
  const distanceLabel = eta ? formatDistance(eta.distance) : null
  const delayLabel = eta?.traffic && eta.delay >= 60 ? formatDuration(eta.delay) : null

  return (
    <div style={{ marginTop: 8 }}>
      {destinationQuery ? (
        <div style={{
          marginBottom: 8,
          padding: '8px 10px',
          borderRadius: 8,
          background: '#eff6ff',
          border: '1px solid #d1d5db',
        }}>
          {etaStatus === 'ok' && durationLabel ? (
            <>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#1e293b' }}>
                ≈ {durationLabel} en voiture{eta.traffic ? ', avec le trafic' : ''}{distanceLabel ? ` · ${distanceLabel}` : ''}
              </div>
              {delayLabel ? (
                <div style={{ fontSize: 12, color: '#d97706', marginTop: 2, fontWeight: 700 }}>
                  dont {delayLabel} de bouchons
                </div>
              ) : null}
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2, fontWeight: 600 }}>
                jusqu&apos;au {destinationQuery}
              </div>
            </>
          ) : etaStatus === 'miss' ? (
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
              Temps de trajet indisponible jusqu&apos;au {destinationQuery}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
              Calcul du temps de trajet…
            </div>
          )}
        </div>
      ) : null}
      <div style={{
        position: 'relative',
        borderRadius: 10,
        overflow: 'hidden',
        border: '1px solid #d1d5db',
        background: '#f8fafc',
      }}>
        {status === 'loading' && (
          <div style={{
            height,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#94a3b8',
            fontSize: 12,
            fontWeight: 600,
          }}>
            Chargement de la carte…
          </div>
        )}
        {status === 'ok' && coords ? (
          <InteractiveMap lat={coords.lat} lon={coords.lon} height={height} />
        ) : null}
        {status === 'miss' ? (
          <iframe
            title={`Carte ${query}`}
            src={`https://maps.google.com/maps?q=${encodeURIComponent(query)}&hl=fr&z=16&output=embed`}
            style={{ width: '100%', height, border: 'none', display: 'block' }}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />
        ) : null}
      </div>
      <a
        href={googleOpenUrl(query)}
        target="_blank"
        rel="noopener noreferrer"
        style={{ display: 'inline-block', marginTop: 6, fontSize: 12, color: '#2563eb', fontWeight: 600 }}
      >
        Ouvrir dans Google Maps ↗
      </a>
      {destinationQuery ? (
        <a
          href={googleDirectionsUrl(query, destinationQuery)}
          target="_blank"
          rel="noopener noreferrer"
          style={{ display: 'inline-block', marginTop: 6, marginLeft: 12, fontSize: 12, color: '#2563eb', fontWeight: 600 }}
        >
          Itinéraire en voiture ↗
        </a>
      ) : null}
    </div>
  )
}
