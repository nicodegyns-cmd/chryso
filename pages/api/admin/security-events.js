const { requireAdmin } = require('../../../services/apiAuth')
const { listSecurityEvents } = require('../../../services/securityEventsBackend')

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()
  if (!requireAdmin(req, res)) return

  try {
    const { ip, type, min_severity, limit } = req.query || {}
    const data = await listSecurityEvents({
      ip: ip || undefined,
      eventType: type || undefined,
      minSeverity: min_severity ? Number(min_severity) : undefined,
      limit: limit ? Number(limit) : 200,
    })
    return res.status(200).json(data)
  } catch (err) {
    console.error('[security-events]', err.message)
    return res.status(500).json({ error: err.message })
  }
}
