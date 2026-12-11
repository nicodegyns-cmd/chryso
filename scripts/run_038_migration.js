/**
 * Run migration 038 — support messaging tables
 * Usage: node scripts/run_038_migration.js
 */
const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()
  const sqlPath = path.join(__dirname, '..', 'sql', '038_create_support_tables.sql')
  const sql = fs.readFileSync(sqlPath, 'utf8')
  const statements = sql
    .split(';')
    .map(s => s.replace(/^--[^\n]*\n?/gm, '').trim())
    .filter(s => s.length > 0)

  for (const statement of statements) {
    await pool.query(statement)
    console.log('OK:', statement.slice(0, 60).replace(/\s+/g, ' ') + '…')
  }

  console.log('Migration 038 complete.')
  process.exit(0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
