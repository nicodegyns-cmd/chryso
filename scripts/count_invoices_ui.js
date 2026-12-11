/**
 * Compte les factures comme l'onglet Factures (/api/admin/invoices).
 *
 * Usage: node scripts/count_invoices_ui.js
 */
const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()

  const ui = await pool.query(`
    SELECT COUNT(*)::int AS lignes_ui
    FROM (
      SELECT invoice_number
      FROM prestations
      WHERE COALESCE(status, '') != 'Annulé'
        AND invoice_number IS NOT NULL
        AND TRIM(invoice_number) != ''
      GROUP BY invoice_number
    ) t
  `)

  const nums = await pool.query(`
    SELECT COUNT(DISTINCT invoice_number)::int AS nums
    FROM prestations
    WHERE invoice_number IS NOT NULL AND TRIM(invoice_number) != ''
  `)

  const withPdf = await pool.query(`
    SELECT COUNT(*)::int AS avec_pdf
    FROM (
      SELECT invoice_number
      FROM prestations
      WHERE COALESCE(status, '') != 'Annulé'
        AND invoice_number IS NOT NULL AND TRIM(invoice_number) != ''
      GROUP BY invoice_number
      HAVING MAX(CASE WHEN pdf_url IS NOT NULL AND TRIM(pdf_url) != '' THEN 1 ELSE 0 END) = 1
    ) t
  `)

  const sansPdf = await pool.query(`
    SELECT COUNT(*)::int AS sans_pdf
    FROM (
      SELECT invoice_number
      FROM prestations
      WHERE COALESCE(status, '') != 'Annulé'
        AND invoice_number IS NOT NULL AND TRIM(invoice_number) != ''
      GROUP BY invoice_number
      HAVING MAX(CASE WHEN pdf_url IS NOT NULL AND TRIM(pdf_url) != '' THEN 1 ELSE 0 END) = 0
    ) t
  `)

  console.log('--- Comptage factures (comme API /admin/invoices) ---')
  console.log('Lignes interface (API):', ui.rows[0].lignes_ui)
  console.log('  dont avec PDF:', withPdf.rows[0].avec_pdf)
  console.log('  dont sans PDF (Facturé/Payé):', sansPdf.rows[0].sans_pdf)
  console.log('Numéros de facture distincts:', nums.rows[0].nums)
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
