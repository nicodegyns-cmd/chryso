const { getPool } = require('./db')

const SUSPICIOUS_UA_PATTERNS = [
  /reqbin/i,
  /postman/i,
  /insomnia/i,
  /\bcurl\b/i,
  /wget/i,
  /python-requests/i,
  /httpie/i,
  /go-http-client/i,
  /axios/i,
  /scanner/i,
  /nikto/i,
  /sqlmap/i,
  /burp/i,
  /zgrab/i,
  /masscan/i,
]

const HONEYPOT_PATHS = new Set([
  '/api/admin/system-config',
  '/api/admin/users/export',
  '/api/admin/users/export-all',
  '/api/admin/debug/secrets',
  '/api/admin/.env',
  '/api/admin/database/backup',
  '/api/admin/config',
  '/api/admin/env',
])

function getLogSecret() {
  return process.env.SECURITY_LOG_SECRET || process.env.JWT_SECRET || process.env.SESSION_SECRET || ''
}

const { getClientIp } = require('../lib/clientIp')

function isSuspiciousUserAgent(ua) {
  if (!ua) return false
  return SUSPICIOUS_UA_PATTERNS.some((re) => re.test(ua))
}

function isHoneypotPath(pathname) {
  return HONEYPOT_PATHS.has(pathname)
}

/** Types = tentatives bloquées / sondages (pas une intrusion réussie). */
const BLOCKED_ATTEMPT_TYPES = new Set([
  'honeypot',
  'scanner_probe',
  'api_unauthorized',
  'api_forbidden',
  'login_failed',
])

/** Types = alerte vraiment critique (accès ou manipulation qui a abouti). */
const CRITICAL_SUCCESS_TYPES = new Set([
  'breach_success',
  'unauthorized_success',
  'privilege_abuse',
  'data_exfiltration',
  'account_takeover',
])

function scoreEvent({ eventType, userAgent, method, pathname, outcome }) {
  // Critique uniquement si l'action a vraiment abouti
  if (
    outcome === 'success' ||
    CRITICAL_SUCCESS_TYPES.has(eventType)
  ) {
    return 3
  }

  let severity = 1
  if (eventType === 'honeypot' || eventType === 'scanner_probe') severity = 2
  else if (eventType === 'api_forbidden') severity = 2
  else if (eventType === 'api_unauthorized' && pathname?.startsWith('/api/admin/')) severity = 2
  else if (eventType === 'login_failed') severity = 1

  if (isSuspiciousUserAgent(userAgent)) severity = Math.max(severity, 2)
  if (method === 'DELETE' || method === 'PUT') severity = Math.max(severity, 2)

  // Les tentatives bloquées ne montent jamais en « critique »
  if (BLOCKED_ATTEMPT_TYPES.has(eventType) || outcome === 'blocked' || outcome == null) {
    severity = Math.min(2, severity)
  }
  return severity
}

async function ensureSecurityEventsTable(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS security_events (
      id              BIGSERIAL PRIMARY KEY,
      event_type      VARCHAR(50) NOT NULL,
      severity        SMALLINT NOT NULL DEFAULT 1,
      ip_address      VARCHAR(64),
      user_agent      TEXT,
      method          VARCHAR(10),
      path            TEXT,
      query_string    TEXT,
      referer         TEXT,
      accept_language TEXT,
      email_attempted VARCHAR(254),
      token_present   BOOLEAN DEFAULT FALSE,
      extra           JSONB,
      created_at      TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_security_events_created_at ON security_events(created_at DESC)`)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_security_events_ip ON security_events(ip_address)`)
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_security_events_type ON security_events(event_type)`)
}

async function insertSecurityEvent(event) {
  const pool = getPool()
  await ensureSecurityEventsTable(pool)

  const {
    eventType,
    ipAddress,
    userAgent,
    method,
    path,
    queryString,
    referer,
    acceptLanguage,
    emailAttempted,
    tokenPresent,
    extra,
    outcome,
  } = event

  const resolvedOutcome = outcome || extra?.outcome || null
  const severity = scoreEvent({
    eventType,
    userAgent,
    method,
    pathname: path,
    outcome: resolvedOutcome,
  })

  const q = await pool.query(
    `INSERT INTO security_events (
      event_type, severity, ip_address, user_agent, method, path,
      query_string, referer, accept_language, email_attempted, token_present, extra
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    RETURNING *`,
    [
      eventType,
      severity,
      ipAddress || null,
      userAgent || null,
      method || null,
      path || null,
      queryString || null,
      referer || null,
      acceptLanguage || null,
      emailAttempted || null,
      !!tokenPresent,
      extra ? JSON.stringify(extra) : null,
    ]
  )
  return (q.rows || q[0] || [])[0]
}

async function listSecurityEvents({ limit = 200, ip, eventType, minSeverity } = {}) {
  const pool = getPool()
  await ensureSecurityEventsTable(pool)

  const clauses = []
  const params = []
  let idx = 1

  if (ip) {
    clauses.push(`ip_address = $${idx++}`)
    params.push(ip)
  }
  if (eventType) {
    clauses.push(`event_type = $${idx++}`)
    params.push(eventType)
  }
  if (minSeverity) {
    clauses.push(`severity >= $${idx++}`)
    params.push(minSeverity)
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  params.push(Math.min(Number(limit) || 200, 1000))

  const q = await pool.query(
    `SELECT * FROM security_events ${where} ORDER BY created_at DESC LIMIT $${idx}`,
    params
  )
  const rows = q.rows || q[0] || []

  const statsQ = await pool.query(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours')::int AS last_24h,
      COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days')::int AS last_7d,
      COUNT(*) FILTER (
        WHERE event_type IN ('honeypot', 'scanner_probe', 'api_unauthorized', 'api_forbidden', 'login_failed')
           OR (severity >= 2 AND COALESCE(extra->>'outcome', '') <> 'success')
      )::int AS suspicious,
      COUNT(*) FILTER (
        WHERE event_type IN ('breach_success', 'unauthorized_success', 'privilege_abuse', 'data_exfiltration', 'account_takeover')
           OR COALESCE(extra->>'outcome', '') = 'success'
           OR (severity >= 3 AND event_type NOT IN ('honeypot', 'scanner_probe', 'api_unauthorized', 'api_forbidden', 'login_failed'))
      )::int AS critical,
      COUNT(DISTINCT ip_address) FILTER (WHERE ip_address IS NOT NULL)::int AS unique_ips
    FROM security_events
  `)
  const stats = (statsQ.rows || statsQ[0] || [])[0] || {}

  return { rows, stats }
}

/**
 * IPs à signaler à la communauté (scans / pièges), hors IP privées.
 */
async function listReportableScannerIps({ hours = 24, minHits = 1 } = {}) {
  const pool = getPool()
  await ensureSecurityEventsTable(pool)
  const h = Math.min(Math.max(Number(hours) || 24, 1), 24 * 30)
  const min = Math.min(Math.max(Number(minHits) || 1, 1), 100)

  const q = await pool.query(
    `SELECT
       ip_address,
       COUNT(*)::int AS hits,
       array_agg(DISTINCT event_type ORDER BY event_type) AS event_types,
       array_agg(DISTINCT path ORDER BY path) FILTER (WHERE path IS NOT NULL) AS paths,
       MIN(created_at) AS first_seen,
       MAX(created_at) AS last_seen
     FROM security_events
     WHERE created_at > NOW() - make_interval(hours => $1::int)
       AND ip_address IS NOT NULL
       AND ip_address NOT IN ('127.0.0.1', '::1', '0.0.0.0')
       AND ip_address NOT LIKE '10.%'
       AND ip_address NOT LIKE '192.168.%'
       AND event_type IN ('honeypot', 'scanner_probe')
     GROUP BY ip_address
     HAVING COUNT(*) >= $2
     ORDER BY COUNT(*) DESC, MAX(created_at) DESC`,
    [h, min]
  )
  return q.rows || []
}

/**
 * Clé AbuseIPDB : .env ou fichier privé (saisi une fois depuis l'admin).
 */
function getAbuseIpdbKeyPath() {
  const path = require('path')
  return path.join(process.cwd(), 'private', 'abuseipdb_api_key')
}

function getAbuseIpdbKey() {
  const fromEnv = String(process.env.ABUSEIPDB_API_KEY || '').trim()
  if (fromEnv) return fromEnv
  try {
    const fs = require('fs')
    const p = getAbuseIpdbKeyPath()
    if (fs.existsSync(p)) {
      return String(fs.readFileSync(p, 'utf8') || '').trim()
    }
  } catch (_) {}
  return ''
}

function saveAbuseIpdbKey(key) {
  const fs = require('fs')
  const path = require('path')
  const value = String(key || '').trim()
  if (!value || value.length < 20) {
    throw new Error('Clé AbuseIPDB invalide (trop courte)')
  }
  const dir = path.join(process.cwd(), 'private')
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  fs.writeFileSync(getAbuseIpdbKeyPath(), value, { encoding: 'utf8', mode: 0o600 })
  return true
}

function clearAbuseIpdbKey() {
  const fs = require('fs')
  const p = getAbuseIpdbKeyPath()
  if (fs.existsSync(p)) fs.unlinkSync(p)
  return true
}

/**
 * Signalement AbuseIPDB (https://www.abuseipdb.com/) — clé via .env ou réglage admin.
 * Categories: 15=Hacking, 21=Web App Attack
 */
async function reportIpToAbuseIpdb(ip, { comment, categories = '15,21' } = {}) {
  const key = getAbuseIpdbKey()
  if (!key) {
    return { ok: false, skipped: true, error: 'ABUSEIPDB_API_KEY manquant' }
  }

  const body = new URLSearchParams()
  body.set('ip', ip)
  body.set('categories', categories)
  body.set(
    'comment',
    String(comment || 'Automated web scanner probing .env / secrets / honeypot paths on Fenix (nexio7).').slice(0, 1024)
  )

  const res = await fetch('https://api.abuseipdb.com/api/v2/report', {
    method: 'POST',
    headers: {
      Key: key,
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: data?.errors?.[0]?.detail || data?.message || `HTTP ${res.status}`,
      data,
    }
  }
  return { ok: true, data }
}

module.exports = {
  HONEYPOT_PATHS,
  SUSPICIOUS_UA_PATTERNS,
  BLOCKED_ATTEMPT_TYPES,
  CRITICAL_SUCCESS_TYPES,
  getLogSecret,
  getClientIp,
  isSuspiciousUserAgent,
  isHoneypotPath,
  insertSecurityEvent,
  listSecurityEvents,
  listReportableScannerIps,
  reportIpToAbuseIpdb,
  getAbuseIpdbKey,
  saveAbuseIpdbKey,
  clearAbuseIpdbKey,
}
