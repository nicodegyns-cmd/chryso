/** Run sql/043 birth_date column */
const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE DEFAULT NULL')
  console.log('OK: users.birth_date')
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
