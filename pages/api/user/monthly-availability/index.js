import { getPool } from '../../../../services/db'
import { isDisponibilitesEnabled, featureDisabledResponse } from '../../../../services/disponibilites'
import {
  resolveBackend,
  currentYearMonth,
  userGetMonthly,
  userSaveMonthly,
} from '../../../../services/monthlyAvailabilityBackend'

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
    const { email, activity, year, month, user_role } = req.query
    if (!email) return res.status(400).json({ error: 'email_required' })
    if (!activity) return res.status(400).json({ error: 'activity_required' })

    const ym = currentYearMonth()
    const y = year || ym.year
    const m = month || ym.month

    try {
      const result = await userGetMonthly(backend, email, activity, y, m, user_role || null)
      if (result.error) return res.status(result.status || 400).json({ error: result.error })
      return res.status(200).json({ ...result, storage: backend.mode })
    } catch (err) {
      console.error('[api/user/monthly-availability] GET', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  if (req.method === 'POST') {
    const { email, activity_label, year, month, entries, days, user_role } = req.body || {}
    if (!email) return res.status(400).json({ error: 'email_required' })

    const ym = currentYearMonth()
    const payload = {
      activity_label,
      year: year || ym.year,
      month: month || ym.month,
      entries,
      days,
      user_role,
    }

    try {
      const result = await userSaveMonthly(backend, email, payload)
      if (result.error) return res.status(result.status || 400).json({ error: result.error })
      return res.status(200).json({ ...result, storage: backend.mode })
    } catch (err) {
      console.error('[api/user/monthly-availability] POST', err)
      return res.status(500).json({ error: 'save_failed', message: err.message })
    }
  }

  res.setHeader('Allow', 'GET, POST')
  return res.status(405).end('Method Not Allowed')
}
