/** Run sql/045 pickup_address column */
const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS pickup_address TEXT DEFAULT NULL')
  console.log('OK: users.pickup_address')
  const activated = await pool.query(
    `UPDATE users
     SET is_active = 1
     WHERE LOWER(COALESCE(role, '')) LIKE '%dispatch%'`
  )
  console.log('OK: dispatcher accounts active', activated.rowCount)
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
