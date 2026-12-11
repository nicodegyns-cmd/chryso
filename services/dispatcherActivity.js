const { getPool } = require('./db')
const { getClientIp } = require('../lib/clientIp')

const CLIENT_ACTIONS = new Set([
  'session_start',
  'session_end',
  'heartbeat',
  'tab_hidden',
  'tab_visible',
  'open_addresses',
  'copy',
  'print',
  'click_phone',
  'click_maps',
])

const SERVER_ACTIONS = new Set(['login', 'view_garde', 'geocode', 'accept_terms'])

const ACTION_LABELS = {
  login: 'Connexion',
  session_start: 'Ouverture de la page',
  session_end: 'Fermeture de la page',
  heartbeat: 'Présence',
  tab_hidden: 'Onglet en arrière-plan',
  tab_visible: 'Retour sur l’onglet',
  view_garde: 'Consultation du planning',
  open_addresses: 'Ouverture des adresses',
  geocode: 'Affichage de la carte',
  copy: 'Copie presse-papiers',
  print: 'Impression',
  click_phone: 'Clic téléphone',
  click_maps: 'Ouverture Google Maps',
  accept_terms: 'Acceptation CGU dispatcheur',
}

const HEARTBEAT_MIN_MS = 40 * 1000
const NAME_CACHE_MS = 5 * 60 * 1000
const nameCache = new Map()
const lastHeartbeat = new Map()

let tableReady = false

function isTruthyFlag(value) {
  return value === true || value === 1 || value === '1' || value === 't' || value === 'true'
}

async function ensureDispatcherTermsColumns(pool) {
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS accepted_dispatcher_cgu BOOLEAN DEFAULT FALSE')
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS accepted_dispatcher_privacy BOOLEAN DEFAULT FALSE')
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS accepted_dispatcher_at TIMESTAMP DEFAULT NULL')
}

async function hasAcceptedDispatcherTerms(pool, userId) {
  await ensureDispatcherTermsColumns(pool)
  const q = await pool.query(
    'SELECT accepted_dispatcher_cgu, accepted_dispatcher_privacy FROM users WHERE id = $1',
    [userId]
  )
  const row = q.rows?.[0]
  if (!row) return false
  return isTruthyFlag(row.accepted_dispatcher_cgu) && isTruthyFlag(row.accepted_dispatcher_privacy)
}

function isDispatcherRole(roles) {
  const chunks = Array.isArray(roles) ? roles : [roles]
  const list = chunks.flatMap((r) => {
    if (Array.isArray(r)) return r
    return String(r || '').split(/[,;]/)
  })
  return list.some((item) => String(item || '').toLowerCase().includes('dispatch'))
}

function actionLabel(action) {
  return ACTION_LABELS[action] || action
}

function daysFromToday(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return 0
  const [y, m, d] = String(iso).split('-').map(Number)
  const target = Date.UTC(y, m - 1, d)
  const now = new Date()
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target - today) / 86400000)
}

function sanitizeDetails(action, raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const details = {}
  if (typeof src.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(src.date)) {
    details.date = src.date.slice(0, 10)
  }
  if (typeof src.card_title === 'string') details.card_title = src.card_title.slice(0, 160)
  if (typeof src.person_name === 'string') details.person_name = src.person_name.slice(0, 120)
  if (Array.isArray(src.people_names)) {
    details.people_names = src.people_names.map((n) => String(n || '').slice(0, 120)).filter(Boolean).slice(0, 40)
  }
  if (Array.isArray(src.card_titles)) {
    details.card_titles = src.card_titles.map((n) => String(n || '').slice(0, 160)).filter(Boolean).slice(0, 30)
  }
  for (const key of ['cards', 'people', 'with_address', 'with_phone', 'address_count', 'selection_len', 'query_len']) {
    if (Number.isFinite(Number(src[key]))) details[key] = Number(src[key])
  }
  if (typeof src.cached === 'boolean') details.cached = src.cached
  return details
}

function summarize(action, details = {}) {
  if (action === 'view_garde') {
    const bits = [`Planning ${details.date || ''}`.trim()]
    if (details.people != null) bits.push(`${details.people} personne${details.people > 1 ? 's' : ''}`)
    if (details.cards != null) bits.push(`${details.cards} garde${details.cards > 1 ? 's' : ''}`)
    return bits.join(' · ')
  }
  if (action === 'open_addresses') {
    const names = (details.people_names || []).join(', ')
    return [details.card_title, details.date, names].filter(Boolean).join(' · ')
  }
  if (action === 'click_phone' || action === 'click_maps') {
    return [details.person_name, details.card_title, details.date].filter(Boolean).join(' · ')
  }
  if (action === 'copy') {
    return `Sélection ${details.selection_len || 0} caractère${details.selection_len > 1 ? 's' : ''}${details.date ? ` · ${details.date}` : ''}`
  }
  if (action === 'geocode') {
    return details.cached ? 'Carte (cache)' : 'Carte'
  }
  if (details.date) return details.date
  return actionLabel(action)
}

async function ensureTable(pool) {
  if (tableReady) return
  await pool.query(`
    CREATE TABLE IF NOT EXISTS dispatcher_activity_log (
      id          BIGSERIAL PRIMARY KEY,
      user_id     BIGINT,
      email       VARCHAR(254),
      first_name  VARCHAR(120),
      last_name   VARCHAR(120),
      role        VARCHAR(64),
      action      VARCHAR(50) NOT NULL,
      risk        SMALLINT NOT NULL DEFAULT 0,
      ip_address  VARCHAR(64),
      user_agent  TEXT,
      details     JSONB,
      created_at  TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_dispatcher_activity_created_at ON dispatcher_activity_log (created_at DESC)`)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_dispatcher_activity_user ON dispatcher_activity_log (user_id, created_at DESC)`)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_dispatcher_activity_action ON dispatcher_activity_log (action)`)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_dispatcher_activity_risk ON dispatcher_activity_log (risk DESC, created_at DESC)`)
  tableReady = true
}

async function resolveUserMeta(pool, user) {
  const id = Number(user?.id)
  if (Number.isFinite(id)) {
    const cached = nameCache.get(id)
    if (cached && cached.exp > Date.now()) return cached
  }
  let row = {}
  try {
    if (Number.isFinite(id)) {
      const q = await pool.query(
        'SELECT first_name, last_name, email, role FROM users WHERE id = $1',
        [id]
      )
      row = q.rows?.[0] || {}
    }
  } catch (_) { /* ignore */ }
  const meta = {
    first_name: row.first_name || null,
    last_name: row.last_name || null,
    email: row.email || user?.email || null,
    role: row.role || (Array.isArray(user?.roles) ? user.roles.join(',') : user?.role) || null,
    exp: Date.now() + NAME_CACHE_MS,
  }
  if (Number.isFinite(id)) nameCache.set(id, meta)
  return meta
}

async function computeRisk(pool, userId, action, details) {
  let risk = 0
  if (action === 'copy' || action === 'print') risk = 2
  if (action === 'open_addresses' || action === 'click_maps' || action === 'geocode') risk = Math.max(risk, 1)

  const offset = Math.abs(daysFromToday(details?.date))
  if (offset > 2) risk = Math.max(risk, 1)
  if (offset > 14) risk = Math.max(risk, 2)

  if (!userId) return risk

  try {
    const recent = await pool.query(
      `SELECT action, details, ip_address
       FROM dispatcher_activity_log
       WHERE user_id = $1
         AND created_at >= NOW() - INTERVAL '20 minutes'
         AND action <> 'heartbeat'`,
      [userId]
    )
    const dates = new Set()
    let addressOpens = 0
    let copies = 0
    let geocodes = 0
    let mapsClicks = 0
    const ips = new Set()
    for (const row of recent.rows || []) {
      const d = row.details?.date
      if (d) dates.add(d)
      if (row.action === 'open_addresses') addressOpens += 1
      if (row.action === 'copy' || row.action === 'print') copies += 1
      if (row.action === 'geocode') geocodes += 1
      if (row.action === 'click_maps') mapsClicks += 1
      if (row.ip_address) ips.add(row.ip_address)
    }
    if (details?.date) dates.add(details.date)
    if (dates.size >= 4) risk = Math.max(risk, 1)
    if (dates.size >= 8) risk = Math.max(risk, 2)
    if (addressOpens >= 6) risk = Math.max(risk, 1)
    if (addressOpens >= 12) risk = Math.max(risk, 2)
    if (copies >= 1 || action === 'copy' || action === 'print') risk = Math.max(risk, 2)
    if (geocodes + (action === 'geocode' ? 1 : 0) >= 10) risk = Math.max(risk, 1)
    if (mapsClicks + (action === 'click_maps' ? 1 : 0) >= 8) risk = Math.max(risk, 1)
    if (ips.size >= 3) risk = Math.max(risk, 1)
  } catch (_) { /* keep base risk */ }

  return risk
}

async function logDispatcherActivity({ req, user, action, details: rawDetails }) {
  if (!user) return null
  if (!CLIENT_ACTIONS.has(action) && !SERVER_ACTIONS.has(action)) return null

  const pool = getPool()
  await ensureTable(pool)
  const meta = await resolveUserMeta(pool, user)
  if (!isDispatcherRole([user.roles, user.role, meta.role])) return null

  const userId = Number(user.id)
  if (action === 'heartbeat' && Number.isFinite(userId)) {
    const prev = lastHeartbeat.get(userId) || 0
    if (Date.now() - prev < HEARTBEAT_MIN_MS) return null
    lastHeartbeat.set(userId, Date.now())
  }

  const details = sanitizeDetails(action, rawDetails)
  const risk = action === 'heartbeat' || action === 'tab_hidden' || action === 'tab_visible'
    ? 0
    : await computeRisk(pool, Number.isFinite(userId) ? userId : null, action, details)

  const q = await pool.query(
    `INSERT INTO dispatcher_activity_log (
      user_id, email, first_name, last_name, role, action, risk, ip_address, user_agent, details
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    RETURNING id, created_at, risk`,
    [
      Number.isFinite(userId) ? userId : null,
      meta.email,
      meta.first_name,
      meta.last_name,
      meta.role,
      action,
      risk,
      getClientIp(req) || null,
      req?.headers?.['user-agent'] || null,
      details,
    ]
  )
  return q.rows?.[0] || null
}

function decorateEvent(row) {
  return {
    ...row,
    action_label: actionLabel(row.action),
    summary: summarize(row.action, row.details || {}),
  }
}

function isTruthyActive(value) {
  return value === true || value === 1 || value === '1' || value === 't' || value === 'true'
}

async function getDispatcherSurveillance({ hours = 72, userId = null, action = null, minRisk = 0, limit = 400, includePresence = false } = {}) {
  const pool = getPool()
  await ensureTable(pool)
  await ensureDispatcherTermsColumns(pool)

  const windowHours = Math.min(Math.max(Number(hours) || 72, 1), 720)
  const maxRows = Math.min(Math.max(Number(limit) || 400, 20), 1000)
  const minR = Math.min(Math.max(Number(minRisk) || 0, 0), 2)

  const dispatchersQ = await pool.query(`
    SELECT id, email, first_name, last_name, role, is_active,
           accepted_dispatcher_cgu, accepted_dispatcher_privacy, accepted_dispatcher_at
    FROM users
    WHERE LOWER(COALESCE(role, '')) LIKE '%dispatch%'
    ORDER BY last_name NULLS LAST, first_name NULLS LAST, email
  `)
  const dispatchers = dispatchersQ.rows || []
  const ids = dispatchers.map((d) => d.id).filter((id) => Number.isFinite(Number(id)))

  let lastByUser = new Map()
  let countsByUser = new Map()
  if (ids.length) {
    const lastQ = await pool.query(
      `SELECT DISTINCT ON (user_id)
          user_id, action, ip_address, user_agent, created_at, risk, details
       FROM dispatcher_activity_log
       WHERE user_id = ANY($1::bigint[])
       ORDER BY user_id, created_at DESC`,
      [ids]
    )
    lastByUser = new Map((lastQ.rows || []).map((r) => [Number(r.user_id), r]))

    const countsQ = await pool.query(
      `SELECT
          user_id,
          COUNT(*) FILTER (WHERE action <> 'heartbeat')::int AS events_24h,
          COUNT(*) FILTER (WHERE risk >= 2)::int AS alerts_24h,
          COUNT(*) FILTER (WHERE action IN ('copy', 'print'))::int AS copies_24h,
          COUNT(*) FILTER (WHERE action = 'open_addresses')::int AS addresses_24h,
          COUNT(*) FILTER (WHERE action = 'view_garde')::int AS views_24h,
          COUNT(DISTINCT details->>'date') FILTER (WHERE details->>'date' IS NOT NULL)::int AS dates_24h
       FROM dispatcher_activity_log
       WHERE user_id = ANY($1::bigint[])
         AND created_at >= NOW() - INTERVAL '24 hours'
       GROUP BY user_id`,
      [ids]
    )
    countsByUser = new Map((countsQ.rows || []).map((r) => [Number(r.user_id), r]))
  }

  const now = Date.now()
  const people = dispatchers.map((d) => {
    const last = lastByUser.get(Number(d.id))
    const counts = countsByUser.get(Number(d.id)) || {}
    const lastSeen = last?.created_at ? new Date(last.created_at).getTime() : 0
    return {
      id: d.id,
      email: d.email,
      first_name: d.first_name,
      last_name: d.last_name,
      role: d.role,
      is_active: isTruthyActive(d.is_active),
      accepted_terms: isTruthyFlag(d.accepted_dispatcher_cgu) && isTruthyFlag(d.accepted_dispatcher_privacy),
      accepted_dispatcher_at: d.accepted_dispatcher_at || null,
      last_seen_at: last?.created_at || null,
      last_action: last?.action || null,
      last_action_label: last?.action ? actionLabel(last.action) : null,
      last_ip: last?.ip_address || null,
      last_user_agent: last?.user_agent || null,
      last_risk: last?.risk || 0,
      online: lastSeen > 0 && (now - lastSeen) < 3 * 60 * 1000,
      events_24h: counts.events_24h || 0,
      alerts_24h: counts.alerts_24h || 0,
      copies_24h: counts.copies_24h || 0,
      addresses_24h: counts.addresses_24h || 0,
      views_24h: counts.views_24h || 0,
      dates_24h: counts.dates_24h || 0,
    }
  })

  const filters = ["created_at >= NOW() - ($1 * INTERVAL '1 hour')"]
  const params = [windowHours]
  if (Number.isFinite(Number(userId)) && Number(userId) > 0) {
    params.push(Number(userId))
    filters.push(`user_id = $${params.length}`)
  }
  if (action) {
    params.push(String(action))
    filters.push(`action = $${params.length}`)
  } else if (!includePresence) {
    filters.push(`action NOT IN ('heartbeat', 'tab_hidden', 'tab_visible')`)
  }
  if (minR > 0) {
    params.push(minR)
    filters.push(`risk >= $${params.length}`)
  }
  params.push(maxRows)

  const eventsQ = await pool.query(
    `SELECT id, user_id, email, first_name, last_name, role, action, risk,
            ip_address, user_agent, details, created_at
     FROM dispatcher_activity_log
     WHERE ${filters.join(' AND ')}
     ORDER BY created_at DESC
     LIMIT $${params.length}`,
    params
  )

  const alertsQ = await pool.query(
    `SELECT id, user_id, email, first_name, last_name, role, action, risk,
            ip_address, user_agent, details, created_at
     FROM dispatcher_activity_log
     WHERE created_at >= NOW() - INTERVAL '24 hours'
       AND risk >= 2
     ORDER BY created_at DESC
     LIMIT 80`
  )

  const statsQ = await pool.query(`
    SELECT
      COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours' AND action <> 'heartbeat')::int AS events_24h,
      COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours' AND risk >= 2)::int AS alerts_24h,
      COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours' AND action IN ('copy', 'print'))::int AS copies_24h,
      COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours' AND action = 'view_garde')::int AS views_24h,
      COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours' AND action = 'open_addresses')::int AS addresses_24h
    FROM dispatcher_activity_log
  `)

  return {
    dispatchers: people,
    events: (eventsQ.rows || []).map(decorateEvent),
    alerts: (alertsQ.rows || []).map(decorateEvent),
    stats: {
      ...(statsQ.rows?.[0] || {}),
      online: people.filter((p) => p.online).length,
      dispatcher_count: people.length,
    },
  }
}

module.exports = {
  CLIENT_ACTIONS,
  SERVER_ACTIONS,
  ACTION_LABELS,
  isDispatcherRole,
  actionLabel,
  ensureTable,
  ensureDispatcherTermsColumns,
  hasAcceptedDispatcherTerms,
  logDispatcherActivity,
  getDispatcherSurveillance,
}
