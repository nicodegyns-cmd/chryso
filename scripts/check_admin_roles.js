#!/usr/bin/env node
require('dotenv').config()
const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()
  const emails = process.argv.slice(2).length
    ? process.argv.slice(2)
    : ['nicodegyns@gmail.com', 'gilles.thesin@hotmail.com']

  for (const email of emails) {
    const u = await pool.query(
      'SELECT id, email, role FROM users WHERE LOWER(email) = LOWER($1)',
      [email]
    )
    const row = u.rows[0]
    if (!row) {
      console.log(email, '→ compte introuvable')
      continue
    }
    let dbRoles = []
    try {
      const r = await pool.query(
        'SELECT r.name FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = $1',
        [row.id]
      )
      dbRoles = r.rows.map((x) => x.name)
    } catch (_) {}
    console.log(email, { id: row.id, role_col: row.role, user_roles: dbRoles })
  }
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
