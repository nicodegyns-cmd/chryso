const { requireAuth } = require('../../../services/apiAuth')
const { logDispatcherActivity } = require('../../../services/dispatcherActivity')

const geocodeCache = new Map()
const GEOCODE_TTL_MS = 60 * 60 * 1000

function validItems(items) {
  return (items || []).filter((item) => Number.isFinite(Number(item?.lat)) && Number.isFinite(Number(item?.lon)))
}

async function searchPhoton(q) {
  const params = new URLSearchParams({ q, limit: '6', lang: 'fr' })
  const response = await fetch(`https://photon.komoot.io/api/?${params}`, {
    headers: { Accept: 'application/json', 'Accept-Language': 'fr' },
  })
  if (!response.ok) return []
  const data = await response.json()
  return validItems((Array.isArray(data?.features) ? data.features : []).map((feature) => {
    const props = feature?.properties || {}
    const [lon, lat] = feature?.geometry?.coordinates || []
    const displayName = [
      [props.housenumber, props.street || props.name].filter(Boolean).join(' '),
      props.postcode,
      props.city || props.district,
      props.country,
    ].filter(Boolean).join(', ')
    return {
      display_name: displayName || props.name || q,
      lat: Number(lat),
      lon: Number(lon),
      type: props.type,
      class: props.osm_key,
    }
  }))
}

async function searchNominatim(q) {
  const params = new URLSearchParams({
    q,
    format: 'json',
    limit: '6',
    addressdetails: '1',
    countrycodes: 'be,fr,lu,nl',
  })
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: {
      'User-Agent': process.env.NOMINATIM_USER_AGENT || 'Fenix-Chryso/1.0 (availability geocoding)',
      'Accept-Language': 'fr',
    },
  })
  if (!response.ok) return []
  const data = await response.json()
  return validItems((Array.isArray(data) ? data : []).map((item) => ({
    display_name: item.display_name,
    lat: Number(item.lat),
    lon: Number(item.lon),
    type: item.type,
    class: item.class,
  })))
}

function queryVariants(q) {
  const variants = [q]
  if (!/\b(belgique|belgium|france|nederland|luxembourg)\b/i.test(q)) {
    variants.push(`${q}, Belgique`)
  }
  const simplified = q.replace(/\bde la\b/gi, '').replace(/\s+/g, ' ').trim()
  if (simplified && simplified !== q) variants.push(simplified)
  return [...new Set(variants)]
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end('Method Not Allowed')
  }

  const user = requireAuth(req, res)
  if (!user) return

  const q = String(req.query.q || '').trim()
  if (q.length < 3) {
    return res.status(200).json({ items: [] })
  }

  const cacheKey = q.toLowerCase()
  const cached = geocodeCache.get(cacheKey)
  if (cached && cached.expires > Date.now()) {
    try {
      await logDispatcherActivity({
        req,
        user,
        action: 'geocode',
        details: { query_len: q.length, cached: true },
      })
    } catch (_) { /* ignore */ }
    return res.status(200).json({ items: cached.items })
  }

  try {
    let items = []
    for (const variant of queryVariants(q)) {
      items = await searchPhoton(variant)
      if (items.length) break
      items = await searchNominatim(variant)
      if (items.length) break
    }

    geocodeCache.set(cacheKey, { items, expires: Date.now() + GEOCODE_TTL_MS })
    try {
      await logDispatcherActivity({
        req,
        user,
        action: 'geocode',
        details: { query_len: q.length, cached: false },
      })
    } catch (_) { /* ignore */ }
    return res.status(200).json({ items })
  } catch (err) {
    console.error('[api/geocode/search]', err)
    return res.status(500).json({ error: 'geocode_error', message: err.message })
  }
}
