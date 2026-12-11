// Factures d'un prestataire — base + legacy prestations + archives PDF disque
const { getPool } = require('../../../services/db')
const { buildUserInvoiceList } = require('../../../services/buildUserInvoiceList')
const { enrichInvoicesWithAmounts } = require('../../../services/invoiceAmountEnricher')
const { getExportsDir } = require('../../../services/exportsPath')

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const pool = getPool()
    const email = (req.query.email || '').toString().trim().toLowerCase()
    if (!email) {
      return res.status(400).json({ error: 'email requis' })
    }

    const userRes = await pool.query(
      'SELECT id, email, first_name, last_name, company FROM users WHERE LOWER(email) = $1 LIMIT 1',
      [email]
    )
    if (!userRes.rows.length) {
      return res.status(200).json({ invoices: [] })
    }

    const user = userRes.rows[0]
    const invoices = await buildUserInvoiceList(pool, user)
    const enriched = await enrichInvoicesWithAmounts(pool, invoices)

    if (req.query.debug === '1') {
      const sources = enriched.reduce((acc, inv) => {
        const s = inv.source || 'unknown'
        acc[s] = (acc[s] || 0) + 1
        return acc
      }, {})
      return res.status(200).json({
        invoices: enriched,
        _debug: {
          total: enriched.length,
          by_source: sources,
          exports_dir: getExportsDir(),
          api_version: 'buildUserInvoiceList-v1',
        },
      })
    }

    return res.status(200).json({ invoices: enriched })
  } catch (err) {
    console.error('[api/user/invoices]', err)
    return res.status(500).json({ error: err.message })
  }
}

export default handler
