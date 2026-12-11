import { getPool } from '../../../../services/db'
import { isDisponibilitesEnabled, featureDisabledResponse } from '../../../../services/disponibilites'
import {
  resolveBackend,
  currentYearMonth,
  adminListMonthly,
} from '../../../../services/monthlyAvailabilityBackend'

export default async function handler(req, res) {
  if (!isDisponibilitesEnabled()) return featureDisabledResponse(res)
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end('Method Not Allowed')
  }

  const { activity, year, month } = req.query
  if (!activity) return res.status(400).json({ error: 'activity_required' })

  const ym = currentYearMonth()
  const y = year || ym.year
  const m = month || ym.month

  const pool = getPool()
  let backend
  try {
    backend = await resolveBackend(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  try {
    const result = await adminListMonthly(backend, activity, y, m)
    if (result.error) return res.status(result.status || 400).json({ error: result.error })
    return res.status(200).json({ ...result, storage: backend.mode })
  } catch (err) {
    console.error('[api/admin/monthly-availability] GET', err)
    return res.status(500).json({ error: 'db_error', message: err.message })
  }
}
