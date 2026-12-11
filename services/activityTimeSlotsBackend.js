const {
  isValidDisponibiliteActivity,
  getTimeSlotsForActivity: getDefaultTimeSlots,
  DEFAULT_SLOT_ALLOWED_ROLES,
  normalizeDisponibiliteRole,
  filterTimeSlotsForRole,
} = require('../constants/disponibiliteActivities')
const localStore = require('./disponibilitesLocalStore')

function normalizeTime(value) {
  const s = String(value || '').trim()
  if (!s) return ''
  const m = s.match(/^(\d{1,2}):(\d{2})/)
  if (!m) return s
  return `${String(m[1]).padStart(2, '0')}:${m[2]}`
}

function parseAllowedRoles(raw) {
  if (Array.isArray(raw)) {
    return raw.map(r => normalizeDisponibiliteRole(r)).filter(Boolean)
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.map(r => normalizeDisponibiliteRole(r)).filter(Boolean)
      }
    } catch {
      // legacy comma-separated
      return raw.split(',').map(r => normalizeDisponibiliteRole(r)).filter(Boolean)
    }
  }
  return [...DEFAULT_SLOT_ALLOWED_ROLES]
}

function serializeAllowedRoles(roles) {
  const cleaned = parseAllowedRoles(roles)
  return JSON.stringify(cleaned.length ? cleaned : [...DEFAULT_SLOT_ALLOWED_ROLES])
}

function slugKey(label, index) {
  const base = String(label || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return base || `slot-${index + 1}`
}

function mapSlotRow(r) {
  return {
    key: r.slot_key || r.key,
    label: r.slot_label || r.label,
    start_time: r.start_time,
    end_time: r.end_time,
    allowed_roles: parseAllowedRoles(r.allowed_roles),
  }
}

function normalizeSlot(slot, index, usedKeys) {
  const label = String(slot.label || slot.slot_label || '').trim()
  let key = String(slot.key || slot.slot_key || '').trim()
  if (!key) key = slugKey(label, index)
  while (usedKeys.has(key)) {
    key = `${key}-${index + 1}`
  }
  usedKeys.add(key)

  const allowed_roles = parseAllowedRoles(slot.allowed_roles)
  return {
    key,
    label: label || key,
    start_time: normalizeTime(slot.start_time),
    end_time: normalizeTime(slot.end_time),
    sort_order: Number.isFinite(Number(slot.sort_order)) ? Number(slot.sort_order) : index,
    allowed_roles: allowed_roles.length ? allowed_roles : [...DEFAULT_SLOT_ALLOWED_ROLES],
  }
}

function filterSlotsForRole(slots, userRole) {
  return filterTimeSlotsForRole(slots, userRole)
}

function validateSlots(slots) {
  if (!Array.isArray(slots) || slots.length === 0) {
    return { error: 'slots_required', status: 400 }
  }

  const usedKeys = new Set()
  const cleaned = []
  for (let i = 0; i < slots.length; i++) {
    const slot = normalizeSlot(slots[i], i, usedKeys)
    if (!slot.label) return { error: 'slot_label_required', status: 400 }
    if (!slot.start_time || !slot.end_time) return { error: 'slot_times_required', status: 400 }
    if (!slot.allowed_roles.length) return { error: 'slot_roles_required', status: 400 }
    cleaned.push(slot)
  }
  return { slots: cleaned }
}

async function getTimeSlotsForActivity(backend, activityLabel, userRole = null) {
  if (!isValidDisponibiliteActivity(activityLabel)) return []

  let rows = []
  if (backend.mode === 'local') {
    rows = localStore.getActivityTimeSlots(activityLabel)
  } else {
    const q = await backend.pool.query(
      `SELECT slot_key, slot_label, start_time, end_time, sort_order, allowed_roles
       FROM activity_time_slots
       WHERE activity_label = $1
       ORDER BY sort_order, id`,
      [activityLabel]
    )
    rows = q.rows || []
  }

  let slots
  if (!rows.length) {
    slots = getDefaultTimeSlots(activityLabel)
  } else {
    slots = rows.map(mapSlotRow)
  }

  if (userRole) return filterSlotsForRole(slots, userRole)
  return slots
}

async function getActivitySlotsConfig(backend, activityLabel) {
  if (!isValidDisponibiliteActivity(activityLabel)) {
    return { status: 400, error: 'invalid_activity' }
  }

  const slots = await getTimeSlotsForActivity(backend, activityLabel)
  const isCustom = backend.mode === 'local'
    ? localStore.hasActivityTimeSlots(activityLabel)
    : await hasDbActivityTimeSlots(backend.pool, activityLabel)

  return {
    status: 200,
    activity_label: activityLabel,
    slots,
    is_custom: isCustom,
  }
}

async function hasDbActivityTimeSlots(pool, activityLabel) {
  const q = await pool.query(
    'SELECT 1 FROM activity_time_slots WHERE activity_label = $1 LIMIT 1',
    [activityLabel]
  )
  return Boolean(q.rows?.length)
}

async function saveActivitySlotsConfig(backend, activityLabel, slots) {
  if (!isValidDisponibiliteActivity(activityLabel)) {
    return { status: 400, error: 'invalid_activity' }
  }

  const validated = validateSlots(slots)
  if (validated.error) return { status: validated.status, error: validated.error }
  const cleaned = validated.slots

  if (backend.mode === 'local') {
    localStore.saveActivityTimeSlots(activityLabel, cleaned)
    return {
      status: 200,
      activity_label: activityLabel,
      slots: cleaned,
      is_custom: true,
    }
  }

  const client = await backend.pool.getConnection()
  try {
    await client.query('BEGIN')
    await client.query('DELETE FROM activity_time_slots WHERE activity_label = $1', [activityLabel])
    for (const slot of cleaned) {
      await client.query(
        `INSERT INTO activity_time_slots
         (activity_label, slot_key, slot_label, start_time, end_time, sort_order, allowed_roles, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)`,
        [
          activityLabel,
          slot.key,
          slot.label,
          slot.start_time,
          slot.end_time,
          slot.sort_order,
          serializeAllowedRoles(slot.allowed_roles),
        ]
      )
    }
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }

  return {
    status: 200,
    activity_label: activityLabel,
    slots: cleaned,
    is_custom: true,
  }
}

module.exports = {
  getTimeSlotsForActivity,
  getActivitySlotsConfig,
  saveActivitySlotsConfig,
  filterSlotsForRole,
  validateSlots,
  normalizeSlot,
  parseAllowedRoles,
}
