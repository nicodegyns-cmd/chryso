import { getPool } from '../../../../../services/db'
import { isEtablissementEnabled, featureDisabledResponse } from '../../../../../services/etablissement'
import {
  resolveBackend,
  updateDeparturePoint,
  deleteDeparturePoint,
} from '../../../../../services/etablissementBackend'

export default async function handler(req, res) {
  if (!isEtablissementEnabled()) return featureDisabledResponse(res)

  const { id } = req.query
  const pool = getPool()
  let backend
  try {
    backend = await resolveBackend(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  if (req.method === 'PATCH') {
    try {
      const result = await updateDeparturePoint(backend, id, req.body)
      if (result.error) {
        return res.status(result.status || 400).json({ error: result.error })
      }
      return res.status(result.status).json({ item: result.item, storage: backend.mode })
    } catch (err) {
      console.error('[api/admin/etablissement/departure-points/[id]] PATCH', err)
      return res.status(500).json({ error: 'update_failed', message: err.message })
    }
  }

  if (req.method === 'DELETE') {
    try {
      const result = await deleteDeparturePoint(backend, id)
      if (result.error) {
        return res.status(result.status || 400).json({ error: result.error })
      }
      return res.status(200).json({ ok: true, storage: backend.mode })
    } catch (err) {
      console.error('[api/admin/etablissement/departure-points/[id]] DELETE', err)
      return res.status(500).json({ error: 'delete_failed', message: err.message })
    }
  }

  res.setHeader('Allow', 'PATCH, DELETE')
  return res.status(405).end('Method Not Allowed')
}
