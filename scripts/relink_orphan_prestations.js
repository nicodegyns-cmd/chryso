/**
 * Rattacher des prestations orphelines à un utilisateur (ex-compte supprimé)
 * Usage:
 *   node scripts/relink_orphan_prestations.js --from-user=417 --to-email=baptiste@exemple.com
 *   node scripts/relink_orphan_prestations.js --from-user=417 --to-email=baptiste@exemple.com --dry-run
 */
const { getPool } = require('../services/db')

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const fromArg = args.find(a => a.startsWith('--from-user='))
const toArg = args.find(a => a.startsWith('--to-email='))

const fromUserId = fromArg ? Number(fromArg.split('=')[1]) : null
const toEmail = toArg ? toArg.split('=')[1].trim() : null

if (!Number.isFinite(fromUserId) || !toEmail) {
  console.error('Usage: node scripts/relink_orphan_prestations.js --from-user=417 --to-email=email@exemple.com [--dry-run]')
  process.exit(1)
}

async function main() {
  const pool = getPool()

  const uQ = await pool.query(
    'SELECT id, email, first_name, last_name, role FROM users WHERE LOWER(email) = LOWER($1)',
    [toEmail]
  )
  if (!uQ.rows[0]) {
    console.error('Utilisateur introuvable pour email:', toEmail)
    console.error('→ Recréez le compte via Admin > Utilisateurs, puis relancez cette commande.')
    process.exit(1)
  }
  const target = uQ.rows[0]

  const orphans = await pool.query(`
    SELECT p.id, p.date, p.status, p.ebrigade_activity_name
    FROM prestations p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.user_id = $1 AND u.id IS NULL
    ORDER BY p.id
  `, [fromUserId])

  console.log('\nCible:', target.id, target.email, `${target.first_name || ''} ${target.last_name || ''}`.trim())
  console.log('Prestations orphelines à rattacher:', orphans.rows.length)
  orphans.rows.forEach(r => console.log(' -', r.id, r.date?.toISOString?.()?.slice(0, 10), r.status, r.ebrigade_activity_name || ''))

  if (!orphans.rows.length) {
    console.log('Rien à faire.')
    process.exit(0)
  }

  if (dryRun) {
    console.log('\nDRY-RUN — aucune modification')
    process.exit(0)
  }

  const upd = await pool.query(`
    UPDATE prestations
    SET user_id = $1, updated_at = CURRENT_TIMESTAMP
    WHERE user_id = $2
      AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = prestations.user_id)
    RETURNING id
  `, [target.id, fromUserId])

  console.log('\n✅ Prestations corrigées:', upd.rows.map(r => r.id).join(', '))
  process.exit(0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
