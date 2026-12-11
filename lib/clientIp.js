/**
 * Resolve the real client IP behind nginx.
 * Prefer X-Real-IP ($remote_addr) — scanners often spoof X-Forwarded-For
 * with values like 127.0.0.1 which we previously stored as the "client" IP.
 */

function headerValue(req, name) {
  if (!req?.headers) return ''
  if (typeof req.headers.get === 'function') {
    return req.headers.get(name) || ''
  }
  const lower = name.toLowerCase()
  const h = req.headers
  const raw = h[lower] ?? h[name]
  if (Array.isArray(raw)) return raw[0] || ''
  return raw || ''
}

function normalizeIp(ip) {
  if (!ip) return ''
  let s = String(ip).trim()
  if (!s) return ''
  if (s.startsWith('::ffff:')) s = s.slice(7)
  if (s === '::1') return '127.0.0.1'
  return s
}

function isLoopback(ip) {
  const n = normalizeIp(ip)
  return !n || n === '127.0.0.1' || n === '0.0.0.0'
}

function getClientIp(req) {
  const realIp = normalizeIp(headerValue(req, 'x-real-ip'))
  if (realIp && !isLoopback(realIp)) return realIp

  const forwarded = headerValue(req, 'x-forwarded-for')
  if (forwarded) {
    const parts = String(forwarded)
      .split(',')
      .map((p) => normalizeIp(p))
      .filter(Boolean)
    // nginx appends the connecting IP last via $proxy_add_x_forwarded_for
    for (let i = parts.length - 1; i >= 0; i--) {
      if (!isLoopback(parts[i])) return parts[i]
    }
    if (parts.length) return parts[parts.length - 1]
  }

  return normalizeIp(req.ip || req.socket?.remoteAddress || '')
}

module.exports = { getClientIp, normalizeIp }
