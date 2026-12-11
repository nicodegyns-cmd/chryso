const { getPool } = require('../services/db')
async function main() {
  const pool = getPool()
  const q = await pool.query(`
    SELECT email, logged_in_at, ip_address, LEFT(user_agent, 110) AS ua
    FROM login_history
    WHERE LOWER(email) IN ('nicodegyns@gmail.com', 'gilles.thesin@hotmail.com')
    ORDER BY logged_in_at DESC
    LIMIT 40
  `)
  console.log(JSON.stringify(q.rows, null, 2))
  process.exit(0)
}
main().catch(e => { console.error(e); process.exit(1) })
