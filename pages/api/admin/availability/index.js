import { getPool } from '../../../../services/db'
import { isDisponibilitesEnabled, featureDisabledResponse } from '../../../../services/disponibilites'
import {
  resolveBackend,
  adminListCalls,
  adminCreateCall,
} from '../../../../services/disponibilitesBackend'

export default async function handler(req, res) {
  if (!isDisponibilitesEnabled()) return featureDisabledResponse(res)

  const pool = getPool()
  let backend
  try {
    backend = await resolveBackend(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  if (req.method === 'GET') {
    try {
      const items = await adminListCalls(backend)
      return res.status(200).json({ items, storage: backend.mode })
    } catch (err) {
      console.error('[api/admin/availability] GET', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  if (req.method === 'POST') {
    try {
      const result = await adminCreateCall(backend, req.body, req.body?.admin_email)
      if (result.error) {
        return res.status(result.status || 400).json({ error: result.error })
      }
      return res.status(result.status).json({ item: result.item, storage: backend.mode })
    } catch (err) {
      console.error('[api/admin/availability] POST', err)
      return res.status(500).json({ error: 'create_failed', message: err.message })
    }
  }

  res.setHeader('Allow', 'GET, POST')
  return res.status(405).end('Method Not Allowed')
}
