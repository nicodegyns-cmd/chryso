const { requireAuth } = require('../../../services/apiAuth')
const { registerDevice, unregisterDevice } = require('../../../services/appNotifications')

export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'POST, DELETE')
    return res.status(405).json({ error: 'method_not_allowed' })
  }

  const authUser = requireAuth(req, res)
  if (!authUser) return

  const userId = Number(authUser.id)
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(401).json({ error: 'unauthorized' })
  }

  try {
    if (req.method === 'DELETE') {
      await unregisterDevice(userId, (req.body || {}).token)
      return res.status(200).json({ ok: true })
    }
    await registerDevice(userId, req.body || {})
    return res.status(200).json({ ok: true })
  } catch (err) {
    if (err.code === 'platform_invalid' || err.code === 'token_invalid') {
      return res.status(400).json({ error: err.code })
    }
    console.error('[api/user/push-devices]', err)
    return res.status(500).json({ error: 'internal' })
  }
}
