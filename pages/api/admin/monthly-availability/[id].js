import { getPool } from '../../../../../services/db'
import { isDisponibilitesEnabled, featureDisabledResponse } from '../../../../../services/disponibilites'
import {
  resolveBackend,
  adminPatchMonthlyStatus,
} from '../../../../../services/monthlyAvailabilityBackend'

export default async function handler(req, res) {
  if (!isDisponibilitesEnabled()) return featureDisabledResponse(res)
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH')
    return res.status(405).end('Method Not Allowed')
  }

  const { id } = req.query
  const { admin_status } = req.body || {}

  const pool = getPool()
  let backend
  try {
    backend = await resolveBackend(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  try {
    const result = await adminPatchMonthlyStatus(backend, id, admin_status)
    if (result.error) return res.status(result.status || 400).json({ error: result.error })
    return res.status(200).json({ item: result.item, storage: backend.mode })
  } catch (err) {
    console.error('[api/admin/monthly-availability/[id]] PATCH', err)
    return res.status(500).json({ error: 'update_failed', message: err.message })
  }
}
