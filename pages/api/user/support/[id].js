import { getPool } from '../../../../services/db'
import {
  resolveBackend,
  getThreadMessages,
  replyToThread,
  closeThreadByUser,
} from '../../../../services/supportBackend'

export default async function handler(req, res) {
  const { id } = req.query
  const threadId = Number(id)
  if (!Number.isFinite(threadId)) return res.status(400).json({ error: 'invalid_id' })

  const pool = getPool()
  let backend
  try {
    backend = await resolveBackend(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  if (req.method === 'GET') {
    const { email } = req.query
    if (!email) return res.status(400).json({ error: 'email_required' })

    try {
      const result = await getThreadMessages(backend.pool, threadId, { email, isAdmin: false })
      if (result.error) return res.status(result.status).json({ error: result.error })
      return res.status(200).json(result)
    } catch (err) {
      console.error('[api/user/support/[id]] GET', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  if (req.method === 'POST') {
    const { email, body, attachment_ids } = req.body || {}
    if (!email) return res.status(400).json({ error: 'email_required' })

    try {
      const result = await replyToThread(backend.pool, threadId, email, body, { isAdmin: false, attachment_ids })
      if (result.error) return res.status(result.status).json({ error: result.error })
      return res.status(200).json({ ok: true })
    } catch (err) {
      console.error('[api/user/support/[id]] POST', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  if (req.method === 'PATCH') {
    const { email, action } = req.body || {}
    if (!email) return res.status(400).json({ error: 'email_required' })
    if (action !== 'close') return res.status(400).json({ error: 'invalid_action' })

    try {
      const result = await closeThreadByUser(backend.pool, threadId, email)
      if (result.error) return res.status(result.status).json({ error: result.error })
      return res.status(200).json({ ok: true })
    } catch (err) {
      console.error('[api/user/support/[id]] PATCH', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  res.setHeader('Allow', 'GET, POST, PATCH')
  return res.status(405).end('Method Not Allowed')
}
