const { getPool } = require('../services/db')
const fs = require('fs')
const path = require('path')

async function runMigration() {
  const pool = getPool()
  try {
    const sql = fs.readFileSync(path.join(__dirname, '../sql/025_create_availability_tables.sql'), 'utf8')
    const statements = sql.split(';').filter(s => s.trim())

    for (const statement of statements) {
      console.log('Executing:', statement.trim().slice(0, 80) + '...')
      await pool.query(statement)
    }

    console.log('✅ Migration 025 completed — tables availability_* créées')
    process.exit(0)
  } catch (err) {
    console.error('❌ Migration failed:', err.message)
    process.exit(1)
  }
}

runMigration()
