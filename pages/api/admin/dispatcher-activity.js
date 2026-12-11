const { requireAdmin } = require('../../../services/apiAuth')
const { getDispatcherSurveillance } = require('../../../services/dispatcherActivity')

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()
  if (!requireAdmin(req, res, { allowComptabilite: false })) return

  try {
    const data = await getDispatcherSurveillance({
      hours: req.query.hours,
      userId: req.query.user_id,
      action: req.query.action || null,
      minRisk: req.query.min_risk,
      limit: req.query.limit,
      includePresence: req.query.presence === '1' || req.query.presence === 'true',
    })
    return res.status(200).json(data)
  } catch (err) {
    console.error('[admin/dispatcher-activity]', err.message)
    return res.status(500).json({ error: err.message })
  }
}
