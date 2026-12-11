const { requireAuth } = require('../../../services/apiAuth')
const { CLIENT_ACTIONS, logDispatcherActivity } = require('../../../services/dispatcherActivity')

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).end()
  }

  const user = requireAuth(req, res)
  if (!user) return

  const action = String(req.body?.action || '').trim()
  if (!CLIENT_ACTIONS.has(action)) {
    return res.status(400).json({ error: 'invalid_action' })
  }

  try {
    await logDispatcherActivity({
      req,
      user,
      action,
      details: req.body?.details || {},
    })
    return res.status(204).end()
  } catch (err) {
    console.error('[dispatcher-activity]', err.message)
    return res.status(204).end()
  }
}
