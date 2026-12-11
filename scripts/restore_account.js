/**
 * Restaure un compte supprimé : recréation si absent + rattachement prestations/historique.
 *
 * Usage:
 *   node scripts/restore_account.js --old-user=458 --email=soufianeeb10@gmail.com --first-name=Soufiane --last-name="El Bachrioui" --role=MED --apply
 */
const bcrypt = require('bcryptjs')
const crypto = require('crypto')
const { getPool } = require('../services/db')

const args = process.argv.slice(2)
const apply = args.includes('--apply')
const getArg = (name) => {
  const hit = args.find(a => a.startsWith(`--${name}=`))
  return hit ? hit.split('=').slice(1).join('=').trim() : null
}

const oldUserId = Number(getArg('old-user'))
const email = (getArg('email') || '').toLowerCase()
const firstName = getArg('first-name')
const lastName = getArg('last-name')
const role = getArg('role') || 'MED'

if (!Number.isFinite(oldUserId) || !email) {
  console.error('Usage: node scripts/restore_account.js --old-user=458 --email=x@y.com [--first-name=] [--last-name=] [--role=MED] [--apply]')
  process.exit(1)
}

function generatePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$'
  let out = ''
  for (let i = 0; i < 12; i++) out += chars.charAt(Math.floor(Math.random() * chars.length))
  return out
}

async function fetchIdentity(pool) {
  const login = await pool.query(`
    SELECT email, first_name, last_name, role
    FROM login_history
    WHERE user_id = $1 OR LOWER(email) = LOWER($2)
    ORDER BY logged_in_at DESC
    LIMIT 1
  `, [oldUserId, email])

  const audit = await pool.query(`
    SELECT email, first_name, last_name
    FROM acceptance_audit_log
    WHERE user_id = $1 OR LOWER(email) = LOWER($2)
    ORDER BY accepted_at DESC
    LIMIT 1
  `, [oldUserId, email]).catch(() => ({ rows: [] }))

  const row = login.rows[0] || audit.rows[0] || {}
  return {
    email: row.email || email,
    firstName: firstName || row.first_name || null,
    lastName: lastName || row.last_name || null,
    role: role || row.role || 'MED',
  }
}

async function main() {
  const pool = getPool()
  const identity = await fetchIdentity(pool)

  console.log('\n=== RESTAURATION COMPTE ===')
  console.log('Ancien user_id:', oldUserId)
  console.log('Email:', identity.email)
  console.log('Nom:', identity.firstName, identity.lastName)
  console.log('Rôle:', identity.role)
  console.log('Mode:', apply ? 'APPLICATION' : 'APERÇU')

  const existing = await pool.query(
    'SELECT id, email, first_name, last_name, role, is_active, onboarding_status FROM users WHERE LOWER(email) = LOWER($1)',
    [identity.email]
  )
  let user = existing.rows[0]

  const orphanPrest = await pool.query(`
    SELECT COUNT(*)::int AS n FROM prestations p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.user_id = $1 AND u.id IS NULL
  `, [oldUserId])

  console.log('Prestations orphelines:', orphanPrest.rows[0]?.n || 0)

  if (user) {
    console.log('Compte existant: #' + user.id, user.email, `(${user.onboarding_status})`)
  } else {
    console.log('Compte absent — sera recréé')
  }

  if (!apply) {
    console.log('\n→ Relancer avec --apply pour exécuter')
    process.exit(0)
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
      RETURNING id, email, first_name, last_name, role, is_active, onboarding_status
    `, [
      identity.email,
      identity.role,
      identity.firstName,
      identity.lastName,
      passwordHash,
    ])
    user = ins.rows[0]
    console.log('\n✅ Compte recréé: #' + user.id)
    console.log('   Mot de passe temporaire:', tempPassword)
    console.log('   → L\'utilisateur devra le changer à la première connexion')
  } else if (user.is_active == 0 || user.onboarding_status !== 'active') {
    await pool.query(`
      UPDATE users SET is_active = 1, onboarding_status = 'active', updated_at = NOW()
      WHERE id = $1
    `, [user.id])
    console.log('\n✅ Compte réactivé: #' + user.id)
  }

  const updPrest = await pool.query(`
    UPDATE prestations SET user_id = $1, updated_at = CURRENT_TIMESTAMP
    WHERE user_id = $2
    RETURNING id
  `, [user.id, oldUserId])
  if (updPrest.rows.length) {
    console.log('✅ Prestations rattachées:', updPrest.rows.map(r => r.id).join(', '))
  }

  for (const table of ['invoices', 'login_history', 'reminder_logs', 'documents']) {
    try {
      const upd = await pool.query(
        `UPDATE ${table} SET user_id = $1 WHERE user_id = $2 RETURNING id`,
        [user.id, oldUserId]
      )
      if (upd.rows.length) console.log(`✅ ${table}: ${upd.rows.length} enregistrement(s)`)
    } catch (_) {}
  }

  console.log('\n✅ Restauration terminée pour', identity.email, '(#' + user.id + ')')
  if (tempPassword) {
    console.log('\nIMPORTANT — communiquez ce mot de passe à l\'utilisateur:')
    console.log('  Email   :', identity.email)
    console.log('  Password:', tempPassword)
  }
  process.exit(0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
