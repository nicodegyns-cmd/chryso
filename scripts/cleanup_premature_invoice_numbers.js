/**
 * Supprime les numéros de facture assignés avant l'export réel
 * (prestations sans PDF et pas encore Facturé/Payé).
 *
 * Usage:
 *   node scripts/cleanup_premature_invoice_numbers.js --dry-run
 *   node scripts/cleanup_premature_invoice_numbers.js
 */
const { getPool } = require('../services/db')
const { isInvoicedStatusClause } = require('../services/invoiceListQuery')

const dryRun = process.argv.includes('--dry-run')

async function main() {
  const pool = getPool()

  const toClean = await pool.query(`
    SELECT id, invoice_number, status, pdf_url, user_id, date
    FROM prestations
    WHERE invoice_number IS NOT NULL AND TRIM(invoice_number) != ''
      AND COALESCE(status, '') != 'Annulé'
      AND NOT ${isInvoicedStatusClause('prestations')}
      AND (pdf_url IS NULL OR TRIM(pdf_url) = '')
    ORDER BY invoice_number, id
  `)

  console.log('\n=== Nettoyage numéros de facture prématurés ===')
  console.log('Mode:', dryRun ? 'DRY-RUN' : 'APPLICATION')
  console.log('Prestations concernées:', toClean.rows.length)

  const byInv = new Map()
  for (const row of toClean.rows) {
    if (!byInv.has(row.invoice_number)) byInv.set(row.invoice_number, [])
    byInv.get(row.invoice_number).push(row)
  }

  for (const [inv, rows] of byInv) {
    console.log(`\n  ${inv} (${rows.length}x) — ex: id=${rows[0].id} status=${rows[0].status}`)
  }

  if (toClean.rows.length === 0) {
    console.log('\n✅ Rien à nettoyer.')
    return
  }

  if (dryRun) {
    console.log('\n[DRY-RUN] Exécuter sans --dry-run pour mettre invoice_number à NULL.')
    return
  }

  const result = await pool.query(`
    UPDATE prestations
    SET invoice_number = NULL,
        updated_at = NOW()
    WHERE invoice_number IS NOT NULL AND TRIM(invoice_number) != ''
      AND COALESCE(status, '') != 'Annulé'
      AND NOT ${isInvoicedStatusClause('prestations')}
      AND (pdf_url IS NULL OR TRIM(pdf_url) = '')
  `)

  console.log(`\n✅ ${result.rowCount} prestation(s) nettoyée(s).`)
  console.log('Les numéros seront réassignés uniquement lors du prochain export de facturation.')
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
