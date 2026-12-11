const routeCache = new Map()
const CACHE_MS = 3 * 60 * 1000

function roundCoord(value) {
  return Number(value).toFixed(4)
}

function cacheKey(fromLat, fromLon, toLat, toLon) {
  return [fromLat, fromLon, toLat, toLon].map(roundCoord).join(',')
}

function readCache(key) {
  const hit = routeCache.get(key)
  if (!hit) return null
  if (hit.expires <= Date.now()) {
    routeCache.delete(key)
    return null
  }
  return hit.value
}

function writeCache(key, value) {
  routeCache.set(key, { value, expires: Date.now() + CACHE_MS })
  return value
}

async function routeWithTraffic(fromLat, fromLon, toLat, toLon) {
  const tomtomKey = String(process.env.TOMTOM_API_KEY || '').trim()
  if (tomtomKey) {
    const locations = `${fromLat},${fromLon}:${toLat},${toLon}`
    const params = new URLSearchParams({
      key: tomtomKey,
      apiVersion: '2',
      traffic: 'live',
      travelMode: 'car',
      routeType: 'efficient',
    })
    const response = await fetch(
      `https://api.tomtom.com/maps/orbis/routing/calculateRoute/${locations}/json?${params}`,
      { headers: { 'TomTom-Api-Version': '2' } }
    )
    if (response.ok) {
      const data = await response.json()
      const summary = data?.routes?.[0]?.summary
      const duration = Number(summary?.travelTimeInSeconds)
      const distance = Number(summary?.lengthInMeters)
      if (Number.isFinite(duration)) {
        return {
          duration,
          distance,
          traffic: true,
          delay: Number(summary?.trafficDelayInSeconds) || 0,
        }
      }
    } else {
      console.warn('[api/route/plan] TomTom', response.status)
    }
  }

  const googleKey = String(process.env.GOOGLE_MAPS_API_KEY || '').trim()
  if (googleKey) {
    const params = new URLSearchParams({
      origins: `${fromLat},${fromLon}`,
      destinations: `${toLat},${toLon}`,
      mode: 'driving',
      departure_time: 'now',
      traffic_model: 'best_guess',
      key: googleKey,
    })
    const response = await fetch(`https://maps.googleapis.com/maps/api/distancematrix/json?${params}`)
    if (response.ok) {
      const data = await response.json()
      const element = data?.rows?.[0]?.elements?.[0]
      const duration = Number(element?.duration_in_traffic?.value)
      const distance = Number(element?.distance?.value)
      const freeFlow = Number(element?.duration?.value)
      if (data?.status === 'OK' && element?.status === 'OK' && Number.isFinite(duration)) {
        return {
          duration,
          distance,
          traffic: true,
          delay: Number.isFinite(freeFlow) ? Math.max(0, duration - freeFlow) : 0,
        }
      }
      console.warn('[api/route/plan] Google', data?.status || element?.status || response.status)
    } else {
      console.warn('[api/route/plan] Google', response.status)
    }
  }

  return null
}

async function routeWithoutTraffic(fromLat, fromLon, toLat, toLon) {
  const coords = `${fromLon},${fromLat};${toLon},${toLat}`
  const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=false`
  const response = await fetch(url, {
    headers: { 'User-Agent': process.env.NOMINATIM_USER_AGENT || 'Fenix-Chryso/1.0 (route planning)' },
  })
  if (!response.ok) return null
  const data = await response.json()
  const route = data?.routes?.[0]
  const duration = Number(route?.duration)
  if (!Number.isFinite(duration)) return null
  return {
    duration,
    distance: route.distance,
    traffic: false,
    delay: 0,
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end('Method Not Allowed')
  }

  const fromLat = Number(req.query.fromLat)
  const fromLon = Number(req.query.fromLon)
  const toLat = Number(req.query.toLat)
  const toLon = Number(req.query.toLon)

  if (![fromLat, fromLon, toLat, toLon].every(Number.isFinite)) {
    return res.status(400).json({ error: 'coords_required' })
  }

  const key = cacheKey(fromLat, fromLon, toLat, toLon)
  const cached = readCache(key)
  if (cached) return res.status(200).json(cached)

  try {
    const withTraffic = await routeWithTraffic(fromLat, fromLon, toLat, toLon)
    const route = withTraffic || await routeWithoutTraffic(fromLat, fromLon, toLat, toLon)
    if (!route) return res.status(404).json({ error: 'route_not_found' })

    return res.status(200).json(writeCache(key, {
      coordinates: [],
      distance: route.distance,
      duration: route.duration,
      traffic: route.traffic === true,
      delay: route.delay || 0,
    }))
  } catch (err) {
    console.error('[api/route/plan]', err)
    return res.status(500).json({ error: 'route_error', message: err.message })
  }
}
