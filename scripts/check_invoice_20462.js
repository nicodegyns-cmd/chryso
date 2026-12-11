const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()
  const num = process.argv[2] || '2026-20462'

  const prestations = await pool.query(
    `SELECT id, user_id, analytic_id, status, invoice_number, pdf_url, date, created_at, updated_at
     FROM prestations
     WHERE invoice_number = $1 OR invoice_number ILIKE $2
     ORDER BY id`,
    [num, `%${num}%`]
  )
  console.log('\n=== Prestations avec ce numéro ===')
  console.log(JSON.stringify(prestations.rows, null, 2))

  const like = await pool.query(
    `SELECT id, invoice_number, status, pdf_url
     FROM prestations
     WHERE invoice_number LIKE '2026-204%'
     ORDER BY invoice_number, id
     LIMIT 30`
  )
  console.log('\n=== Numéros proches 2026-204* ===')
  console.log(JSON.stringify(like.rows, null, 2))

  const inApi = await pool.query(
    `SELECT
        MIN(p.id) AS id,
        ARRAY_AGG(p.id ORDER BY p.id) AS prestation_ids,
        p.invoice_number,
        MAX(p.pdf_url) AS pdf_url,
        MAX(p.status) AS status
      FROM prestations p
      WHERE (
        (p.pdf_url IS NOT NULL AND p.pdf_url != '')
        OR (
          p.status IN ('Facturé', 'Payé')
          AND p.invoice_number IS NOT NULL
          AND TRIM(p.invoice_number) != ''
        )
      )
      AND p.invoice_number = $1
      GROUP BY p.invoice_number, p.pdf_url`,
    [num]
  )
  console.log('\n=== Résultat API /api/admin/invoices ===')
  console.log(JSON.stringify(inApi.rows, null, 2))

  const factureSansNum = await pool.query(
    `SELECT COUNT(*) AS cnt FROM prestations
     WHERE status = 'Facturé' AND (invoice_number IS NULL OR TRIM(invoice_number) = '')`
  )
  console.log('\n=== Facturé sans numéro ===', factureSansNum.rows[0])

  process.exit(0)
}

main().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
