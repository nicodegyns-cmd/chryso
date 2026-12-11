const { requireAuth } = require('../../../../services/apiAuth')
const { listForUser } = require('../../../../services/appNotifications')

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'method_not_allowed' })
  }

  const authUser = requireAuth(req, res)
  if (!authUser) return

  const userId = Number(authUser.id)
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(401).json({ error: 'unauthorized' })
  }

  try {
    const data = await listForUser(userId, { limit: req.query.limit })
    return res.status(200).json(data)
  } catch (err) {
    console.error('[api/user/notifications] GET', err)
    return res.status(500).json({ error: 'internal' })
  }
}
