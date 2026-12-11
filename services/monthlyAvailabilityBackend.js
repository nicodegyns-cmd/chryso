const {
  ensureTables,
  ensureMonthlyAvailabilityTable,
  ensureMonthlyAvailabilitySlotsTable,
  ensureActivityTimeSlotsTable,
  getUserByEmail,
} = require('./disponibilites')
const localStore = require('./disponibilitesLocalStore')
const { isValidDisponibiliteActivity } = require('../constants/disponibiliteActivities')
const activitySlots = require('./activityTimeSlotsBackend')

function isTruthy(value) {
  return value === '1' || value === 'true' || value === 'yes'
}

async function resolveBackend(pool) {
  if (isTruthy(process.env.DISPONIBILITES_LOCAL)) {
    return { mode: 'local' }
  }
  try {
    await ensureTables(pool)
    await ensureMonthlyAvailabilityTable(pool)
    await ensureMonthlyAvailabilitySlotsTable(pool)
    await ensureActivityTimeSlotsTable(pool)
    return { mode: 'db', pool }
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('[monthlyAvailability] Base indisponible — stockage local')
      return { mode: 'local' }
    }
    throw err
  }
}

function currentYearMonth() {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}

function parseYearMonth(year, month) {
  const y = Number(year)
  const m = Number(month)
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return null
  return { year: y, month: m }
}

function monthBounds(year, month) {
  const y = Number(year)
  const m = Number(month)
  const start = `${y}-${String(m).padStart(2, '0')}-01`
  const lastDay = new Date(y, m, 0).getDate()
  const end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  return { start, end, lastDay }
}

function validateDaysForMonth(days, year, month) {
  const { start, end } = monthBounds(year, month)
  const cleaned = []
  for (const d of days || []) {
    const date = String(d?.date || '').slice(0, 10)
    const status = d?.status
    if (!date || date < start || date > end) continue
    if (!['available', 'unavailable'].includes(status)) continue
    cleaned.push({ date, status })
  }
  return cleaned
}

async function validateEntriesForMonth(backend, entries, year, month, activityLabel, userRole = null) {
  const { start, end } = monthBounds(year, month)
  const offered = await activitySlots.getTimeSlotsForActivity(backend, activityLabel, userRole)
  const offeredKeys = new Set(offered.map(s => s.key))
  const cleaned = []

  for (const entry of entries || []) {
    const date = String(entry?.date || '').slice(0, 10)
    if (!date || date < start || date > end) continue

    if (entry.unavailable) {
      cleaned.push({ date, unavailable: true, slots: [] })
      continue
    }

    const slots = []
    for (const key of entry.slot_keys || []) {
      const def = offered.find(s => s.key === key)
      if (!def || !offeredKeys.has(key)) continue
      slots.push({
        slot_key: def.key,
        slot_label: def.label,
        start_time: def.start_time,
        end_time: def.end_time,
      })
    }
    if (slots.length) cleaned.push({ date, unavailable: false, slots })
  }
  return cleaned
}

async function userGetMonthly(backend, email, activityLabel, year, month, userRoleHint = null) {
  if (!activityLabel || !isValidDisponibiliteActivity(activityLabel)) {
    return { status: 400, error: 'activity_required' }
  }
  const ym = parseYearMonth(year, month)
  if (!ym) return { status: 400, error: 'invalid_month' }

  let userRole = userRoleHint

  if (backend.mode === 'local') {
    const offered_slots = await activitySlots.getTimeSlotsForActivity(backend, activityLabel, userRole)
    const data = localStore.getUserMonthlyData(email, activityLabel, ym.year, ym.month)
    return {
      status: 200,
      activity_label: activityLabel,
      year: ym.year,
      month: ym.month,
      offered_slots,
      entries: data.entries,
      days: data.days,
    }
  }

  const user = await getUserByEmail(backend.pool, email)
  if (!user) return { status: 404, error: 'user_not_found' }

  userRole = user.role || userRoleHint
  const offered_slots = await activitySlots.getTimeSlotsForActivity(backend, activityLabel, userRole)

  const { start, end } = monthBounds(ym.year, ym.month)

  const unavailableQ = await backend.pool.query(
    `SELECT availability_date AS date FROM user_monthly_availabilities
     WHERE user_id = $1 AND activity_label = $2 AND status = 'unavailable'
       AND availability_date >= $3 AND availability_date <= $4`,
    [user.id, activityLabel, start, end]
  )

  const slotsQ = await backend.pool.query(
    `SELECT availability_date AS date, slot_key, slot_label, start_time, end_time
     FROM user_monthly_availability_slots
     WHERE user_id = $1 AND activity_label = $2
       AND availability_date >= $3 AND availability_date <= $4
     ORDER BY availability_date, start_time`,
    [user.id, activityLabel, start, end]
  )

  const byDate = {}
  for (const r of unavailableQ.rows || []) {
    const date = normalizeDateValue(r.date)
    byDate[date] = { date, unavailable: true, slots: [] }
  }
  for (const r of slotsQ.rows || []) {
    const date = normalizeDateValue(r.date)
    if (!byDate[date]) byDate[date] = { date, unavailable: false, slots: [] }
    byDate[date].slots.push({
      slot_key: r.slot_key,
      slot_label: r.slot_label,
      start_time: r.start_time,
      end_time: r.end_time,
    })
  }

  const entries = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date))
  const days = entries.map(e => ({
    date: e.date,
    status: e.unavailable ? 'unavailable' : 'available',
  }))

  return {
    status: 200,
    activity_label: activityLabel,
    year: ym.year,
    month: ym.month,
    offered_slots,
    entries,
    days,
  }
}

async function userSaveMonthly(backend, email, body) {
  const { activity_label, year, month, entries, days } = body || {}
  if (!activity_label || !isValidDisponibiliteActivity(activity_label)) {
    return { status: 400, error: 'activity_required' }
  }
  const ym = parseYearMonth(year, month)
  if (!ym) return { status: 400, error: 'invalid_month' }

  const userRole = body.user_role || null

  let normalizedEntries = entries
  if (!normalizedEntries && days) {
    normalizedEntries = days.map(d => {
      if (d.status === 'unavailable') return { date: d.date, unavailable: true, slot_keys: [] }
      if (d.status === 'available') return { date: d.date, unavailable: false, slot_keys: ['jour'] }
      return null
    }).filter(Boolean)
  }

  if (backend.mode === 'local') {
    const cleaned = await validateEntriesForMonth(backend, normalizedEntries, ym.year, ym.month, activity_label, userRole)
    const saved = localStore.saveUserMonthlyEntries(email, activity_label, ym.year, ym.month, cleaned, userRole)
    return {
      status: 200,
      activity_label,
      year: ym.year,
      month: ym.month,
      offered_slots: await activitySlots.getTimeSlotsForActivity(backend, activity_label, userRole),
      entries: saved.entries,
      days: saved.days,
    }
  }

  const user = await getUserByEmail(backend.pool, email)
  if (!user) return { status: 404, error: 'user_not_found' }

  const effectiveRole = user.role || userRole
  const cleaned = await validateEntriesForMonth(backend, normalizedEntries, ym.year, ym.month, activity_label, effectiveRole)

  const { start, end } = monthBounds(ym.year, ym.month)
  const client = await backend.pool.getConnection()
  try {
    await client.query('BEGIN')
    await client.query(
      `DELETE FROM user_monthly_availabilities
       WHERE user_id = $1 AND activity_label = $2
         AND availability_date >= $3 AND availability_date <= $4`,
      [user.id, activity_label, start, end]
    )
    await client.query(
      `DELETE FROM user_monthly_availability_slots
       WHERE user_id = $1 AND activity_label = $2
         AND availability_date >= $3 AND availability_date <= $4`,
      [user.id, activity_label, start, end]
    )

    for (const entry of cleaned) {
      if (entry.unavailable) {
        await client.query(
          `INSERT INTO user_monthly_availabilities (user_id, activity_label, availability_date, status, admin_status)
           VALUES ($1, $2, $3, 'unavailable', NULL)`,
          [user.id, activity_label, entry.date]
        )
        continue
      }
      for (const slot of entry.slots) {
        await client.query(
          `INSERT INTO user_monthly_availability_slots
           (user_id, activity_label, availability_date, slot_key, slot_label, start_time, end_time, admin_status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')`,
          [user.id, activity_label, entry.date, slot.slot_key, slot.slot_label, slot.start_time, slot.end_time]
        )
      }
    }
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }

  return userGetMonthly(backend, email, activity_label, ym.year, ym.month, effectiveRole)
}

function buildDayStats(rows, lastDay, year, month, userCount) {
  const dayStats = {}
  for (let day = 1; day <= lastDay; day++) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const dayRows = rows.filter(r => r.date === date)
    const availableRows = dayRows.filter(r => r.status === 'available')
    dayStats[date] = {
      available: availableRows.length,
      pending: availableRows.filter(r => (r.admin_status || 'pending') === 'pending').length,
      validated: availableRows.filter(r => r.admin_status === 'validated').length,
      rejected: availableRows.filter(r => r.admin_status === 'rejected').length,
      total: userCount,
    }
  }
  return dayStats
}

function normalizeDateValue(value) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
}

async function adminListMonthly(backend, activityLabel, year, month) {
  if (!activityLabel || !isValidDisponibiliteActivity(activityLabel)) {
    return { status: 400, error: 'activity_required' }
  }
  const ym = parseYearMonth(year, month)
  if (!ym) return { status: 400, error: 'invalid_month' }

  if (backend.mode === 'local') {
    const data = localStore.listAdminMonthlyAvailability(activityLabel, ym.year, ym.month)
    return { status: 200, ...data }
  }

  const { start, end, lastDay } = monthBounds(ym.year, ym.month)

  const unavailableQ = await backend.pool.query(
    `SELECT m.id, u.email, u.first_name, u.last_name, u.role AS user_role,
            m.availability_date AS date, m.status, m.admin_status
     FROM user_monthly_availabilities m
     JOIN users u ON u.id = m.user_id
     WHERE m.activity_label = $1 AND m.status = 'unavailable'
       AND m.availability_date >= $2 AND m.availability_date <= $3`,
    [activityLabel, start, end]
  )

  const slotsQ = await backend.pool.query(
    `SELECT s.id, u.email, u.first_name, u.last_name, u.role AS user_role,
            s.availability_date AS date, s.slot_key, s.slot_label, s.start_time, s.end_time, s.admin_status
     FROM user_monthly_availability_slots s
     JOIN users u ON u.id = s.user_id
     WHERE s.activity_label = $1
       AND s.availability_date >= $2 AND s.availability_date <= $3
     ORDER BY s.availability_date, s.start_time, u.last_name`,
    [activityLabel, start, end]
  )

  const rows = []
  for (const r of unavailableQ.rows || []) {
    rows.push({
      id: r.id,
      email: r.email,
      first_name: r.first_name,
      last_name: r.last_name,
      user_role: r.user_role,
      date: normalizeDateValue(r.date),
      status: 'unavailable',
      admin_status: null,
      slot_label: null,
      start_time: null,
      end_time: null,
      slot_key: null,
    })
  }
  for (const r of slotsQ.rows || []) {
    rows.push({
      id: r.id,
      email: r.email,
      first_name: r.first_name,
      last_name: r.last_name,
      user_role: r.user_role,
      date: normalizeDateValue(r.date),
      status: 'available',
      admin_status: r.admin_status || 'pending',
      slot_label: r.slot_label,
      start_time: r.start_time,
      end_time: r.end_time,
      slot_key: r.slot_key,
    })
  }

  const byUser = {}
  const entriesByDate = {}
  for (const r of rows) {
    const key = r.email
    if (!byUser[key]) {
      byUser[key] = {
        email: r.email,
        first_name: r.first_name,
        last_name: r.last_name,
        user_role: r.user_role,
        days: {},
      }
    }
    byUser[key].days[r.date] = r.status

    if (!entriesByDate[r.date]) entriesByDate[r.date] = []
    entriesByDate[r.date].push({
      id: r.id,
      email: r.email,
      first_name: r.first_name,
      last_name: r.last_name,
      user_role: r.user_role,
      status: r.status,
      admin_status: r.admin_status,
      slot_label: r.slot_label,
      start_time: r.start_time,
      end_time: r.end_time,
      slot_key: r.slot_key,
    })
  }

  const users = Object.values(byUser)
  const dayStats = buildDayStats(rows, lastDay, ym.year, ym.month, users.length)

  return {
    status: 200,
    activity_label: activityLabel,
    year: ym.year,
    month: ym.month,
    users,
    entriesByDate,
    dayStats,
  }
}

async function adminPatchMonthlyStatus(backend, id, adminStatus) {
  const allowed = ['pending', 'validated', 'rejected']
  if (!allowed.includes(adminStatus)) return { status: 400, error: 'invalid_status' }

  if (backend.mode === 'local') {
    const row = localStore.patchMonthlyAdminStatus(id, adminStatus)
    if (!row) return { status: 404, error: 'not_found' }
    return { status: 200, item: row }
  }

  let q = await backend.pool.query(
    `UPDATE user_monthly_availability_slots
     SET admin_status = $1, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2
     RETURNING *`,
    [adminStatus, Number(id)]
  )
  if (q.rows?.length) return { status: 200, item: q.rows[0] }

  q = await backend.pool.query(
    `UPDATE user_monthly_availabilities
     SET admin_status = $1, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2 AND status = 'available'
     RETURNING *`,
    [adminStatus, Number(id)]
  )
  if (!q.rows?.length) return { status: 404, error: 'not_found' }
  return { status: 200, item: q.rows[0] }
}

module.exports = {
  resolveBackend,
  currentYearMonth,
  userGetMonthly,
  userSaveMonthly,
  adminListMonthly,
  adminPatchMonthlyStatus,
  monthBounds,
}
