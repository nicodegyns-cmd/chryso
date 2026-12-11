const { getPool } = require('../services/db')
;(async () => {
  const p = getPool()

  const summary = await p.query(`
    SELECT
      COUNT(*)::int AS last_24h,
      COUNT(DISTINCT ip_address)::int AS distinct_ips,
      COUNT(*) FILTER (WHERE event_type = 'honeypot')::int AS honeypot,
      COUNT(*) FILTER (WHERE event_type = 'scanner_probe')::int AS scanner_probe,
      COUNT(*) FILTER (WHERE event_type = 'api_unauthorized')::int AS api_unauthorized,
      COUNT(*) FILTER (WHERE event_type = 'api_forbidden')::int AS api_forbidden,
      COUNT(*) FILTER (WHERE event_type = 'login_failed')::int AS login_failed
    FROM security_events
    WHERE created_at > NOW() - INTERVAL '24 hours'
  `)
  console.log('=== LAST 24H SUMMARY ===')
  console.log(JSON.stringify(summary.rows[0], null, 2))

  const byType = await p.query(`
    SELECT event_type, COUNT(*)::int AS n, COUNT(DISTINCT ip_address)::int AS ips
    FROM security_events
    WHERE created_at > NOW() - INTERVAL '24 hours'
    GROUP BY event_type
    ORDER BY n DESC
  `)
  console.log('\n=== BY TYPE ===')
  console.log(byType.rows)

  const topIps = await p.query(`
    SELECT ip_address, COUNT(*)::int AS n,
           array_agg(DISTINCT event_type) AS types,
           MIN(created_at) AS first_at,
           MAX(created_at) AS last_at
    FROM security_events
    WHERE created_at > NOW() - INTERVAL '24 hours'
      AND ip_address IS NOT NULL
    GROUP BY ip_address
    ORDER BY n DESC
    LIMIT 12
  `)
  console.log('\n=== TOP IPs ===')
  for (const r of topIps.rows) {
    console.log(`${r.n}x  ${r.ip_address}  [${(r.types || []).join(',')}]  ${r.first_at} -> ${r.last_at}`)
  }

  const paths = await p.query(`
    SELECT path, event_type, COUNT(*)::int AS n
    FROM security_events
    WHERE created_at > NOW() - INTERVAL '24 hours'
    GROUP BY path, event_type
    ORDER BY n DESC
    LIMIT 20
  `)
  console.log('\n=== TOP PATHS ===')
  for (const r of paths.rows) {
    console.log(`${r.n}x  [${r.event_type}]  ${r.path}`)
  }

  const uas = await p.query(`
    SELECT LEFT(COALESCE(user_agent,'(vide)'), 80) AS ua, COUNT(*)::int AS n
    FROM security_events
    WHERE created_at > NOW() - INTERVAL '24 hours'
    GROUP BY 1
    ORDER BY n DESC
    LIMIT 10
  `)
  console.log('\n=== TOP USER-AGENTS ===')
  for (const r of uas.rows) {
    console.log(`${r.n}x  ${r.ua}`)
  }

  process.exit(0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
