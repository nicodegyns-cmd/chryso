const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')

async function main() {
  const sql = fs.readFileSync(path.join(__dirname, '../sql/040_create_user_deletion_audit.sql'), 'utf8')
  const pool = getPool()
  await pool.query(sql)
  console.log('Migration 040 OK — user_deletion_audit créée')
  process.exit(0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
