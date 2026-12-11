const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()
  const r = await pool.query(`
    SELECT id, event_type, ip_address, method, path,
           LEFT(user_agent, 80) AS ua, created_at
    FROM security_events
    WHERE created_at >= '2026-08-02 08:00:00'
      AND created_at <  '2026-08-02 12:00:00'
    ORDER BY id DESC
    LIMIT 40
  `)
  console.log(JSON.stringify(r.rows, null, 2))

  const stats = await pool.query(`
    SELECT ip_address, COUNT(*)::int AS n
    FROM security_events
    WHERE created_at >= '2026-08-02 00:00:00'
      AND created_at <  '2026-08-03 00:00:00'
    GROUP BY ip_address
    ORDER BY n DESC
  `)
  console.log('--- IPs day ---')
  console.log(JSON.stringify(stats.rows, null, 2))
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
