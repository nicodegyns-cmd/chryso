import { getPool } from '../../../../services/db'
import { requireAdmin } from '../../../../services/apiAuth'
import { ensureTables, listAdminDocumentRequests, countPendingDocumentRequests } from '../../../../services/documentTemplates'

export default async function handler(req, res) {
  const admin = requireAdmin(req, res, { allowComptabilite: false })
  if (!admin) return

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end('Method Not Allowed')
  }

  const pool = getPool()
  try {
    await ensureTables(pool)
    if (req.query.count === '1') {
      const count = await countPendingDocumentRequests(pool)
      return res.status(200).json({ count })
    }
    const items = await listAdminDocumentRequests(pool)
    return res.status(200).json({ items })
  } catch (err) {
    console.error('[api/admin/document-requests] GET', err)
    return res.status(500).json({ error: 'db_error', message: err.message })
  }
}
