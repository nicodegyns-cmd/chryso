/**
 * Teste l'API factures utilisateur + fallback disque (comme en prod).
 *
 * Usage:
 *   node scripts/test_user_invoices_api.js alonso.ludo@hotmail.com
 */
const { getPool } = require('../services/db')
const { buildInvoiceListSql } = require('../services/invoiceListQuery')
const { findDiskOrphanInvoices, getExportsDir } = require('../services/userInvoiceDiskFallback')

const email = process.argv[2] || 'alonso.ludo@hotmail.com'

async function main() {
  console.log('\n=== Test API user/invoices ===')
  console.log('cwd:', process.cwd())
  console.log('exportsDir:', getExportsDir())

  const pool = getPool()
  const userRes = await pool.query(
    'SELECT id, email, first_name, last_name, company FROM users WHERE LOWER(email) = $1 LIMIT 1',
    [email.toLowerCase()]
  )

  if (!userRes.rows.length) {
    console.log('Utilisateur introuvable:', email)
    process.exit(1)
  }

  const user = userRes.rows[0]
  console.log('User:', user.id, user.first_name, user.last_name, '| company:', user.company)

  const { sql, params } = buildInvoiceListSql({ userId: user.id })
  const dbRows = (await pool.query(sql, params)).rows || []
  const existingNumbers = new Set(dbRows.map((r) => r.invoice_number).filter(Boolean))
  const diskRows = findDiskOrphanInvoices(user, existingNumbers)

  console.log('\nDB rows:', dbRows.length)
  dbRows.forEach((r) => console.log('  DB', r.invoice_number, r.pdf_url ? 'pdf' : 'no-pdf'))

  console.log('\nDisk orphans:', diskRows.length)
  diskRows.forEach((r) => console.log('  DISK', r.invoice_number, r.pdf_url))

  const total = [...dbRows, ...diskRows]
  console.log('\nTOTAL API would return:', total.length)
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
