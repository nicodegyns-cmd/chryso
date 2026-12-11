const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()

  const byType = await pool.query(`
    SELECT event_type, COUNT(*)::int AS n,
           COUNT(*) FILTER (WHERE token_present) ::int AS with_token
    FROM security_events
    WHERE created_at >= '2026-08-02 08:00:00'
      AND created_at <  '2026-08-02 12:00:00'
    GROUP BY event_type
    ORDER BY n DESC
  `)

  const sample = await pool.query(`
    SELECT event_type, method, path, token_present, severity,
           LEFT(user_agent, 40) AS ua, created_at
    FROM security_events
    WHERE created_at >= '2026-08-02 08:00:00'
      AND created_at <  '2026-08-02 12:00:00'
    ORDER BY id
    LIMIT 15
  `)

  const loginFails = await pool.query(`
    SELECT COUNT(*)::int AS n
    FROM security_events
    WHERE created_at >= '2026-08-02 00:00:00'
      AND created_at <  '2026-08-03 00:00:00'
      AND event_type = 'login_failed'
  `)

  const logins = await pool.query(`
    SELECT COUNT(*)::int AS n
    FROM login_history
    WHERE logged_in_at >= '2026-08-02 00:00:00'
      AND logged_in_at <  '2026-08-03 00:00:00'
  `)

  const deletions = await pool.query(`
    SELECT COUNT(*)::int AS n
    FROM user_deletion_audit
    WHERE deleted_at >= '2026-08-02 00:00:00'
      AND deleted_at <  '2026-08-03 00:00:00'
  `).catch(() => ({ rows: [{ n: -1 }] }))

  // Distinct path prefixes probed
  const paths = await pool.query(`
    SELECT path, COUNT(*)::int AS n
    FROM security_events
    WHERE created_at >= '2026-08-02 08:00:00'
      AND created_at <  '2026-08-02 12:00:00'
    GROUP BY path
    ORDER BY n DESC
    LIMIT 25
  `)

  console.log(JSON.stringify({
    byType: byType.rows,
    sample: sample.rows,
    login_failed_day: loginFails.rows[0]?.n,
    successful_logins_day: logins.rows[0]?.n,
    deletions_day: deletions.rows[0]?.n,
    top_paths: paths.rows,
  }, null, 2))
  process.exit(0)
}

main().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
