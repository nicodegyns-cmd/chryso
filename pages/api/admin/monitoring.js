const fs = require('fs')
const path = require('path')
const os = require('os')
const { getPool } = require('../../../services/db')
const { requireAdmin } = require('../../../services/apiAuth')
const { getExportsDir } = require('../../../services/exportsPath')

function formatBytes(n) {
  const v = Number(n) || 0
  if (v < 1024) return `${v} B`
  if (v < 1024 ** 2) return `${(v / 1024).toFixed(1)} Ko`
  if (v < 1024 ** 3) return `${(v / (1024 ** 2)).toFixed(1)} Mo`
  return `${(v / (1024 ** 3)).toFixed(2)} Go`
}

function safeNum(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

async function q(pool, sql, params = []) {
  const result = await pool.query(sql, params)
  return result.rows || result[0] || []
}

function dirStats(dir, { maxFiles = 50000 } = {}) {
  if (!dir || !fs.existsSync(dir)) {
    return { path: dir || null, exists: false, files: 0, bytes: 0, truncated: false }
  }
  let files = 0
  let bytes = 0
  let truncated = false
  const stack = [dir]
  while (stack.length) {
    const current = stack.pop()
    let entries
    try {
      entries = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const ent of entries) {
      const full = path.join(current, ent.name)
      try {
        if (ent.isDirectory()) {
          stack.push(full)
        } else if (ent.isFile()) {
          files += 1
          bytes += fs.statSync(full).size || 0
          if (files >= maxFiles) {
            truncated = true
            return { path: dir, exists: true, files, bytes, truncated }
          }
        }
      } catch {
        // ignore permission errors
      }
    }
  }
  return { path: dir, exists: true, files, bytes, truncated }
}

function diskStats(targetPath) {
  try {
    if (typeof fs.statfsSync === 'function') {
      const s = fs.statfsSync(targetPath || '/')
      const block = safeNum(s.bsize || s.frsize)
      const total = safeNum(s.blocks) * block
      const free = safeNum(s.bavail != null ? s.bavail : s.bfree) * block
      const used = Math.max(0, total - free)
      return {
        path: targetPath || '/',
        total_bytes: total,
        free_bytes: free,
        used_bytes: used,
        used_pct: total > 0 ? Math.round((used / total) * 1000) / 10 : null,
      }
    }
  } catch (err) {
    return { path: targetPath || '/', error: err.message }
  }
  return { path: targetPath || '/', error: 'statfs_unavailable' }
}

function statusFromThresholds({ dbUsedPct, diskUsedPct, pingMs, pendingPrestations }) {
  const warnings = []
  if (diskUsedPct != null && diskUsedPct >= 90) warnings.push('disk_critical')
  else if (diskUsedPct != null && diskUsedPct >= 80) warnings.push('disk_high')
  if (dbUsedPct != null && dbUsedPct >= 85) warnings.push('db_high')
  if (pingMs != null && pingMs >= 500) warnings.push('db_slow')
  if (pendingPrestations != null && pendingPrestations >= 200) warnings.push('pending_prestations_high')
  if (warnings.some(w => w.endsWith('_critical'))) return { level: 'critical', warnings }
  if (warnings.length) return { level: 'warn', warnings }
  return { level: 'ok', warnings: [] }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  if (!requireAdmin(req, res, { allowComptabilite: false })) return

  const pool = getPool()
  const checkedAt = new Date().toISOString()
  const started = Date.now()

  const out = {
    checked_at: checkedAt,
    status: { level: 'ok', warnings: [] },
    app: {
      node: process.version,
      platform: `${os.platform()} ${os.release()}`,
      uptime_sec: Math.round(process.uptime()),
      memory: {
        rss_bytes: process.memoryUsage().rss,
        heap_used_bytes: process.memoryUsage().heapUsed,
        heap_total_bytes: process.memoryUsage().heapTotal,
      },
      cwd: process.cwd(),
    },
    database: null,
    disk: null,
    exports: null,
    business: null,
    errors: [],
  }

  // --- DB ping + size ---
  try {
    const t0 = Date.now()
    await q(pool, 'SELECT 1 AS ok')
    const pingMs = Date.now() - t0

    const sizeRows = await q(pool, `
      SELECT current_database() AS db_name,
             pg_database_size(current_database())::bigint AS size_bytes
    `)
    const size = sizeRows[0] || {}

    let connections = null
    try {
      const connRows = await q(pool, `
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE state = 'active')::int AS active,
          COUNT(*) FILTER (WHERE state = 'idle')::int AS idle
        FROM pg_stat_activity
        WHERE datname = current_database()
      `)
      const maxRows = await q(pool, `SHOW max_connections`)
      connections = {
        ...(connRows[0] || {}),
        max: safeNum(maxRows[0]?.max_connections),
      }
    } catch (err) {
      out.errors.push({ section: 'connections', message: err.message })
    }

    let tables = []
    try {
      tables = await q(pool, `
        SELECT c.relname AS table_name,
               pg_total_relation_size(c.oid)::bigint AS total_bytes,
               pg_relation_size(c.oid)::bigint AS data_bytes,
               COALESCE(s.n_live_tup, 0)::bigint AS approx_rows
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
        WHERE n.nspname = 'public' AND c.relkind = 'r'
        ORDER BY pg_total_relation_size(c.oid) DESC
        LIMIT 12
      `)
    } catch (err) {
      out.errors.push({ section: 'tables', message: err.message })
    }

    out.database = {
      ok: true,
      ping_ms: pingMs,
      name: size.db_name || null,
      size_bytes: safeNum(size.size_bytes),
      size_label: formatBytes(size.size_bytes),
      connections,
      tables: (tables || []).map((t) => ({
        name: t.table_name,
        total_bytes: safeNum(t.total_bytes),
        total_label: formatBytes(t.total_bytes),
        data_bytes: safeNum(t.data_bytes),
        approx_rows: safeNum(t.approx_rows),
      })),
    }
  } catch (err) {
    out.database = { ok: false, error: err.message }
    out.errors.push({ section: 'database', message: err.message })
  }

  // --- Disk ---
  const exportsDir = getExportsDir()
  const rootDisk = diskStats('/')
  const exportsDisk = diskStats(exportsDir)
  out.disk = {
    root: {
      ...rootDisk,
      total_label: rootDisk.total_bytes != null ? formatBytes(rootDisk.total_bytes) : null,
      free_label: rootDisk.free_bytes != null ? formatBytes(rootDisk.free_bytes) : null,
      used_label: rootDisk.used_bytes != null ? formatBytes(rootDisk.used_bytes) : null,
    },
    exports_mount: {
      ...exportsDisk,
      total_label: exportsDisk.total_bytes != null ? formatBytes(exportsDisk.total_bytes) : null,
      free_label: exportsDisk.free_bytes != null ? formatBytes(exportsDisk.free_bytes) : null,
      used_label: exportsDisk.used_bytes != null ? formatBytes(exportsDisk.used_bytes) : null,
    },
  }

  // --- Exports folder ---
  try {
    const stats = dirStats(exportsDir)
    out.exports = {
      ...stats,
      size_label: formatBytes(stats.bytes),
    }
  } catch (err) {
    out.exports = { path: exportsDir, error: err.message }
    out.errors.push({ section: 'exports', message: err.message })
  }

  // --- Business counters ---
  const business = {}
  const businessQueries = [
    ['users_total', `SELECT COUNT(*)::int AS n FROM users`],
    ['users_active', `SELECT COUNT(*)::int AS n FROM users WHERE COALESCE(is_active, 1) = 1`],
    ['prestations_pending', `SELECT COUNT(*)::int AS n FROM prestations WHERE status ILIKE '%attente%'`],
    ['prestations_total', `SELECT COUNT(*)::int AS n FROM prestations`],
    ['invoices_total', `SELECT COUNT(*)::int AS n FROM invoices`],
    ['login_24h', `SELECT COUNT(*)::int AS n FROM login_history WHERE logged_in_at >= NOW() - INTERVAL '24 hours'`],
    ['security_alerts_24h', `SELECT COUNT(*)::int AS n FROM security_events WHERE created_at >= NOW() - INTERVAL '24 hours'`],
    ['blocked_ips', `SELECT COUNT(*)::int AS n FROM blocked_ips`],
    ['support_open', `SELECT COUNT(*)::int AS n FROM support_threads WHERE status IS DISTINCT FROM 'closed'`],
  ]

  for (const [key, sql] of businessQueries) {
    try {
      const rows = await q(pool, sql)
      business[key] = safeNum(rows[0]?.n)
    } catch (err) {
      business[key] = null
      out.errors.push({ section: key, message: err.message })
    }
  }
  out.business = business

  out.status = statusFromThresholds({
    diskUsedPct: out.disk?.root?.used_pct,
    pingMs: out.database?.ping_ms,
    pendingPrestations: business.prestations_pending,
  })
  out.duration_ms = Date.now() - started

  // Attach human labels for memory
  out.app.memory.rss_label = formatBytes(out.app.memory.rss_bytes)
  out.app.memory.heap_used_label = formatBytes(out.app.memory.heap_used_bytes)

  return res.status(200).json(out)
}
