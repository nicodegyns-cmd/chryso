import { getPool } from '../../../../services/db'
import { isDisponibilitesEnabled, featureDisabledResponse } from '../../../../services/disponibilites'
import { resolveBackend } from '../../../../services/monthlyAvailabilityBackend'
import {
  getActivitySlotsConfig,
  saveActivitySlotsConfig,
} from '../../../../services/activityTimeSlotsBackend'

const { DISPONIBILITE_ACTIVITIES } = require('../../../../constants/disponibiliteActivities')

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
    const { activity } = req.query
    if (!activity) {
      return res.status(200).json({
        activities: DISPONIBILITE_ACTIVITIES,
        storage: backend.mode,
      })
    }

    try {
      const result = await getActivitySlotsConfig(backend, activity)
      if (result.error) return res.status(result.status || 400).json({ error: result.error })
      return res.status(200).json({ ...result, storage: backend.mode })
    } catch (err) {
      console.error('[api/admin/activity-time-slots] GET', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  if (req.method === 'PUT') {
    const { activity_label, slots } = req.body || {}
    if (!activity_label) return res.status(400).json({ error: 'activity_required' })

    try {
      const result = await saveActivitySlotsConfig(backend, activity_label, slots)
      if (result.error) return res.status(result.status || 400).json({ error: result.error })
      return res.status(200).json({ ...result, storage: backend.mode })
    } catch (err) {
      console.error('[api/admin/activity-time-slots] PUT', err)
      return res.status(500).json({ error: 'save_failed', message: err.message })
    }
  }

  res.setHeader('Allow', 'GET, PUT')
  return res.status(405).end('Method Not Allowed')
}
