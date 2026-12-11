import { getPool } from '../../../../services/db'
import { requireAdmin } from '../../../../services/apiAuth'
import {
  ensureTables,
  getTemplate,
  getTemplateAssignments,
  updateTemplate,
  deleteTemplate,
} from '../../../../services/documentTemplates'

export const config = {
  api: { bodyParser: { sizeLimit: '8mb' } },
}

export default async function handler(req, res) {
  const admin = requireAdmin(req, res, { allowComptabilite: false })
  if (!admin) return

  const id = Number(req.query.id)
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'invalid_id' })
  }

  const pool = getPool()
  try {
    await ensureTables(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  if (req.method === 'GET') {
    try {
      const item = await getTemplate(pool, id)
      if (!item) return res.status(404).json({ error: 'not_found' })
      const assignments = await getTemplateAssignments(pool, id)
      return res.status(200).json({ item, assignments })
    } catch (err) {
      console.error('[api/admin/document-templates/id] GET', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  if (req.method === 'PUT' || req.method === 'PATCH') {
    try {
      const result = await updateTemplate(pool, id, req.body || {})
      if (result.error) return res.status(result.status).json({ error: result.error })
      return res.status(200).json({ item: result.item })
    } catch (err) {
      console.error('[api/admin/document-templates/id] PUT', err)
      return res.status(500).json({ error: 'update_failed', message: err.message })
    }
  }

  if (req.method === 'DELETE') {
    try {
      const result = await deleteTemplate(pool, id)
      if (result.error) return res.status(result.status).json({ error: result.error })
      return res.status(200).json({ ok: true })
    } catch (err) {
      console.error('[api/admin/document-templates/id] DELETE', err)
      return res.status(500).json({ error: 'delete_failed', message: err.message })
    }
  }

  res.setHeader('Allow', 'GET, PUT, PATCH, DELETE')
  return res.status(405).end('Method Not Allowed')
}
