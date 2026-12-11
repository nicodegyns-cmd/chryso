import { getPool } from '../../../services/db'
import { requireAuth } from '../../../services/apiAuth'
import { ensureTables, listCatalogForUser, requestCatalogDocument } from '../../../services/documentTemplates'

export default async function handler(req, res) {
  const user = requireAuth(req, res)
  if (!user) return

  const pool = getPool()
  try {
    await ensureTables(pool)
  } catch (err) {
    console.error('[api/user/document-catalog] tables', err)
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  if (req.method === 'GET') {
    try {
      const items = await listCatalogForUser(pool, user.id)
      return res.status(200).json({ items })
    } catch (err) {
      console.error('[api/user/document-catalog] GET', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  if (req.method === 'POST') {
    const templateId = Number(req.body?.templateId)
    if (!Number.isFinite(templateId) || templateId <= 0) {
      return res.status(400).json({ error: 'invalid_id', message: 'Document invalide.' })
    }
    try {
      const result = await requestCatalogDocument(pool, templateId, user.id)
      if (result.error) {
        return res.status(result.status).json({ error: result.error, message: result.message })
      }
      return res.status(200).json({ item: result.item })
    } catch (err) {
      console.error('[api/user/document-catalog] POST', err)
      return res.status(500).json({ error: 'request_failed', message: err.message })
    }
  }

  res.setHeader('Allow', 'GET, POST')
  return res.status(405).end('Method Not Allowed')
}
