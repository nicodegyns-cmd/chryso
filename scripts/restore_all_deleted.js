/**
 * Restaure tous les comptes supprimés pas encore actifs.
 * Usage: node scripts/restore_all_deleted.js [--apply]
 */
const { getPool } = require('../services/db')
const bcrypt = require('bcryptjs')

const apply = process.argv.includes('--apply')

const MANUAL = [
  { oldUserId: 417, email: 'baptisteduchatel@gmail.com', firstName: 'Baptiste', lastName: 'Duchatel', role: 'INFI' },
  { oldUserId: 327, email: 'gkisaku@gmail.com', firstName: 'guy', lastName: 'kisaku', role: 'MED' },
  { oldUserId: 370, email: 'pascaline.messomo@gmail.com', firstName: 'pascaline', lastName: 'messomo', role: 'MED' },
]

function generatePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$'
  let out = ''
  for (let i = 0; i < 12; i++) out += chars.charAt(Math.floor(Math.random() * chars.length))
  return out
}

async function fetchIdentity(pool, oldUserId, email) {
  const login = await pool.query(`
    SELECT email, first_name, last_name, role
    FROM login_history WHERE user_id = $1 OR LOWER(email) = LOWER($2)
    ORDER BY logged_in_at DESC LIMIT 1
  `, [oldUserId, email])
  const audit = await pool.query(`
    SELECT email, first_name, last_name FROM acceptance_audit_log
    WHERE user_id = $1 OR LOWER(email) = LOWER($2)
    ORDER BY accepted_at DESC LIMIT 1
  `, [oldUserId, email]).catch(() => ({ rows: [] }))
  return login.rows[0] || audit.rows[0] || {}
}

async function restoreOne(pool, spec) {
  const identity = await fetchIdentity(pool, spec.oldUserId, spec.email)
  const email = (identity.email || spec.email).toLowerCase()
  const firstName = spec.firstName || identity.first_name
  const lastName = spec.lastName || identity.last_name
  const role = spec.role || identity.role || 'INFI'

  const existing = await pool.query(
    'SELECT id, email, is_active, onboarding_status FROM users WHERE LOWER(email) = LOWER($1)',
    [email]
  )
  let user = existing.rows[0]

  const orphanPrest = await pool.query(`
    SELECT COUNT(*)::int AS n FROM prestations p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.user_id = $1 AND u.id IS NULL
  `, [spec.oldUserId])

  const result = {
    email,
    oldUserId: spec.oldUserId,
    orphanPrestations: orphanPrest.rows[0]?.n || 0,
    action: null,
    newUserId: user?.id || null,
    tempPassword: null,
  }

  if (!apply) {
    result.action = user ? 'relier_prestations' : 'recréer_compte'
    return result
  }

  let tempPassword = null
  if (!user) {
    tempPassword = generatePassword()
    const passwordHash = await bcrypt.hash(tempPassword, 10)
    const ins = await pool.query(`
      INSERT INTO users (
        email, role, first_name, last_name, password_hash,
        must_complete_profile, accepted_cgu, accepted_privacy,
        is_active, onboarding_status
      ) VALUES ($1,$2,$3,$4,$5,true,true,true,1,'active')
      RETURNING id, email
    `, [email, role, firstName, lastName, passwordHash])
    user = ins.rows[0]
    result.action = 'compte_recréé'
    result.tempPassword = tempPassword
  } else {
    await pool.query(`
      UPDATE users SET is_active = 1, onboarding_status = 'active', updated_at = NOW()
      WHERE id = $1 AND (is_active = 0 OR onboarding_status <> 'active')
    `, [user.id])
    result.action = user ? 'compte_existant_réactivé' : 'compte_existant'
  }

  result.newUserId = user.id

  const updPrest = await pool.query(`
    UPDATE prestations SET user_id = $1, updated_at = CURRENT_TIMESTAMP
    WHERE user_id = $2 RETURNING id
  `, [user.id, spec.oldUserId])
  result.prestationsLinked = updPrest.rows.map(r => r.id)

  for (const table of ['invoices', 'login_history', 'reminder_logs', 'documents']) {
    try {
      const upd = await pool.query(
        `UPDATE ${table} SET user_id = $1 WHERE user_id = $2 RETURNING id`,
        [user.id, spec.oldUserId]
      )
      if (upd.rows.length) result[`${table}_updated`] = upd.rows.length
    } catch (_) {}
  }

  return result
}

async function main() {
  const pool = getPool()

  // Comptes fantômes login_history sans user actif
  const ghosts = await pool.query(`
    SELECT lh.email, lh.first_name, lh.last_name, lh.user_id, lh.role, MAX(lh.logged_in_at) AS last_login
    FROM login_history lh
    LEFT JOIN users u ON u.id = lh.user_id
    LEFT JOIN users u2 ON LOWER(u2.email) = LOWER(lh.email)
    WHERE u.id IS NULL AND u2.id IS NULL
    GROUP BY lh.email, lh.first_name, lh.last_name, lh.user_id, lh.role
    ORDER BY last_login DESC
  `)

  const todo = [...MANUAL]
  for (const g of ghosts.rows) {
    if (todo.some(t => t.oldUserId === Number(g.user_id) || t.email.toLowerCase() === g.email.toLowerCase())) continue
    todo.push({
      oldUserId: Number(g.user_id),
      email: g.email,
      firstName: g.first_name,
      lastName: g.last_name,
      role: g.role || 'INFI',
    })
  }

  console.log('\n=== RESTAURATION COMPTES SUPPRIMÉS ===')
  console.log('Mode:', apply ? 'APPLICATION' : 'APERÇU')
  console.log('Comptes à traiter:', todo.length, '\n')

  const passwords = []
  for (const spec of todo) {
    const r = await restoreOne(pool, spec)
    console.log(JSON.stringify(r, null, 2))
    if (r.tempPassword) passwords.push({ email: r.email, password: r.tempPassword })
  }

  if (apply && passwords.length) {
    console.log('\n=== MOTS DE PASSE TEMPORAIRES ===')
    for (const p of passwords) {
      console.log(`  ${p.email}  →  ${p.password}`)
    }
  }

  if (!apply) {
    console.log('\n→ Relancer avec --apply pour exécuter')
  }

  process.exit(0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
