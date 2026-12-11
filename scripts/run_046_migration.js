/**
 * Run migration 046 — dispatcher activity surveillance log
 * Usage: node scripts/run_046_migration.js
 */
const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()
  const sqlPath = path.join(__dirname, '..', 'sql', '046_create_dispatcher_activity_log.sql')
  const sql = fs.readFileSync(sqlPath, 'utf8')
  const statements = sql
    .split(';')
    .map((s) => s.replace(/^--[^\n]*\n?/gm, '').trim())
    .filter((s) => s.length > 0)

  for (const statement of statements) {
    await pool.query(statement)
    console.log('OK:', statement.slice(0, 70).replace(/\s+/g, ' ') + '…')
  }

  console.log('Migration 046 complete.')
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
