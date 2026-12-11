import { getPool } from '../../../../services/db'
import {
  resolveBackend,
  listThreadsForUser,
  createThread,
  countUnreadForUser,
} from '../../../../services/supportBackend'

export default async function handler(req, res) {
  const pool = getPool()
  let backend
  try {
    backend = await resolveBackend(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  if (req.method === 'GET') {
    const { email, unread } = req.query
    if (!email) return res.status(400).json({ error: 'email_required' })

    try {
      if (unread === '1') {
        const count = await countUnreadForUser(backend.pool, email)
        return res.status(200).json({ count })
      }

      const items = await listThreadsForUser(backend.pool, email)
      if (items === null) return res.status(404).json({ error: 'user_not_found' })
      const unread_total = (items || []).reduce((s, t) => s + (t.unread_count || 0), 0)
      return res.status(200).json({ items, unread_total })
    } catch (err) {
      console.error('[api/user/support] GET', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  if (req.method === 'POST') {
    const { email, subject, category, body, attachment_ids } = req.body || {}
    if (!email) return res.status(400).json({ error: 'email_required' })

    try {
      const result = await createThread(backend.pool, email, {
        subject,
        category,
        body,
        attachment_ids,
        prestation_hours: req.body?.prestation_hours,
        sortie_hours: req.body?.sortie_hours,
      })
      if (result.error) return res.status(result.status).json({ error: result.error, message: result.message })
      return res.status(result.status).json({ threadId: result.threadId })
    } catch (err) {
      console.error('[api/user/support] POST', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  res.setHeader('Allow', 'GET, POST')
  return res.status(405).end('Method Not Allowed')
}
