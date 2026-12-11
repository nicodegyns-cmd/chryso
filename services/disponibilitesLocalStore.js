const fs = require('fs')
const path = require('path')

const DATA_FILE = path.join(process.cwd(), '.data', 'disponibilites.json')

function defaultData() {
  return {
    calls: [],
    dates: [],
    slots: [],
    responses: [],
    monthly_availabilities: [],
    monthly_availability_slots: [],
    activity_time_slots: [],
    counters: { call: 1, date: 1, slot: 1, response: 1, monthly: 1, monthly_slot: 1, activity_slot: 1 },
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
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
    if (!data.monthly_availabilities) data.monthly_availabilities = []
    if (!data.monthly_availability_slots) data.monthly_availability_slots = []
    if (!data.activity_time_slots) data.activity_time_slots = []
    if (!data.counters.monthly) data.counters.monthly = 1
    if (!data.counters.monthly_slot) data.counters.monthly_slot = 1
    if (!data.counters.activity_slot) data.counters.activity_slot = 1
    return data
  } catch {
    return defaultData()
  }
}

function save(data) {
  ensureFile()
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8')
}

function nextId(data, key) {
  const id = data.counters[key]++
  return id
}

function listAdminCalls() {
  const data = load()
  return data.calls
    .map(c => {
      const callDates = data.dates.filter(d => d.call_id === c.id)
      const dateIds = new Set(callDates.map(d => d.id))
      const responseCount = data.responses.filter(r => dateIds.has(r.date_id)).length
      return {
        ...c,
        analytic_name: null,
        analytic_code: null,
        activity_pay_type: null,
        date_count: callDates.length,
        response_count: responseCount,
      }
    })
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
}

function createCall(payload) {
  const data = load()
  const now = new Date().toISOString()
  const call = {
    id: nextId(data, 'call'),
    title: payload.title.trim(),
    description: payload.description?.trim() || null,
    activity_id: payload.activity_id || null,
    activity_label: payload.activity_label.trim(),
    mission_location: payload.mission_location?.trim() || null,
    mission_lat: payload.mission_lat ?? null,
    mission_lon: payload.mission_lon ?? null,
    mission_time: payload.mission_time?.trim() || null,
    departure_location: payload.departure_location?.trim() || null,
    departure_lat: payload.departure_lat ?? null,
    departure_lon: payload.departure_lon ?? null,
    meeting_time: payload.meeting_time?.trim() || null,
    deadline_date: payload.deadline_date || null,
    status: 'open',
    created_by: payload.created_by || null,
    created_at: now,
    updated_at: now,
  }
  data.calls.push(call)

  const insertedDates = []
  for (const d of payload.dates || []) {
    if (!d?.slot_date) continue
    const dateRow = {
      id: nextId(data, 'date'),
      call_id: call.id,
      slot_date: d.slot_date,
      label: d.label?.trim() || null,
      start_time: d.start_time || null,
      end_time: d.end_time || null,
      max_slots: d.max_slots || null,
      created_at: now,
    }
    data.dates.push(dateRow)

    const insertedSlots = []
    for (const s of d.slots || []) {
      const slotRow = {
        id: nextId(data, 'slot'),
        date_id: dateRow.id,
        title: s.title?.trim() || null,
        start_time: s.start_time,
        end_time: s.end_time,
        infi_needed: Number(s.infi_needed) || 0,
        med_needed: Number(s.med_needed) || 0,
        created_at: now,
      }
      data.slots.push(slotRow)
      insertedSlots.push(slotRow)
    }
    insertedDates.push({ ...dateRow, slots: insertedSlots })
  }

  save(data)
  return { ...call, dates: insertedDates }
}

function getCallDetail(id) {
  const data = load()
  const call = data.calls.find(c => c.id === Number(id))
  if (!call) return null

  const dates = data.dates
    .filter(d => d.call_id === call.id)
    .sort((a, b) => String(a.slot_date).localeCompare(String(b.slot_date)))
    .map(d => ({
      ...d,
      slots: data.slots.filter(s => s.date_id === d.id).sort((a, b) => String(a.start_time).localeCompare(String(b.start_time))),
      available_count: 0,
      unavailable_count: 0,
    }))

  const responses = data.responses
    .filter(r => dates.some(d => d.id === r.date_id))
    .map(r => {
      const d = data.dates.find(x => x.id === r.date_id)
      const s = r.slot_id ? data.slots.find(x => x.id === r.slot_id) : null
      return {
        ...r,
        email: r.user_email,
        first_name: r.first_name || null,
        last_name: r.last_name || null,
        user_role: r.user_role || null,
        slot_date: d?.slot_date,
        label: d?.label,
        slot_start_time: s?.start_time,
        slot_end_time: s?.end_time,
        slot_title: s?.title,
      }
    })

  return {
    item: {
      ...call,
      activity_pay_type: null,
      analytic_name: null,
      analytic_code: null,
    },
    dates,
    responses,
  }
}

function patchCallStatus(id, status) {
  const data = load()
  const call = data.calls.find(c => c.id === Number(id))
  if (!call) return null
  call.status = status
  call.updated_at = new Date().toISOString()
  save(data)
  return call
}

function isCallOpen(call) {
  if (call.status !== 'open') return false
  if (!call.deadline_date) return true
  const today = new Date().toISOString().slice(0, 10)
  return call.deadline_date >= today
}

function listUserCalls(email) {
  const data = load()
  const normalized = String(email || '').toLowerCase()

  return data.calls
    .filter(isCallOpen)
    .map(call => {
      const dates = data.dates
        .filter(d => d.call_id === call.id)
        .sort((a, b) => String(a.slot_date).localeCompare(String(b.slot_date)))
        .map(d => {
          const slots = data.slots
            .filter(s => s.date_id === d.id)
            .map(s => {
              const resp = data.responses.find(
                r => r.slot_id === s.id && r.user_email?.toLowerCase() === normalized
              )
              return { ...s, my_response: resp?.response || null, my_comment: resp?.comment || null }
            })
          const dateResp = data.responses.find(
            r => r.date_id === d.id && !r.slot_id && r.user_email?.toLowerCase() === normalized
          )
          return {
            ...d,
            slots,
            my_response: dateResp?.response || null,
            my_comment: dateResp?.comment || null,
          }
        })

      return {
        ...call,
        activity_pay_type: null,
        analytic_name: null,
        analytic_code: null,
        dates,
      }
    })
    .sort((a, b) => {
      const da = a.deadline_date || '9999-12-31'
      const db = b.deadline_date || '9999-12-31'
      if (da !== db) return da.localeCompare(db)
      return new Date(b.created_at) - new Date(a.created_at)
    })
}

function saveResponses(email, callId, responses) {
  const data = load()
  const normalized = String(email || '').toLowerCase()
  const call = data.calls.find(c => c.id === Number(callId))
  if (!call || !isCallOpen(call)) return []

  const callDateIds = new Set(data.dates.filter(d => d.call_id === call.id).map(d => d.id))
  const slotMap = new Map(
    data.slots
      .filter(s => callDateIds.has(s.date_id))
      .map(s => [s.id, s.date_id])
  )

  const saved = []
  for (const r of responses || []) {
    const response = r.response === 'unavailable' ? 'unavailable' : 'available'
    const slotId = r.slot_id ? Number(r.slot_id) : null

    if (slotId) {
      const dateId = slotMap.get(slotId)
      if (!dateId) continue
      const existing = data.responses.find(
        x => x.slot_id === slotId && x.user_email?.toLowerCase() === normalized
      )
      if (existing) {
        existing.response = response
        existing.comment = r.comment?.trim() || null
        existing.admin_status = response === 'available' ? (existing.admin_status || 'pending') : null
        if (response === 'available' && existing.admin_status === 'rejected') {
          existing.admin_status = 'pending'
        }
        existing.updated_at = new Date().toISOString()
        saved.push(existing)
      } else {
        const row = {
          id: nextId(data, 'response'),
          date_id: dateId,
          slot_id: slotId,
          user_email: normalized,
          user_role: r.user_role || null,
          response,
          admin_status: response === 'available' ? 'pending' : null,
          comment: r.comment?.trim() || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        data.responses.push(row)
        saved.push(row)
      }
      continue
    }

    const dateId = Number(r.date_id)
    if (!callDateIds.has(dateId)) continue
    const existing = data.responses.find(
      x => x.date_id === dateId && !x.slot_id && x.user_email?.toLowerCase() === normalized
    )
    if (existing) {
      existing.response = response
      existing.comment = r.comment?.trim() || null
      existing.admin_status = response === 'available' ? (existing.admin_status || 'pending') : null
      existing.updated_at = new Date().toISOString()
      saved.push(existing)
    } else {
      const row = {
        id: nextId(data, 'response'),
        date_id: dateId,
        slot_id: null,
        user_email: normalized,
        user_role: r.user_role || null,
        response,
        admin_status: response === 'available' ? 'pending' : null,
        comment: r.comment?.trim() || null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      data.responses.push(row)
      saved.push(row)
    }
  }

  save(data)
  return saved
}

function patchResponseAdminStatus(responseId, adminStatus) {
  const allowed = ['pending', 'validated', 'rejected']
  if (!allowed.includes(adminStatus)) return null

  const data = load()
  const row = data.responses.find(r => r.id === Number(responseId))
  if (!row || row.response !== 'available') return null

  row.admin_status = adminStatus
  row.updated_at = new Date().toISOString()
  save(data)
  return row
}

function monthBounds(year, month) {
  const y = Number(year)
  const m = Number(month)
  const start = `${y}-${String(m).padStart(2, '0')}-01`
  const lastDay = new Date(y, m, 0).getDate()
  const end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  return { start, end, lastDay }
}

function getUserMonthlyData(email, activityLabel, year, month) {
  const data = load()
  const normalized = String(email || '').toLowerCase()
  const { start, end } = monthBounds(year, month)

  const unavailableDays = (data.monthly_availabilities || []).filter(r =>
    r.user_email?.toLowerCase() === normalized
    && r.activity_label === activityLabel
    && r.availability_date >= start
    && r.availability_date <= end
    && r.status === 'unavailable'
  ).map(r => r.availability_date)

  const slotRows = (data.monthly_availability_slots || []).filter(r =>
    r.user_email?.toLowerCase() === normalized
    && r.activity_label === activityLabel
    && r.availability_date >= start
    && r.availability_date <= end
  )

  const byDate = {}
  for (const date of unavailableDays) {
    byDate[date] = { date, unavailable: true, slots: [] }
  }
  for (const r of slotRows) {
    if (!byDate[r.availability_date]) {
      byDate[r.availability_date] = { date: r.availability_date, unavailable: false, slots: [] }
    }
    byDate[r.availability_date].slots.push({
      slot_key: r.slot_key,
      slot_label: r.slot_label,
      start_time: r.start_time,
      end_time: r.end_time,
    })
  }

  return {
    entries: Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)),
    days: Object.entries(byDate).map(([date, e]) => ({
      date,
      status: e.unavailable ? 'unavailable' : (e.slots.length ? 'available' : null),
    })).filter(d => d.status),
  }
}

function saveUserMonthlyEntries(email, activityLabel, year, month, entries, userRole) {
  const data = load()
  if (!data.monthly_availabilities) data.monthly_availabilities = []
  if (!data.monthly_availability_slots) data.monthly_availability_slots = []
  if (!data.counters.monthly) data.counters.monthly = 1
  if (!data.counters.monthly_slot) data.counters.monthly_slot = 1

  const normalized = String(email || '').toLowerCase()
  const { start, end } = monthBounds(year, month)
  const now = new Date().toISOString()

  data.monthly_availabilities = data.monthly_availabilities.filter(r =>
    !(r.user_email?.toLowerCase() === normalized
      && r.activity_label === activityLabel
      && r.availability_date >= start
      && r.availability_date <= end)
  )
  data.monthly_availability_slots = data.monthly_availability_slots.filter(r =>
    !(r.user_email?.toLowerCase() === normalized
      && r.activity_label === activityLabel
      && r.availability_date >= start
      && r.availability_date <= end)
  )

  for (const entry of entries || []) {
    if (!entry?.date || entry.date < start || entry.date > end) continue

    if (entry.unavailable) {
      data.monthly_availabilities.push({
        id: nextId(data, 'monthly'),
        user_email: normalized,
        user_role: userRole || null,
        activity_label: activityLabel,
        availability_date: entry.date,
        status: 'unavailable',
        admin_status: null,
        created_at: now,
        updated_at: now,
      })
      continue
    }

    for (const slot of entry.slots || []) {
      if (!slot?.slot_key) continue
      data.monthly_availability_slots.push({
        id: nextId(data, 'monthly_slot'),
        user_email: normalized,
        user_role: userRole || null,
        activity_label: activityLabel,
        availability_date: entry.date,
        slot_key: slot.slot_key,
        slot_label: slot.slot_label || null,
        start_time: slot.start_time || null,
        end_time: slot.end_time || null,
        admin_status: 'pending',
        created_at: now,
        updated_at: now,
      })
    }
  }

  save(data)
  return getUserMonthlyData(email, activityLabel, year, month)
}

/** @deprecated legacy day-only save */
function saveUserMonthlyAvailability(email, activityLabel, year, month, days) {
  const entries = (days || []).map(d => {
    if (d.status === 'unavailable') return { date: d.date, unavailable: true, slots: [] }
    if (d.status === 'available') return { date: d.date, unavailable: false, slots: [{ slot_key: 'jour', slot_label: 'Journée', start_time: '08:00', end_time: '18:00' }] }
    return null
  }).filter(Boolean)
  return saveUserMonthlyEntries(email, activityLabel, year, month, entries, null)
}

function getUserMonthlyAvailability(email, activityLabel, year, month) {
  return getUserMonthlyData(email, activityLabel, year, month).days
}

function listAdminMonthlyAvailability(activityLabel, year, month) {
  const data = load()
  const { start, end, lastDay } = monthBounds(year, month)

  const unavailableRows = (data.monthly_availabilities || []).filter(r =>
    r.activity_label === activityLabel
    && r.availability_date >= start
    && r.availability_date <= end
    && r.status === 'unavailable'
  )

  const slotRows = (data.monthly_availability_slots || []).filter(r =>
    r.activity_label === activityLabel
    && r.availability_date >= start
    && r.availability_date <= end
  )

  const legacyRows = (data.monthly_availabilities || []).filter(r =>
    r.activity_label === activityLabel
    && r.availability_date >= start
    && r.availability_date <= end
    && r.status === 'available'
  )

  const byUser = {}
  const entriesByDate = {}

  function ensureUser(email, userRole) {
    if (!byUser[email]) {
      byUser[email] = { email, first_name: null, last_name: null, user_role: userRole || null, days: {} }
    }
  }

  function pushEntry(date, entry) {
    if (!entriesByDate[date]) entriesByDate[date] = []
    entriesByDate[date].push(entry)
  }

  for (const r of unavailableRows) {
    ensureUser(r.user_email, r.user_role)
    byUser[r.user_email].days[r.availability_date] = 'unavailable'
    pushEntry(r.availability_date, {
      id: r.id,
      email: r.user_email,
      first_name: null,
      last_name: null,
      user_role: r.user_role || null,
      status: 'unavailable',
      admin_status: null,
      slot_label: null,
      start_time: null,
      end_time: null,
    })
  }

  for (const r of slotRows) {
    ensureUser(r.user_email, r.user_role)
    byUser[r.user_email].days[r.availability_date] = 'available'
    pushEntry(r.availability_date, {
      id: r.id,
      email: r.user_email,
      first_name: null,
      last_name: null,
      user_role: r.user_role || null,
      status: 'available',
      admin_status: r.admin_status || 'pending',
      slot_label: r.slot_label,
      start_time: r.start_time,
      end_time: r.end_time,
      slot_key: r.slot_key,
    })
  }

  for (const r of legacyRows) {
    if (slotRows.some(s => s.user_email === r.user_email && s.availability_date === r.availability_date)) continue
    ensureUser(r.user_email, r.user_role)
    byUser[r.user_email].days[r.availability_date] = 'available'
    pushEntry(r.availability_date, {
      id: r.id,
      email: r.user_email,
      first_name: null,
      last_name: null,
      user_role: r.user_role || null,
      status: 'available',
      admin_status: r.admin_status || 'pending',
      slot_label: 'Journée',
      start_time: null,
      end_time: null,
    })
  }

  const users = Object.values(byUser).sort((a, b) => a.email.localeCompare(b.email, 'fr'))
  const allAvailableEntries = Object.values(entriesByDate).flat().filter(e => e.status === 'available')
  const dayStats = {}
  for (let day = 1; day <= lastDay; day++) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const dayEntries = entriesByDate[date] || []
    const availableEntries = dayEntries.filter(e => e.status === 'available')
    dayStats[date] = {
      available: availableEntries.length,
      pending: availableEntries.filter(e => (e.admin_status || 'pending') === 'pending').length,
      validated: availableEntries.filter(e => e.admin_status === 'validated').length,
      rejected: availableEntries.filter(e => e.admin_status === 'rejected').length,
      total: users.length,
    }
  }

  return {
    users,
    entriesByDate,
    dayStats,
    year: Number(year),
    month: Number(month),
    activity_label: activityLabel,
  }
}

function getActivityTimeSlots(activityLabel) {
  const data = load()
  return (data.activity_time_slots || [])
    .filter(r => r.activity_label === activityLabel)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map(r => ({
      slot_key: r.slot_key,
      slot_label: r.slot_label,
      start_time: r.start_time,
      end_time: r.end_time,
      sort_order: r.sort_order,
      allowed_roles: r.allowed_roles,
    }))
}

function hasActivityTimeSlots(activityLabel) {
  const data = load()
  return (data.activity_time_slots || []).some(r => r.activity_label === activityLabel)
}

function saveActivityTimeSlots(activityLabel, slots) {
  const data = load()
  const now = new Date().toISOString()
  data.activity_time_slots = (data.activity_time_slots || []).filter(r => r.activity_label !== activityLabel)
  for (const slot of slots || []) {
    data.activity_time_slots.push({
      id: nextId(data, 'activity_slot'),
      activity_label: activityLabel,
      slot_key: slot.key,
      slot_label: slot.label,
      start_time: slot.start_time,
      end_time: slot.end_time,
      sort_order: slot.sort_order ?? 0,
      allowed_roles: slot.allowed_roles,
      created_at: now,
      updated_at: now,
    })
  }
  save(data)
  return getActivityTimeSlots(activityLabel)
}

function patchMonthlyAdminStatus(id, adminStatus) {
  const allowed = ['pending', 'validated', 'rejected']
  if (!allowed.includes(adminStatus)) return null

  const data = load()
  const slotRow = (data.monthly_availability_slots || []).find(r => r.id === Number(id))
  if (slotRow) {
    slotRow.admin_status = adminStatus
    slotRow.updated_at = new Date().toISOString()
    save(data)
    return slotRow
  }

  const row = (data.monthly_availabilities || []).find(r => r.id === Number(id))
  if (!row || row.status !== 'available') return null

  row.admin_status = adminStatus
  row.updated_at = new Date().toISOString()
  save(data)
  return row
}

module.exports = {
  listAdminCalls,
  createCall,
  getCallDetail,
  patchCallStatus,
  listUserCalls,
  saveResponses,
  patchResponseAdminStatus,
  getUserMonthlyAvailability,
  getUserMonthlyData,
  saveUserMonthlyAvailability,
  saveUserMonthlyEntries,
  listAdminMonthlyAvailability,
  patchMonthlyAdminStatus,
  getActivityTimeSlots,
  hasActivityTimeSlots,
  saveActivityTimeSlots,
}
