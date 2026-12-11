import { getPool } from '../../../../services/db'
import { isDisponibilitesEnabled, featureDisabledResponse } from '../../../../services/disponibilites'
import {
  resolveBackend,
  adminGetCallDetail,
  adminPatchCall,
} from '../../../../services/disponibilitesBackend'

export default async function handler(req, res) {
  if (!isDisponibilitesEnabled()) return featureDisabledResponse(res)

  const { id } = req.query
  if (!id) return res.status(400).json({ error: 'id_required' })

  const pool = getPool()
  let backend
  try {
    backend = await resolveBackend(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  if (req.method === 'GET') {
    try {
      const result = await adminGetCallDetail(backend, id)
      if (result.error) return res.status(result.status).json({ error: result.error })
      return res.status(200).json({
        item: result.item,
        dates: result.dates,
        responses: result.responses,
        storage: backend.mode,
      })
    } catch (err) {
      console.error('[api/admin/availability/[id]] GET', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  if (req.method === 'PATCH') {
    try {
      const result = await adminPatchCall(backend, id, req.body?.status)
      if (result.error) return res.status(result.status).json({ error: result.error })
      return res.status(200).json({ item: result.item, storage: backend.mode })
    } catch (err) {
      console.error('[api/admin/availability/[id]] PATCH', err)
      return res.status(500).json({ error: 'update_failed', message: err.message })
    }
  }

  res.setHeader('Allow', 'GET, PATCH')
  return res.status(405).end('Method Not Allowed')
}
