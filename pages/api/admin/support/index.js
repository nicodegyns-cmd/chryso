import { getPool } from '../../../../services/db'
import {
  resolveBackend,
  listThreadsForAdmin,
  getAdminStats,
  countUnreadForAdmin,
} from '../../../../services/supportBackend'

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end('Method Not Allowed')
  }

  const pool = getPool()
  let backend
  try {
    backend = await resolveBackend(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  const { stats, unread, status, category, user_id } = req.query

  try {
    if (unread === '1') {
      const count = await countUnreadForAdmin(backend.pool)
      return res.status(200).json({ count })
    }

    if (stats === '1') {
      const data = await getAdminStats(backend.pool, { userId: user_id || null })
      return res.status(200).json(data)
    }

    const items = await listThreadsForAdmin(backend.pool, { status, category })
    return res.status(200).json({ items })
  } catch (err) {
    console.error('[api/admin/support] GET', err)
    return res.status(500).json({ error: 'db_error', message: err.message })
  }
}
