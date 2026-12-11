const { ensureDeparturePointsTable } = require('./etablissement')
const localStore = require('./etablissementLocalStore')

function isTruthy(value) {
  return value === '1' || value === 'true' || value === 'yes'
}

async function resolveBackend(pool) {
  if (isTruthy(process.env.DISPONIBILITES_LOCAL)) {
    return { mode: 'local' }
  }
  try {
    await ensureDeparturePointsTable(pool)
    return { mode: 'db', pool }
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('[etablissement] Base indisponible — stockage local fichier (.data/etablissement.json)')
      return { mode: 'local' }
    }
    throw err
  }
}

function validateDeparturePayload(body) {
  const { name, address, lat, lon } = body || {}
  const latitude = lat != null ? Number(lat) : null
  const longitude = lon != null ? Number(lon) : null
  if (!name?.trim()) return { error: 'name_required' }
  if (!address?.trim()) return { error: 'address_required' }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { error: 'coords_required' }
  }
  return {
    payload: {
      name: name.trim(),
      address: address.trim(),
      lat: latitude,
      lon: longitude,
      is_default: Boolean(body.is_default),
      sort_order: Number(body.sort_order) || 0,
    },
  }
}

async function listDeparturePoints(backend) {
  if (backend.mode === 'local') return localStore.listDeparturePoints()

  const q = await backend.pool.query(`
    SELECT id, name, address, lat, lon, is_default, sort_order, created_at, updated_at
    FROM establishment_departure_points
    ORDER BY is_default DESC, sort_order ASC, name ASC
  `)
  return q.rows || []
}

async function createDeparturePoint(backend, body) {
  const validated = validateDeparturePayload(body)
  if (validated.error) return { status: 400, error: validated.error }

  const { payload } = validated

  if (backend.mode === 'local') {
    const item = localStore.createDeparturePoint(payload)
    return { status: 201, item }
  }

  const client = await backend.pool.getConnection()
  try {
    await client.query('BEGIN')
    if (payload.is_default) {
      await client.query('UPDATE establishment_departure_points SET is_default = false')
    } else {
      const countQ = await client.query('SELECT COUNT(*)::int AS c FROM establishment_departure_points')
      if (!countQ.rows[0]?.c) payload.is_default = true
    }

    const q = await client.query(
      `INSERT INTO establishment_departure_points (name, address, lat, lon, is_default, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [payload.name, payload.address, payload.lat, payload.lon, payload.is_default, payload.sort_order]
    )
    await client.query('COMMIT')
    return { status: 201, item: q.rows[0] }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

async function updateDeparturePoint(backend, id, body) {
  const numericId = Number(id)
  if (!Number.isFinite(numericId)) return { status: 400, error: 'invalid_id' }

  if (backend.mode === 'local') {
    const updates = {}
    if (body.name != null) updates.name = body.name
    if (body.address != null) updates.address = body.address
    if (body.lat != null) updates.lat = Number(body.lat)
    if (body.lon != null) updates.lon = Number(body.lon)
    if (body.is_default != null) updates.is_default = Boolean(body.is_default)
    if (body.sort_order != null) updates.sort_order = Number(body.sort_order) || 0

    if (body.name != null && !body.name.trim()) return { status: 400, error: 'name_required' }
    if (body.address != null && !body.address.trim()) return { status: 400, error: 'address_required' }
    if ((body.lat != null || body.lon != null)) {
      const lat = body.lat != null ? Number(body.lat) : null
      const lon = body.lon != null ? Number(body.lon) : null
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { status: 400, error: 'coords_required' }
    }

    const item = localStore.updateDeparturePoint(numericId, updates)
    if (!item) return { status: 404, error: 'not_found' }
    return { status: 200, item }
  }

  const existingQ = await backend.pool.query(
    'SELECT * FROM establishment_departure_points WHERE id = $1',
    [numericId]
  )
  const existing = existingQ.rows?.[0]
  if (!existing) return { status: 404, error: 'not_found' }

  const name = body.name != null ? body.name.trim() : existing.name
  const address = body.address != null ? body.address.trim() : existing.address
  const lat = body.lat != null ? Number(body.lat) : Number(existing.lat)
  const lon = body.lon != null ? Number(body.lon) : Number(existing.lon)
  const sortOrder = body.sort_order != null ? Number(body.sort_order) || 0 : existing.sort_order
  const isDefault = body.is_default != null ? Boolean(body.is_default) : existing.is_default

  if (!name) return { status: 400, error: 'name_required' }
  if (!address) return { status: 400, error: 'address_required' }
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { status: 400, error: 'coords_required' }

  const client = await backend.pool.getConnection()
  try {
    await client.query('BEGIN')
    if (isDefault) {
      await client.query('UPDATE establishment_departure_points SET is_default = false')
    }
    const q = await client.query(
      `UPDATE establishment_departure_points
       SET name = $1, address = $2, lat = $3, lon = $4, is_default = $5, sort_order = $6, updated_at = CURRENT_TIMESTAMP
       WHERE id = $7
       RETURNING *`,
      [name, address, lat, lon, isDefault, sortOrder, numericId]
    )
    await client.query('COMMIT')
    return { status: 200, item: q.rows[0] }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

async function deleteDeparturePoint(backend, id) {
  const numericId = Number(id)
  if (!Number.isFinite(numericId)) return { status: 400, error: 'invalid_id' }

  if (backend.mode === 'local') {
    const ok = localStore.deleteDeparturePoint(numericId)
    if (!ok) return { status: 404, error: 'not_found' }
    return { status: 200, ok: true }
  }

  const existingQ = await backend.pool.query(
    'SELECT id, is_default FROM establishment_departure_points WHERE id = $1',
    [numericId]
  )
  const existing = existingQ.rows?.[0]
  if (!existing) return { status: 404, error: 'not_found' }

  const client = await backend.pool.getConnection()
  try {
    await client.query('BEGIN')
    await client.query('DELETE FROM establishment_departure_points WHERE id = $1', [numericId])
    if (existing.is_default) {
      await client.query(`
        UPDATE establishment_departure_points SET is_default = true
        WHERE id = (SELECT id FROM establishment_departure_points ORDER BY sort_order ASC, id ASC LIMIT 1)
      `)
    }
    await client.query('COMMIT')
    return { status: 200, ok: true }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

module.exports = {
  resolveBackend,
  listDeparturePoints,
  createDeparturePoint,
  updateDeparturePoint,
  deleteDeparturePoint,
}
