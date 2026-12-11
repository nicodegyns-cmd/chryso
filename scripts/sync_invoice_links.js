/**
 * Synchronise invoice_number + pdf_url entre prestations d'une même facture.
 * Corrige les cas où une prestation a le numéro mais pas le PDF (ou l'inverse).
 *
 * Usage:
 *   node scripts/sync_invoice_links.js --dry-run
 *   node scripts/sync_invoice_links.js
 */
const { getPool } = require('../services/db')

const dryRun = process.argv.includes('--dry-run')

async function main() {
  const pool = getPool()

  console.log('\n=== Sync liens facture (invoice_number ↔ pdf_url) ===')
  console.log('Mode:', dryRun ? 'DRY-RUN' : 'APPLICATION\n')

  // 1. Propager pdf_url manquant vers toutes les prestations du même numéro
  const missingPdf = await pool.query(`
    SELECT p.invoice_number, COUNT(*)::int AS cnt
    FROM prestations p
    WHERE p.invoice_number IS NOT NULL AND TRIM(p.invoice_number) != ''
      AND COALESCE(p.status, '') != 'Annulé'
      AND (p.pdf_url IS NULL OR TRIM(p.pdf_url) = '')
      AND EXISTS (
        SELECT 1 FROM prestations p2
        WHERE p2.invoice_number = p.invoice_number
          AND p2.pdf_url IS NOT NULL AND TRIM(p2.pdf_url) != ''
      )
    GROUP BY p.invoice_number
    ORDER BY p.invoice_number
  `)

  console.log(`Factures avec prestations sans PDF (PDF existe ailleurs): ${missingPdf.rows.length}`)

  let pdfFixed = 0
  for (const row of missingPdf.rows) {
    const best = await pool.query(
      `SELECT MAX(pdf_url) AS pdf_url
       FROM prestations
       WHERE invoice_number = $1 AND pdf_url IS NOT NULL AND TRIM(pdf_url) != ''`,
      [row.invoice_number]
    )
    const pdfUrl = best.rows[0]?.pdf_url
    if (!pdfUrl) continue

    if (dryRun) {
      console.log(`  (dry-run) ${row.invoice_number}: pdf_url → ${row.cnt} prestation(s)`)
    } else {
      const upd = await pool.query(
        `UPDATE prestations
         SET pdf_url = $1, updated_at = NOW()
         WHERE invoice_number = $2
           AND (pdf_url IS NULL OR TRIM(pdf_url) = '')
           AND COALESCE(status, '') != 'Annulé'`,
        [pdfUrl, row.invoice_number]
      )
      pdfFixed += upd.rowCount || 0
      console.log(`  ✓ ${row.invoice_number}: ${upd.rowCount} prestation(s) liée(s)`)
    }
  }

  // 2. Propager invoice_number manquant quand pdf_url identique
  const missingNum = await pool.query(`
    SELECT p.pdf_url, COUNT(*)::int AS cnt
    FROM prestations p
    WHERE p.pdf_url IS NOT NULL AND TRIM(p.pdf_url) != ''
      AND COALESCE(p.status, '') != 'Annulé'
      AND (p.invoice_number IS NULL OR TRIM(p.invoice_number) = '')
      AND EXISTS (
        SELECT 1 FROM prestations p2
        WHERE p2.pdf_url = p.pdf_url
          AND p2.invoice_number IS NOT NULL AND TRIM(p2.invoice_number) != ''
      )
    GROUP BY p.pdf_url
  `)

  console.log(`\nPDF partagés sans numéro de facture: ${missingNum.rows.length}`)

  let numFixed = 0
  for (const row of missingNum.rows) {
    const inv = await pool.query(
      `SELECT MAX(invoice_number) AS invoice_number
       FROM prestations
       WHERE pdf_url = $1 AND invoice_number IS NOT NULL AND TRIM(invoice_number) != ''`,
      [row.pdf_url]
    )
    const invoiceNumber = inv.rows[0]?.invoice_number
    if (!invoiceNumber) continue

    if (dryRun) {
      console.log(`  (dry-run) ${invoiceNumber}: numéro → ${row.cnt} prestation(s)`)
    } else {
      const upd = await pool.query(
        `UPDATE prestations
         SET invoice_number = $1, updated_at = NOW()
         WHERE pdf_url = $2
           AND (invoice_number IS NULL OR TRIM(invoice_number) = '')
           AND COALESCE(status, '') != 'Annulé'`,
        [invoiceNumber, row.pdf_url]
      )
      numFixed += upd.rowCount || 0
    }
  }

  // 3. Diagnostic: numéros en base absents de l'API (sans pdf nulle part)
  const noPdfAnywhere = await pool.query(`
    SELECT invoice_number, COUNT(*)::int AS cnt, MIN(user_id) AS user_id
    FROM prestations
    WHERE invoice_number IS NOT NULL AND TRIM(invoice_number) != ''
      AND COALESCE(status, '') != 'Annulé'
    GROUP BY invoice_number
    HAVING MAX(CASE WHEN pdf_url IS NOT NULL AND TRIM(pdf_url) != '' THEN 1 ELSE 0 END) = 0
    ORDER BY invoice_number
  `)

  console.log(`\n⚠️  Factures SANS PDF (numéro en base uniquement): ${noPdfAnywhere.rows.length}`)
  noPdfAnywhere.rows.slice(0, 20).forEach((r) => {
    console.log(`  ${r.invoice_number} (${r.cnt} prestation(s), user_id=${r.user_id})`)
  })
  if (noPdfAnywhere.rows.length > 20) {
    console.log(`  ... et ${noPdfAnywhere.rows.length - 20} autres`)
  }

  console.log('\n--- Résumé ---')
  if (!dryRun) {
    console.log(`PDF propagés     : ${pdfFixed}`)
    console.log(`Numéros propagés : ${numFixed}`)
  }
  console.log(`Sans PDF du tout : ${noPdfAnywhere.rows.length} (→ repair_gaps_only.js ou régénérer PDF)`)
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
