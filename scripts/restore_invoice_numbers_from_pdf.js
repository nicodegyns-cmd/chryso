/**
 * Restaure invoice_number depuis le nom de fichier dans pdf_url
 * (prestations exportées dont le numéro a été effacé par erreur).
 *
 * Usage:
 *   node scripts/restore_invoice_numbers_from_pdf.js --dry-run
 *   node scripts/restore_invoice_numbers_from_pdf.js
 *   node scripts/restore_invoice_numbers_from_pdf.js --email=ludovic@example.com
 */
const { getPool } = require('../services/db')

const dryRun = process.argv.includes('--dry-run')
const emailArg = process.argv.find((a) => a.startsWith('--email='))
const emailFilter = emailArg ? emailArg.replace('--email=', '').trim().toLowerCase() : null

async function main() {
  const pool = getPool()

  let userClause = ''
  const params = []
  if (emailFilter) {
    params.push(emailFilter)
    userClause = ` AND LOWER(u.email) = $${params.length}`
  }

  const rows = await pool.query(
    `
    SELECT
      p.id,
      p.user_id,
      p.invoice_number,
      p.pdf_url,
      p.status,
      u.email,
      (regexp_match(p.pdf_url, 'facture-([0-9]{4}-[0-9]+)'))[1] AS num_from_pdf
    FROM prestations p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.pdf_url IS NOT NULL AND TRIM(p.pdf_url) != ''
      AND p.pdf_url ~ 'facture-[0-9]{4}-[0-9]+'
      ${userClause}
      AND (
        p.invoice_number IS NULL
        OR TRIM(p.invoice_number) = ''
        OR TRIM(p.invoice_number) != (regexp_match(p.pdf_url, 'facture-([0-9]{4}-[0-9]+)'))[1]
      )
    ORDER BY p.id
    `,
    params
  )

  console.log('\n=== Restauration invoice_number depuis pdf_url ===')
  console.log('Mode:', dryRun ? 'DRY-RUN' : 'APPLICATION')
  console.log('Prestations concernées:', rows.rows.length)

  const byUser = new Map()
  for (const row of rows.rows) {
    const key = row.email || `user_${row.user_id}`
    if (!byUser.has(key)) byUser.set(key, [])
    byUser.get(key).push(row)
  }

  for (const [email, list] of byUser) {
    console.log(`\n${email} (${list.length})`)
    for (const row of list.slice(0, 15)) {
      console.log(
        `  #${row.id} ${row.num_from_pdf} (était: ${row.invoice_number || '—'}) status=${row.status}`
      )
    }
    if (list.length > 15) console.log(`  ... +${list.length - 15} autres`)
  }

  if (rows.rows.length === 0) {
    console.log('\n✅ Rien à restaurer.')
    return
  }

  if (dryRun) {
    console.log('\n[DRY-RUN] Exécuter sans --dry-run pour appliquer.')
    return
  }

  let updatedCount = 0
  for (const row of rows.rows) {
    if (!row.num_from_pdf) continue
    const res = await pool.query(
      `UPDATE prestations SET invoice_number = $1, updated_at = NOW() WHERE id = $2`,
      [row.num_from_pdf, row.id]
    )
    updatedCount += res.rowCount || 0
  }

  console.log(`\n✅ ${updatedCount} prestation(s) restaurée(s).`)
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
