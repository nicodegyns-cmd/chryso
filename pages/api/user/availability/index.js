import { getPool } from '../../../../services/db'
import { isDisponibilitesEnabled, featureDisabledResponse } from '../../../../services/disponibilites'
import { resolveBackend, userListCalls } from '../../../../services/disponibilitesBackend'

export default async function handler(req, res) {
  if (!isDisponibilitesEnabled()) return featureDisabledResponse(res)
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end('Method Not Allowed')
  }

  const { email } = req.query
  if (!email) return res.status(400).json({ error: 'email_required' })

  const pool = getPool()
  let backend
  try {
    backend = await resolveBackend(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  try {
    const items = await userListCalls(backend, email)
    if (items === null) return res.status(404).json({ error: 'user_not_found' })
    return res.status(200).json({ items, storage: backend.mode })
  } catch (err) {
    console.error('[api/user/availability] GET', err)
    return res.status(500).json({ error: 'db_error', message: err.message })
  }
}
