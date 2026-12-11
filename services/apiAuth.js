/**
 * Auth API — tokens signés HMAC-SHA256 (JWT-like, sans dépendance externe)
 */
const crypto = require('crypto')

const ADMIN_ROLES = new Set(['admin', 'moderator', 'comptabilite'])

function getSecret() {
  const secret = process.env.JWT_SECRET || process.env.SESSION_SECRET || ''
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET manquant ou trop court')
  }
  return secret
}

function b64urlEncode(str) {
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function b64urlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4))
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad
  return Buffer.from(b64, 'base64').toString('utf8')
}

function signToken(payload, expiresInSec = 60 * 60 * 24 * 7) {
  const secret = getSecret()
  const body = b64urlEncode(JSON.stringify({
    ...payload,
    exp: Math.floor(Date.now() / 1000) + expiresInSec,
    iat: Math.floor(Date.now() / 1000),
  }))
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${sig}`
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null
  // Anciens tokens dev — refuser
  if (token.startsWith('dev-token-')) return null

  const parts = token.split('.')
  if (parts.length !== 2) return null

  let secret
  try {
    secret = getSecret()
  } catch {
    return null
  }

  const [body, sig] = parts
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url')
  if (sig !== expected) return null

  try {
    const payload = JSON.parse(b64urlDecode(body))
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

function normalizeRoles(raw) {
  const items = Array.isArray(raw) ? raw : String(raw || '').split(/[,;\s]+/)
  return items.map(r => String(r || '').toLowerCase().trim()).filter(Boolean)
}

function hasAdminRole(roles) {
  return normalizeRoles(roles).some(r => ADMIN_ROLES.has(r))
}

function getBearerToken(req) {
  const auth = req.headers.authorization || req.headers.Authorization || ''
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim()
  }
  return null
}

/** Pour handlers API Node — tout utilisateur connecté */
function requireAuth(req, res) {
  const token = getBearerToken(req)
  const payload = verifyToken(token)
  if (!payload) {
    res.status(401).json({ error: 'unauthorized', message: 'Authentification requise.' })
    return null
  }
  const roles = payload.roles || (payload.role ? [payload.role] : [])
  return {
    id: payload.sub || payload.id,
    email: payload.email,
    roles: normalizeRoles(roles),
  }
}

/** Pour handlers API Node — retourne user ou envoie 401/403 */
function requireAdmin(req, res, { allowComptabilite = true } = {}) {
  const token = getBearerToken(req)
  const payload = verifyToken(token)
  if (!payload) {
    res.status(401).json({ error: 'unauthorized', message: 'Authentification requise.' })
    return null
  }

  const roles = payload.roles || (payload.role ? [payload.role] : [])
  const allowed = allowComptabilite
    ? hasAdminRole(roles)
    : normalizeRoles(roles).includes('admin')

  if (!allowed) {
    res.status(403).json({ error: 'forbidden', message: 'Accès admin requis.' })
    return null
  }

  return {
    id: payload.sub || payload.id,
    email: payload.email,
    roles: normalizeRoles(roles),
  }
}

/** Vérification pour middleware Edge (Web Crypto) */
async function verifyTokenEdge(token) {
  if (!token || token.startsWith('dev-token-')) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null

  const secret = process.env.JWT_SECRET || process.env.SESSION_SECRET || ''
  if (!secret || secret.length < 16) return null

  const [body, sig] = parts
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(body))
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

  if (sig !== expected) return null

  try {
    const json = atob(body.replace(/-/g, '+').replace(/_/g, '/'))
    const payload = JSON.parse(json)
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

module.exports = {
  ADMIN_ROLES,
  signToken,
  verifyToken,
  verifyTokenEdge,
  hasAdminRole,
  normalizeRoles,
  getBearerToken,
  requireAuth,
  requireAdmin,
}
