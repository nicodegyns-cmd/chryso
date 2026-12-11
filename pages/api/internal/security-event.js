import { getLogSecret, insertSecurityEvent } from '../../../services/securityEventsBackend'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()

  const secret = getLogSecret()
  if (!secret || secret.length < 16) {
    return res.status(503).json({ error: 'logging_disabled' })
  }

  const provided = req.headers['x-security-log-secret'] || ''
  if (provided !== secret) {
    return res.status(401).json({ error: 'unauthorized' })
  }

  try {
    const body = req.body || {}
    const row = await insertSecurityEvent({
      eventType: body.eventType || 'unknown',
      ipAddress: body.ipAddress,
      userAgent: body.userAgent,
      method: body.method,
      path: body.path,
      queryString: body.queryString,
      referer: body.referer,
      acceptLanguage: body.acceptLanguage,
      emailAttempted: body.emailAttempted,
      tokenPresent: body.tokenPresent,
      extra: body.extra,
    })
    return res.status(201).json({ ok: true, id: row?.id })
  } catch (err) {
    console.error('[security-event] insert failed:', err.message)
    return res.status(500).json({ error: err.message })
  }
}
