/**
 * Run migration 039 — support attachments
 * Usage: node scripts/run_039_migration.js
 */
const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()
  const sqlPath = path.join(__dirname, '..', 'sql', '039_create_support_attachments.sql')
  const sql = fs.readFileSync(sqlPath, 'utf8')
  const statements = sql
    .split(';')
    .map(s => s.replace(/^--[^\n]*\n?/gm, '').trim())
    .filter(s => s.length > 0)

  for (const statement of statements) {
    await pool.query(statement)
    console.log('OK:', statement.slice(0, 60).replace(/\s+/g, ' ') + '…')
  }

  console.log('Migration 039 complete.')
  process.exit(0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
