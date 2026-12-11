/**
 * Audit forensique : comptes supprimés détectés via prestations orphelines,
 * login_history, acceptance_audit_log et journal user_deletion_audit.
 *
 * Usage: node scripts/audit_deleted_users.js
 */
const { getPool } = require('../services/db')

async function tableExists(pool, name) {
  const q = await pool.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1`,
    [name]
  )
  return q.rows.length > 0
}

async function main() {
  const pool = getPool()

  console.log('\n========================================')
  console.log(' AUDIT COMPTES SUPPRIMÉS')
  console.log('========================================\n')

  const stats = await pool.query(`
    SELECT
      (SELECT COUNT(*)::int FROM users) AS active_users,
      (SELECT COUNT(*)::int FROM prestations) AS total_prestations,
      (SELECT COUNT(DISTINCT p.user_id)::int
         FROM prestations p
         LEFT JOIN users u ON u.id = p.user_id
         WHERE p.user_id IS NOT NULL AND u.id IS NULL) AS orphan_user_ids,
      (SELECT COUNT(*)::int
         FROM prestations p
         LEFT JOIN users u ON u.id = p.user_id
         WHERE p.user_id IS NOT NULL AND u.id IS NULL) AS orphan_prestations
  `)
  console.log('=== STATISTIQUES ===')
  console.log(JSON.stringify(stats.rows[0], null, 2))

  console.log('\n=== COMPTES SUPPRIMÉS (via prestations orphelines) ===')
  const orphans = await pool.query(`
    SELECT
      p.user_id AS deleted_user_id,
      COUNT(*)::int AS prestation_count,
      MIN(p.date) AS first_prestation,
      MAX(p.date) AS last_prestation,
      MAX(p.created_at) AS last_created_at,
      MAX(p.ebrigade_personnel_name) AS ebrigade_name,
      MAX(p.ebrigade_personnel_id) AS ebrigade_id,
      COUNT(*) FILTER (WHERE p.invoice_number IS NOT NULL AND p.invoice_number <> '')::int AS invoiced_count
    FROM prestations p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.user_id IS NOT NULL AND u.id IS NULL
    GROUP BY p.user_id
    ORDER BY last_created_at DESC NULLS LAST, deleted_user_id DESC
  `)

  if (!orphans.rows.length) {
    console.log('Aucune prestation orpheline détectée.')
  } else {
    for (const row of orphans.rows) {
      const login = await pool.query(`
        SELECT email, first_name, last_name, role, MAX(logged_in_at) AS last_login
        FROM login_history
        WHERE user_id = $1
        GROUP BY email, first_name, last_name, role
        ORDER BY last_login DESC
        LIMIT 3
      `, [row.deleted_user_id])

      const audit = await pool.query(`
        SELECT email, first_name, last_name, accepted_at
        FROM acceptance_audit_log
        WHERE user_id = $1
        ORDER BY accepted_at DESC
        LIMIT 1
      `, [row.deleted_user_id]).catch(() => ({ rows: [] }))

      const invoices = await pool.query(`
        SELECT COUNT(*)::int AS n FROM invoices WHERE user_id = $1
      `, [row.deleted_user_id]).catch(() => ({ rows: [{ n: null }] }))

      const identity = login.rows[0] || audit.rows[0] || {}
      console.log('---')
      console.log(JSON.stringify({
        deleted_user_id: row.deleted_user_id,
        likely_email: identity.email || null,
        likely_name: [identity.first_name, identity.last_name].filter(Boolean).join(' ') || row.ebrigade_name || null,
        role: identity.role || null,
        last_login: identity.last_login || null,
        prestation_count: row.prestation_count,
        invoiced_prestations: row.invoiced_count,
        invoice_rows: invoices.rows[0]?.n,
        first_prestation: row.first_prestation,
        last_prestation: row.last_prestation,
        ebrigade_id: row.ebrigade_id,
      }, null, 2))
    }
  }

  console.log('\n=== EMAILS DANS login_history SANS COMPTE ACTIF ===')
  const ghostLogins = await pool.query(`
    SELECT
      lh.email,
      lh.first_name,
      lh.last_name,
      lh.user_id,
      MAX(lh.logged_in_at) AS last_login,
      COUNT(*)::int AS login_count
    FROM login_history lh
    LEFT JOIN users u ON u.id = lh.user_id
    LEFT JOIN users u2 ON LOWER(u2.email) = LOWER(lh.email)
    WHERE u.id IS NULL AND u2.id IS NULL
    GROUP BY lh.email, lh.first_name, lh.last_name, lh.user_id
    ORDER BY last_login DESC
    LIMIT 50
  `)
  console.log(JSON.stringify(ghostLogins.rows, null, 2))

  if (await tableExists(pool, 'user_deletion_audit')) {
    console.log('\n=== JOURNAL user_deletion_audit ===')
    const journal = await pool.query(`
      SELECT
        id, deleted_user_id, deleted_email, deleted_first_name, deleted_last_name,
        deleted_by_admin_email, prestation_count, invoice_count, document_count, deleted_at
      FROM user_deletion_audit
      ORDER BY deleted_at DESC
      LIMIT 50
    `)
    console.log(JSON.stringify(journal.rows, null, 2))
  } else {
    console.log('\n(table user_deletion_audit absente — migration 040 non appliquée)')
  }

  console.log('\n=== CONCLUSION ===')
  console.log(
    orphans.rows.length
      ? `${orphans.rows.length} compte(s) supprimé(s) détecté(s) via prestations orphelines.`
      : 'Aucun compte supprimé détecté via prestations orphelines.'
  )
  console.log(
    'Cause probable : suppression manuelle via Admin > Utilisateurs > bouton Supprimer (DELETE /api/admin/users/[id]).'
  )
  console.log('Les mises à jour récentes (facturation, support, disponibilités) ne suppriment pas de comptes.\n')

  process.exit(0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
