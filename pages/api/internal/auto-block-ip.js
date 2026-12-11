import { getPool } from '../../../services/db'
import { getLogSecret } from '../../../services/securityEventsBackend'

const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/
const IPV6 = /^[0-9a-fA-F:]+$/

function isPrivateOrLoopback(ip) {
  if (!ip) return true
  if (ip === '127.0.0.1' || ip === '0.0.0.0' || ip === '::1') return true
  if (ip.startsWith('10.')) return true
  if (ip.startsWith('192.168.')) return true
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true
  return false
}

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

  const ip = String(req.body?.ip_address || '').trim()
  const reason = String(req.body?.reason || 'auto:scanner_probe').slice(0, 255)

  if (!ip) return res.status(400).json({ error: 'ip_address required' })
  if (!IPV4.test(ip) && !IPV6.test(ip)) {
    return res.status(400).json({ error: 'Invalid IP address format' })
  }
  if (isPrivateOrLoopback(ip)) {
    return res.status(400).json({ error: 'refusing_private_ip' })
  }

  try {
    const pool = getPool()
    const q = await pool.query(
      `INSERT INTO blocked_ips (ip_address, reason, blocked_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (ip_address) DO UPDATE
         SET reason = EXCLUDED.reason, blocked_by = EXCLUDED.blocked_by
       RETURNING *`,
      [ip, reason, 'auto-scanner']
    )
    const row = (q.rows || q[0] || [])[0]
    return res.status(201).json({ ok: true, ip: row })
  } catch (err) {
    console.error('[auto-block-ip] failed:', err.message)
    return res.status(500).json({ error: err.message })
  }
}
