const { requireAuth } = require('../../../../services/apiAuth')
const { markRead } = require('../../../../services/appNotifications')

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'method_not_allowed' })
  }

  const authUser = requireAuth(req, res)
  if (!authUser) return

  const userId = Number(authUser.id)
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(401).json({ error: 'unauthorized' })
  }

  const { ids, all } = req.body || {}
  try {
    await markRead(userId, { ids, all: all === true })
    return res.status(200).json({ ok: true })
  } catch (err) {
    console.error('[api/user/notifications/read] POST', err)
    return res.status(500).json({ error: 'internal' })
  }
}
