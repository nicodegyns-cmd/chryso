const fs = require('fs')
const path = require('path')

const SUPPORT_CATEGORIES = [
  { id: 'general', label: 'Général' },
  { id: 'saisie_heures', label: 'Saisie heures (encodage manuel)' },
  { id: 'facturation', label: 'Facturation' },
  { id: 'documents', label: 'Documents' },
  { id: 'technique', label: 'Technique' },
  { id: 'autre', label: 'Autre' },
]

const THREAD_STATUSES = ['open', 'awaiting_admin', 'awaiting_user', 'closed']

function categoryLabel(id) {
  return SUPPORT_CATEGORIES.find(c => c.id === id)?.label || id
}

async function ensureTables(pool) {
  const sqlPath = path.join(process.cwd(), 'sql', '038_create_support_tables.sql')
  const sql = fs.readFileSync(sqlPath, 'utf8')
  const statements = sql
    .split(';')
    .map(s => s.replace(/^--[^\n]*\n?/gm, '').trim())
    .filter(s => s.length > 0)

  for (const statement of statements) {
    await pool.query(statement)
  }

  const sql039 = path.join(process.cwd(), 'sql', '039_create_support_attachments.sql')
  if (fs.existsSync(sql039)) {
    const sql2 = fs.readFileSync(sql039, 'utf8')
    const statements2 = sql2
      .split(';')
      .map(s => s.replace(/^--[^\n]*\n?/gm, '').trim())
      .filter(s => s.length > 0)
    for (const statement of statements2) {
      await pool.query(statement)
    }
  }
}

async function getUserByEmail(pool, email) {
  const q = await pool.query(
    'SELECT id, email, first_name, last_name, role FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
    [email]
  )
  return q.rows?.[0] || null
}

function isAdminRole(role) {
  const r = String(role || '').toLowerCase()
  return r.includes('admin') || r.includes('moder')
}

module.exports = {
  SUPPORT_CATEGORIES,
  THREAD_STATUSES,
  categoryLabel,
  ensureTables,
  getUserByEmail,
  isAdminRole,
}
