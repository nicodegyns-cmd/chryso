const { getPool } = require('./services/db')

async function main() {
  const pool = getPool()

  // Find user id=1 (nicodegyns)
  const userId = 1

  // Check reminder_logs for this user
  const logs = await pool.query(
    `SELECT rl.*, u.email 
     FROM reminder_logs rl
     JOIN users u ON u.id = rl.user_id
     WHERE rl.user_id = $1
     ORDER BY rl.sent_at DESC
     LIMIT 20`,
    [userId]
  )
  console.log('Reminder logs for user 1:')
  console.log(JSON.stringify(logs.rows, null, 2))

  process.exit(0)
}

main().catch(e => { console.error(e.message); process.exit(1) })
