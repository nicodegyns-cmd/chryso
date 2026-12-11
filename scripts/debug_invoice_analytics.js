/** Smoke: disk invoices for nico should expose analytic_name */
const { getPool } = require('../services/db')
const { buildUserInvoiceList } = require('../services/buildUserInvoiceList')

async function main() {
  const pool = getPool()
  const u = await pool.query(
    `SELECT id, email, first_name, last_name, company FROM users WHERE LOWER(email)='nicodegyns@gmail.com' LIMIT 1`
  )
  const user = u.rows[0]
  const list = await buildUserInvoiceList(pool, user)
  console.log(JSON.stringify(list.slice(0, 8).map((inv) => ({
    invoice_number: inv.invoice_number,
    analytic_name: inv.analytic_name,
    source: inv.source,
  })), null, 2))
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
