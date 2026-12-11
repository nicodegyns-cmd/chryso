const fs = require('fs')
const path = require('path')

const DATA_FILE = path.join(process.cwd(), '.data', 'etablissement.json')

function defaultData() {
  return {
    departure_points: [],
    counters: { departure_point: 1 },
  }
}

function ensureFile() {
  const dir = path.dirname(DATA_FILE)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(defaultData(), null, 2), 'utf8')
  }
}

function load() {
  ensureFile()
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
  } catch {
    return defaultData()
  }
}

function save(data) {
  ensureFile()
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8')
}

function nextId(data) {
  return data.counters.departure_point++
}

function listDeparturePoints() {
  const data = load()
  return [...(data.departure_points || [])].sort((a, b) => {
    if (a.is_default !== b.is_default) return a.is_default ? -1 : 1
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order
    return String(a.name).localeCompare(String(b.name), 'fr')
  })
}

function clearOtherDefaults(data, exceptId = null) {
  for (const p of data.departure_points || []) {
    if (exceptId == null || p.id !== exceptId) p.is_default = false
  }
}

function createDeparturePoint(payload) {
  const data = load()
  const now = new Date().toISOString()
  const isDefault = Boolean(payload.is_default)
  if (isDefault) clearOtherDefaults(data)

  const hasAny = (data.departure_points || []).length > 0
  const row = {
    id: nextId(data),
    name: payload.name.trim(),
    address: payload.address.trim(),
    lat: payload.lat,
    lon: payload.lon,
    is_default: isDefault || !hasAny,
    sort_order: Number(payload.sort_order) || 0,
    created_at: now,
    updated_at: now,
  }
  if (row.is_default) clearOtherDefaults(data, row.id)

  data.departure_points.push(row)
  save(data)
  return row
}

function updateDeparturePoint(id, payload) {
  const data = load()
  const row = data.departure_points.find(p => p.id === Number(id))
  if (!row) return null

  if (payload.name != null) row.name = payload.name.trim()
  if (payload.address != null) row.address = payload.address.trim()
  if (payload.lat != null) row.lat = payload.lat
  if (payload.lon != null) row.lon = payload.lon
  if (payload.sort_order != null) row.sort_order = Number(payload.sort_order) || 0
  if (payload.is_default != null) {
    if (payload.is_default) {
      clearOtherDefaults(data, row.id)
      row.is_default = true
    } else {
      row.is_default = false
    }
  }
  row.updated_at = new Date().toISOString()
  save(data)
  return row
}

function deleteDeparturePoint(id) {
  const data = load()
  const idx = data.departure_points.findIndex(p => p.id === Number(id))
  if (idx < 0) return false
  const wasDefault = data.departure_points[idx].is_default
  data.departure_points.splice(idx, 1)
  if (wasDefault && data.departure_points.length) {
    data.departure_points[0].is_default = true
  }
  save(data)
  return true
}

module.exports = {
  listDeparturePoints,
  createDeparturePoint,
  updateDeparturePoint,
  deleteDeparturePoint,
}
