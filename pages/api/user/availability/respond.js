import { getPool } from '../../../../services/db'
import { isDisponibilitesEnabled, featureDisabledResponse } from '../../../../services/disponibilites'
import { resolveBackend, userSaveResponses } from '../../../../services/disponibilitesBackend'

export default async function handler(req, res) {
  if (!isDisponibilitesEnabled()) return featureDisabledResponse(res)
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).end('Method Not Allowed')
  }

  const body = req.body || {}
  const { email, call_id, responses } = body

  if (!email) return res.status(400).json({ error: 'email_required' })
  if (!call_id) return res.status(400).json({ error: 'call_id_required' })
  if (!Array.isArray(responses) || !responses.length) {
    return res.status(400).json({ error: 'responses_required' })
  }

  const pool = getPool()
  let backend
  try {
    backend = await resolveBackend(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  try {
    const result = await userSaveResponses(backend, email, call_id, responses)
    if (result.error) return res.status(result.status).json({ error: result.error })
    return res.status(200).json({ saved: result.saved, storage: backend.mode })
  } catch (err) {
    console.error('[api/user/availability/respond] POST', err)
    return res.status(500).json({ error: 'save_failed', message: err.message })
  }
}
