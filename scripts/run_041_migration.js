const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')

async function main() {
  const sql = fs.readFileSync(path.join(__dirname, '../sql/041_create_security_events.sql'), 'utf8')
  const pool = getPool()
  await pool.query(sql)
  console.log('Migration 041 OK — security_events créée')
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
