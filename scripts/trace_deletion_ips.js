const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()

  console.log('\n=== LOGINS depuis IP des suppressions ===')
  const logins = await pool.query(`
    SELECT email, first_name, last_name, role, logged_in_at, ip_address
    FROM login_history
    WHERE ip_address LIKE '%212.21.66%' OR ip_address LIKE '%192.42.116%'
    ORDER BY logged_in_at DESC
    LIMIT 40
  `)
  console.log(JSON.stringify(logins.rows, null, 2))

  console.log('\n=== user_id 466 (aussi supprimé le 12/07) ===')
  const u466 = await pool.query(`
    SELECT user_id, email, first_name, last_name, role, logged_in_at
    FROM login_history WHERE user_id = 466
  `)
  console.log(JSON.stringify(u466.rows, null, 2))

  console.log('\n=== Activité admin autour du 12/07 06:25 UTC ===')
  const around = await pool.query(`
    SELECT email, first_name, last_name, role, logged_in_at, ip_address
    FROM login_history
    WHERE logged_in_at BETWEEN '2026-07-12 05:00:00' AND '2026-07-12 10:00:00'
      AND role IN ('admin', 'moderator', 'comptabilite')
    ORDER BY logged_in_at
  `)
  console.log(JSON.stringify(around.rows, null, 2))

  console.log('\n=== Connexions admin récentes (juillet) ===')
  const admins = await pool.query(`
    SELECT email, role, logged_in_at, ip_address, LEFT(user_agent, 100) AS ua
    FROM login_history
    WHERE role = 'admin' AND logged_in_at >= '2026-07-01'
    ORDER BY logged_in_at DESC
    LIMIT 25
  `)
  console.log(JSON.stringify(admins.rows, null, 2))

  console.log('\n=== Connexions admin Firefox Android (historique) ===')
  const androidAdmin = await pool.query(`
    SELECT email, role, logged_in_at, ip_address, LEFT(user_agent, 120) AS ua
    FROM login_history
    WHERE role = 'admin' AND user_agent ILIKE '%Android%Firefox%'
    ORDER BY logged_in_at DESC
    LIMIT 20
  `)
  console.log(JSON.stringify(androidAdmin.rows, null, 2))

  process.exit(0)
}

main().catch(e => { console.error(e); process.exit(1) })
