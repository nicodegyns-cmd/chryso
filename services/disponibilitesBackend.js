const {
  ensureTables,
  getUserByEmail,
  isAdminRole,
} = require('./disponibilites')
const localStore = require('./disponibilitesLocalStore')
const { isValidDisponibiliteActivity, isAmbulanceActivity } = require('../constants/disponibiliteActivities')

function isTruthy(value) {
  return value === '1' || value === 'true' || value === 'yes'
}

async function resolveBackend(pool) {
  if (isTruthy(process.env.DISPONIBILITES_LOCAL)) {
    return { mode: 'local' }
  }
  try {
    await ensureTables(pool)
    return { mode: 'db', pool }
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('[disponibilites] Base indisponible — stockage local fichier (.data/disponibilites.json)')
      return { mode: 'local' }
    }
    throw err
  }
}

function validateCreatePayload(body) {
  const {
    title, description, dates, deadline_date, activity_id, activity_label,
    mission_location, mission_lat, mission_lon, mission_time,
    departure_location, departure_lat, departure_lon, meeting_time,
  } = body || {}
  const lat = mission_lat != null ? Number(mission_lat) : null
  const lon = mission_lon != null ? Number(mission_lon) : null
  const depLat = departure_lat != null ? Number(departure_lat) : null
  const depLon = departure_lon != null ? Number(departure_lon) : null
  if (!title?.trim()) return { error: 'title_required' }
  if (!mission_location?.trim()) return { error: 'mission_location_required' }
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { error: 'mission_coords_required' }
  if (!activity_label?.trim() || !isValidDisponibiliteActivity(activity_label)) {
    return { error: 'activity_required' }
  }
  if (!Array.isArray(dates) || !dates.length) return { error: 'dates_required' }

  if (isAmbulanceActivity(activity_label)) {
    for (const d of dates) {
      if (!d?.slot_date || !Array.isArray(d.slots) || !d.slots.length) {
        return { error: 'ambulance_slots_required' }
      }
      for (const s of d.slots) {
        if (!s.start_time || !s.end_time) return { error: 'ambulance_slot_times_required' }
        if (!s.title?.trim()) return { error: 'ambulance_slot_title_required' }
        if ((Number(s.infi_needed) || 0) + (Number(s.med_needed) || 0) < 1) {
          return { error: 'ambulance_slot_roles_required' }
        }
      }
    }
  }

  return {
    payload: {
      title,
      description,
      dates,
      deadline_date,
      activity_id,
      activity_label,
      mission_location,
      mission_lat: lat,
      mission_lon: lon,
      mission_time: mission_time?.trim() || null,
      departure_location: departure_location?.trim() || null,
      departure_lat: Number.isFinite(depLat) ? depLat : null,
      departure_lon: Number.isFinite(depLon) ? depLon : null,
      meeting_time: meeting_time?.trim() || null,
    },
  }
}

async function adminListCalls(backend) {
  if (backend.mode === 'local') return localStore.listAdminCalls()

  const q = await backend.pool.query(`
    SELECT
      c.id, c.title, c.description, c.activity_id, c.activity_label, c.mission_location,
      c.mission_lat, c.mission_lon, c.mission_time, c.departure_location, c.departure_lat, c.departure_lon,
      c.meeting_time, c.deadline_date,
      c.status, c.created_by, c.created_at, c.updated_at,
      a.pay_type AS activity_pay_type,
      an.name AS analytic_name,
      an.code AS analytic_code,
      COUNT(DISTINCT d.id)::int AS date_count,
      COUNT(DISTINCT r.id)::int AS response_count
    FROM availability_calls c
    LEFT JOIN activities a ON a.id = c.activity_id
    LEFT JOIN analytics an ON an.id = a.analytic_id
    LEFT JOIN availability_dates d ON d.call_id = c.id
    LEFT JOIN availability_responses r ON r.date_id = d.id
    GROUP BY c.id, c.activity_label, c.mission_location, c.mission_lat, c.mission_lon, c.mission_time,
      c.departure_location, c.departure_lat, c.departure_lon, c.meeting_time,
      a.pay_type, an.name, an.code
    ORDER BY c.created_at DESC
  `)
  return q.rows || []
}

async function adminCreateCall(backend, body, adminEmail) {
  const validated = validateCreatePayload(body)
  if (validated.error) return { status: 400, error: validated.error }

  const { payload } = validated
  const ambulance = isAmbulanceActivity(payload.activity_label)

  let createdBy = null
  if (adminEmail && backend.mode === 'db') {
    const admin = await getUserByEmail(backend.pool, adminEmail)
    if (!admin || !isAdminRole(admin.role)) {
      return { status: 403, error: 'admin_required' }
    }
    createdBy = admin.id
  }

  if (backend.mode === 'local') {
    const item = localStore.createCall({ ...payload, created_by: createdBy })
    return { status: 201, item }
  }

  const client = await backend.pool.getConnection()
  try {
    await client.query('BEGIN')
    const callRes = await client.query(
      `INSERT INTO availability_calls (title, description, activity_id, activity_label, mission_location, mission_lat, mission_lon, mission_time, departure_location, departure_lat, departure_lon, meeting_time, deadline_date, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'open', $14)
       RETURNING *`,
      [
        payload.title.trim(),
        payload.description?.trim() || null,
        payload.activity_id || null,
        payload.activity_label.trim(),
        payload.mission_location.trim(),
        payload.mission_lat,
        payload.mission_lon,
        payload.mission_time || null,
        payload.departure_location?.trim() || null,
        Number.isFinite(payload.departure_lat) ? payload.departure_lat : null,
        Number.isFinite(payload.departure_lon) ? payload.departure_lon : null,
        payload.meeting_time || null,
        payload.deadline_date || null,
        createdBy,
      ]
    )
    const call = callRes.rows[0]
    const insertedDates = []

    for (const d of payload.dates) {
      if (!d?.slot_date) continue
      const dr = await client.query(
        `INSERT INTO availability_dates (call_id, slot_date, label, start_time, end_time, max_slots)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [call.id, d.slot_date, d.label?.trim() || null, d.start_time || null, d.end_time || null, d.max_slots || null]
      )
      const dateRow = dr.rows[0]
      const insertedSlots = []

      if (ambulance && Array.isArray(d.slots)) {
        for (const s of d.slots) {
          const sr = await client.query(
            `INSERT INTO availability_date_slots (date_id, title, start_time, end_time, infi_needed, med_needed)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *`,
            [dateRow.id, s.title?.trim() || null, s.start_time, s.end_time, Number(s.infi_needed) || 0, Number(s.med_needed) || 0]
          )
          insertedSlots.push(sr.rows[0])
        }
      }
      insertedDates.push({ ...dateRow, slots: insertedSlots })
    }

    await client.query('COMMIT')
    return { status: 201, item: { ...call, dates: insertedDates } }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

async function adminGetCallDetail(backend, id) {
  if (backend.mode === 'local') {
    const detail = localStore.getCallDetail(id)
    if (!detail) return { status: 404, error: 'not_found' }
    return { status: 200, ...detail }
  }

  const pool = backend.pool
  const callQ = await pool.query(
    `SELECT c.*, a.pay_type AS activity_pay_type, a.analytic_id, an.name AS analytic_name, an.code AS analytic_code
     FROM availability_calls c
     LEFT JOIN activities a ON a.id = c.activity_id
     LEFT JOIN analytics an ON an.id = a.analytic_id
     WHERE c.id = $1`,
    [id]
  )
  const call = callQ.rows?.[0]
  if (!call) return { status: 404, error: 'not_found' }

  const datesQ = await pool.query(
    `SELECT d.* FROM availability_dates d WHERE d.call_id = $1 ORDER BY d.slot_date ASC`,
    [id]
  )
  const dates = datesQ.rows || []
  const dateIds = dates.map(d => d.id)

  let slots = []
  if (dateIds.length) {
    const slotsQ = await pool.query(
      `SELECT * FROM availability_date_slots WHERE date_id = ANY($1) ORDER BY start_time ASC`,
      [dateIds]
    )
    slots = slotsQ.rows || []
  }

  const slotsByDate = {}
  for (const s of slots) {
    if (!slotsByDate[s.date_id]) slotsByDate[s.date_id] = []
    slotsByDate[s.date_id].push(s)
  }

  const datesWithSlots = dates.map(d => ({
    ...d,
    slots: slotsByDate[d.id] || [],
    available_count: 0,
    unavailable_count: 0,
  }))

  const responsesQ = await pool.query(
    `SELECT r.*, u.email, u.first_name, u.last_name, u.role AS user_role,
      d.slot_date, d.label,
      s.title AS slot_title, s.start_time AS slot_start_time, s.end_time AS slot_end_time,
      s.infi_needed, s.med_needed
     FROM availability_responses r
     JOIN users u ON u.id = r.user_id
     JOIN availability_dates d ON d.id = r.date_id
     LEFT JOIN availability_date_slots s ON s.id = r.slot_id
     WHERE d.call_id = $1
     ORDER BY d.slot_date, s.start_time NULLS LAST, u.last_name, u.first_name`,
    [id]
  )

  return { status: 200, item: call, dates: datesWithSlots, responses: responsesQ.rows || [] }
}

async function adminPatchCall(backend, id, status) {
  const allowed = ['open', 'closed', 'draft']
  if (!allowed.includes(status)) return { status: 400, error: 'invalid_status' }

  if (backend.mode === 'local') {
    const item = localStore.patchCallStatus(id, status)
    if (!item) return { status: 404, error: 'not_found' }
    return { status: 200, item }
  }

  const q = await backend.pool.query(
    `UPDATE availability_calls SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *`,
    [status, id]
  )
  if (!q.rows?.length) return { status: 404, error: 'not_found' }
  return { status: 200, item: q.rows[0] }
}

async function userListCalls(backend, email) {
  if (backend.mode === 'local') return localStore.listUserCalls(email)

  const pool = backend.pool
  const user = await getUserByEmail(pool, email)
  if (!user) return null

  const callsQ = await pool.query(
    `SELECT c.id, c.title, c.description, c.deadline_date, c.status, c.created_at,
        c.activity_id, c.activity_label, c.mission_location, c.mission_lat, c.mission_lon, c.mission_time,
        c.departure_location, c.departure_lat, c.departure_lon, c.meeting_time,
        a.pay_type AS activity_pay_type,
        an.name AS analytic_name,
        an.code AS analytic_code
       FROM availability_calls c
       LEFT JOIN activities a ON a.id = c.activity_id
       LEFT JOIN analytics an ON an.id = a.analytic_id
       WHERE c.status = 'open'
         AND (c.deadline_date IS NULL OR c.deadline_date >= CURRENT_DATE)
       ORDER BY c.deadline_date ASC NULLS LAST, c.created_at DESC`
  )
  const calls = callsQ.rows || []
  if (!calls.length) return []

  const callIds = calls.map(c => c.id)
  const datesQ = await pool.query(
    `SELECT d.* FROM availability_dates d WHERE d.call_id = ANY($1) ORDER BY d.slot_date ASC`,
    [callIds]
  )
  const allDates = datesQ.rows || []
  const dateIds = allDates.map(d => d.id)

  let slotsByDate = {}
  if (dateIds.length) {
    const slotsQ = await pool.query(
      `SELECT s.*, r.response AS my_response, r.comment AS my_comment
       FROM availability_date_slots s
       LEFT JOIN availability_responses r ON r.slot_id = s.id AND r.user_id = $2
       WHERE s.date_id = ANY($1)
       ORDER BY s.start_time ASC`,
      [dateIds, user.id]
    )
    for (const s of slotsQ.rows || []) {
      if (!slotsByDate[s.date_id]) slotsByDate[s.date_id] = []
      slotsByDate[s.date_id].push(s)
    }
  }

  const dateResponsesQ = dateIds.length
    ? await pool.query(
      `SELECT date_id, response AS my_response, comment AS my_comment
       FROM availability_responses
       WHERE user_id = $1 AND date_id = ANY($2) AND slot_id IS NULL`,
      [user.id, dateIds]
    )
    : { rows: [] }
  const dateResponseMap = {}
  for (const r of dateResponsesQ.rows || []) dateResponseMap[r.date_id] = r

  const datesByCall = {}
  for (const d of allDates) {
    const enriched = {
      ...d,
      slots: slotsByDate[d.id] || [],
      my_response: dateResponseMap[d.id]?.my_response || null,
      my_comment: dateResponseMap[d.id]?.my_comment || null,
    }
    if (!datesByCall[d.call_id]) datesByCall[d.call_id] = []
    datesByCall[d.call_id].push(enriched)
  }

  return calls.map(c => ({ ...c, dates: datesByCall[c.id] || [] }))
}

async function userSaveResponses(backend, email, callId, responses) {
  if (backend.mode === 'local') {
    const saved = localStore.saveResponses(email, callId, responses)
    if (!saved.length && responses?.length) return { status: 400, error: 'call_not_open' }
    return { status: 200, saved }
  }

  const pool = backend.pool
  const user = await getUserByEmail(pool, email)
  if (!user) return { status: 404, error: 'user_not_found' }

  const callQ = await pool.query(
    `SELECT * FROM availability_calls
     WHERE id = $1 AND status = 'open'
       AND (deadline_date IS NULL OR deadline_date >= CURRENT_DATE)`,
    [callId]
  )
  if (!callQ.rows?.length) return { status: 400, error: 'call_not_open' }

  const validDatesQ = await pool.query('SELECT id FROM availability_dates WHERE call_id = $1', [callId])
  const validDateIds = new Set((validDatesQ.rows || []).map(d => d.id))

  const validSlotsQ = await pool.query(
    `SELECT s.id, s.date_id FROM availability_date_slots s
     JOIN availability_dates d ON d.id = s.date_id
     WHERE d.call_id = $1`,
    [callId]
  )
  const validSlotMap = new Map((validSlotsQ.rows || []).map(s => [s.id, s.date_id]))

  const saved = []
  for (const r of responses || []) {
    const response = r.response === 'unavailable' ? 'unavailable' : 'available'
    const slotId = r.slot_id ? Number(r.slot_id) : null

    if (slotId) {
      const dateId = validSlotMap.get(slotId)
      if (!dateId) continue
      const existing = await pool.query(
        'SELECT id FROM availability_responses WHERE slot_id = $1 AND user_id = $2 LIMIT 1',
        [slotId, user.id]
      )
      let q
      if (existing.rows?.length) {
        const adminStatus = response === 'available' ? 'pending' : null
        q = await pool.query(
          `UPDATE availability_responses
           SET response = $1, comment = $2, admin_status = $3, updated_at = CURRENT_TIMESTAMP
           WHERE slot_id = $4 AND user_id = $5
           RETURNING *`,
          [response, r.comment?.trim() || null, adminStatus, slotId, user.id]
        )
      } else {
        q = await pool.query(
          `INSERT INTO availability_responses (date_id, slot_id, user_id, response, comment, admin_status)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [dateId, slotId, user.id, response, r.comment?.trim() || null, response === 'available' ? 'pending' : null]
        )
      }
      saved.push(q.rows[0])
      continue
    }

    const dateId = Number(r.date_id)
    if (!validDateIds.has(dateId)) continue
    const q = await pool.query(
      `INSERT INTO availability_responses (date_id, user_id, response, comment, admin_status)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (date_id, user_id)
       DO UPDATE SET response = EXCLUDED.response, comment = EXCLUDED.comment,
         admin_status = EXCLUDED.admin_status, updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [dateId, user.id, response, r.comment?.trim() || null, response === 'available' ? 'pending' : null]
    )
    saved.push(q.rows[0])
  }

  return { status: 200, saved }
}

async function adminPatchResponse(backend, responseId, adminStatus) {
  const allowed = ['pending', 'validated', 'rejected']
  if (!allowed.includes(adminStatus)) return { status: 400, error: 'invalid_status' }

  if (backend.mode === 'local') {
    const row = localStore.patchResponseAdminStatus(responseId, adminStatus)
    if (!row) return { status: 404, error: 'not_found' }
    return { status: 200, item: row }
  }

  const q = await backend.pool.query(
    `UPDATE availability_responses
     SET admin_status = $1, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2 AND response = 'available'
     RETURNING *`,
    [adminStatus, responseId]
  )
  if (!q.rows?.length) return { status: 404, error: 'not_found' }
  return { status: 200, item: q.rows[0] }
}

module.exports = {
  resolveBackend,
  adminListCalls,
  adminCreateCall,
  adminGetCallDetail,
  adminPatchCall,
  userListCalls,
  userSaveResponses,
  adminPatchResponse,
}
