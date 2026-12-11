/**
 * Retrouver les traces d'un utilisateur supprimé
 * Usage: node scripts/find_deleted_user.js duchatel
 *        node scripts/find_deleted_user.js "baptiste duchatel"
 */
const { getPool } = require('../services/db')

const terms = process.argv.slice(2)
if (!terms.length) {
  console.error('Usage: node scripts/find_deleted_user.js <nom ou email>')
  process.exit(1)
}

const pattern = `%${terms.join('%')}%`

async function main() {
  const pool = getPool()

  console.log('\n=== RECHERCHE UTILISATEURS ACTIFS ===')
  const users = await pool.query(`
    SELECT id, email, first_name, last_name, role, liaison_ebrigade_id, is_active, onboarding_status
    FROM users
    WHERE LOWER(email) LIKE LOWER($1)
       OR LOWER(first_name) LIKE LOWER($1)
       OR LOWER(last_name) LIKE LOWER($1)
       OR LOWER(CONCAT(first_name, ' ', last_name)) LIKE LOWER($1)
    ORDER BY id
  `, [pattern])
  console.log(JSON.stringify(users.rows, null, 2))

  console.log('\n=== AUDIT ACCEPTATIONS (email / nom) ===')
  try {
    const audit = await pool.query(`
      SELECT user_id, email, first_name, last_name, accepted_at
      FROM acceptance_audit_log
      WHERE LOWER(email) LIKE LOWER($1)
         OR LOWER(first_name) LIKE LOWER($1)
         OR LOWER(last_name) LIKE LOWER($1)
         OR LOWER(CONCAT(first_name, ' ', last_name)) LIKE LOWER($1)
      ORDER BY accepted_at DESC
      LIMIT 20
    `, [pattern])
    console.log(JSON.stringify(audit.rows, null, 2))
  } catch (e) {
    console.log('(table audit non disponible)', e.message)
  }

  console.log('\n=== PRESTATIONS ORPHELINES user_id=417 ===')
  const orphan417 = await pool.query(`
    SELECT p.id, p.user_id, p.date, p.status, p.ebrigade_activity_name,
           p.ebrigade_personnel_id, p.ebrigade_personnel_name, p.comments, p.created_at
    FROM prestations p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.user_id = 417 AND u.id IS NULL
    ORDER BY p.id
  `)
  console.log(JSON.stringify(orphan417.rows, null, 2))

  console.log('\n=== PRESTATIONS (ebrigade_personnel_name / comments) ===')
  const byName = await pool.query(`
    SELECT p.id, p.user_id, p.date, p.status, u.email,
           p.ebrigade_personnel_id, p.ebrigade_personnel_name, p.comments
    FROM prestations p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE LOWER(p.ebrigade_personnel_name) LIKE LOWER($1)
       OR LOWER(p.comments) LIKE LOWER($1)
    ORDER BY p.date DESC
    LIMIT 30
  `, [pattern])
  console.log(JSON.stringify(byName.rows, null, 2))

  console.log('\n=== PRESTATIONS LIÉES user_id=417 (avec ou sans user) ===')
  const all417 = await pool.query(`
    SELECT p.id, p.date, p.status, p.ebrigade_activity_name, u.email, u.first_name, u.last_name
    FROM prestations p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.user_id = 417
    ORDER BY p.id
  `)
  console.log(JSON.stringify(all417.rows, null, 2))

  console.log('\n=== DOCUMENTS / RIB (nom fichier) ===')
  try {
    const docs = await pool.query(`
      SELECT d.id, d.user_id, d.name, d.type, u.email, u.first_name, u.last_name
      FROM documents d
      LEFT JOIN users u ON u.id = d.user_id
      WHERE LOWER(d.name) LIKE LOWER($1)
      ORDER BY d.id DESC
      LIMIT 20
    `, [pattern])
    console.log(JSON.stringify(docs.rows, null, 2))
  } catch (e) {
    console.log('(skip documents)', e.message)
  }

  process.exit(0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
