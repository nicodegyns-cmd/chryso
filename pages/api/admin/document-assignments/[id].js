import { getPool } from '../../../../services/db'
import { requireAdmin } from '../../../../services/apiAuth'
import { ensureTables, setAssignmentBlocking } from '../../../../services/documentTemplates'

export default async function handler(req, res) {
  const admin = requireAdmin(req, res, { allowComptabilite: false })
  if (!admin) return

  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH')
    return res.status(405).end('Method Not Allowed')
  }

  const id = Number(req.query.id)
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'invalid_id' })
  }

  const pool = getPool()
  try {
    await ensureTables(pool)
    const result = await setAssignmentBlocking(pool, id, req.body?.blocking)
    if (result.error) {
      return res.status(result.status).json({ error: result.error, message: result.message })
    }
    return res.status(200).json({ item: result.item })
  } catch (err) {
    console.error('[api/admin/document-assignments] PATCH', err)
    return res.status(500).json({ error: 'update_failed', message: err.message })
  }
}
