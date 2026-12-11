import { getPool } from '../../../../services/db'
import { requireAuth } from '../../../../services/apiAuth'
import { ensureTables, listAssignmentsForUser, listUserPendingRequests } from '../../../../services/documentTemplates'

export default async function handler(req, res) {
  const user = requireAuth(req, res)
  if (!user) return

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end('Method Not Allowed')
  }

  const pool = getPool()
  try {
    await ensureTables(pool)
    const [items, requests] = await Promise.all([
      listAssignmentsForUser(pool, user.id),
      listUserPendingRequests(pool, user.id),
    ])
    return res.status(200).json({ items, requests })
  } catch (err) {
    console.error('[api/user/assigned-documents] GET', err)
    return res.status(500).json({ error: 'db_error', message: err.message })
  }
}
