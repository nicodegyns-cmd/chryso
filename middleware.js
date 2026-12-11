// middleware.js — blocage IP + auth API + pièges / tarpit anti-scanners

import { NextResponse } from 'next/server'

let blockedIpsCache = new Set()
let lastFetch = 0
const CACHE_TTL_MS = 60 * 1000

/** ip → { count, firstAt } — strikes scanners (fenêtre 10 min) */
const probeStrikes = new Map()
const PROBE_WINDOW_MS = 10 * 60 * 1000
const PROBE_BAN_THRESHOLD = 5

const ADMIN_ROLES = new Set(['admin', 'moderator', 'comptabilite'])

/** Fausses routes admin — tout accès est journalisé (piège) */
const HONEYPOT_PATHS = new Set([
  '/api/admin/system-config',
  '/api/admin/users/export',
  '/api/admin/users/export-all',
  '/api/admin/debug/secrets',
  '/api/admin/.env',
  '/api/admin/database/backup',
  '/api/admin/config',
  '/api/admin/env',
])

const SUSPICIOUS_UA = /reqbin|postman|insomnia|\bcurl\b|wget|python-requests|httpie|go-http-client|axios|scanner|nikto|sqlmap|burp|zgrab|masscan/i

const SCANNER_PATH_RE = /(?:^|\/)(?:\.env|wp-config|phpinfo|phpmyadmin|\.git|swagger|actuator)(?:$|[./])|\.env(?:\.|$)|wp-config|sendgrid|mailgun|postmark|mailjet|elasticemail|smtp|aws_credentials|id_rsa|id_ed25519|keystore|credentials|\.htaccess|debug\.log|(?:^|\/)(?:backup|secrets?)(?:\/|$|\.)|\.(?:bak|sql|pem|p12|yml|yaml|ini)(?:$|\?)/i

function isPublicApi(pathname) {
  if (pathname.startsWith('/api/admin/blocked-ips')) return true
  if (pathname.startsWith('/api/internal/security-event')) return true
  if (pathname.startsWith('/api/internal/auto-block-ip')) return true
  if (pathname === '/api/ping') return true
  if (pathname.startsWith('/api/auth/')) return true
  if (pathname.startsWith('/api/users/complete-signup')) return true
  return false
}

function getSecurityLogSecret() {
  return process.env.SECURITY_LOG_SECRET || process.env.JWT_SECRET || process.env.SESSION_SECRET || ''
}

function normalizeIp(ip) {
  if (!ip) return ''
  let s = String(ip).trim()
  if (s.startsWith('::ffff:')) s = s.slice(7)
  if (s === '::1') return '127.0.0.1'
  return s
}

function getClientIp(req) {
  // Prefer nginx X-Real-IP ($remote_addr). Scanners often spoof
  // X-Forwarded-For with 127.0.0.1 — taking the first XFF value hid the real IP.
  const realIp = normalizeIp(req.headers.get('x-real-ip') || '')
  if (realIp && realIp !== '127.0.0.1' && realIp !== '0.0.0.0') return realIp

  const forwarded = req.headers.get('x-forwarded-for') || ''
  if (forwarded) {
    const parts = forwarded.split(',').map((p) => normalizeIp(p)).filter(Boolean)
    for (let i = parts.length - 1; i >= 0; i--) {
      if (parts[i] && parts[i] !== '127.0.0.1' && parts[i] !== '0.0.0.0') return parts[i]
    }
    if (parts.length) return parts[parts.length - 1]
  }

  return normalizeIp(req.ip || '')
}

function isPrivateOrLoopback(ip) {
  if (!ip) return true
  if (ip === '127.0.0.1' || ip === '0.0.0.0' || ip === '::1') return true
  if (ip.startsWith('10.')) return true
  if (ip.startsWith('192.168.')) return true
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true
  return false
}

function normalizePathForProbe(pathname) {
  let p = String(pathname || '').toLowerCase()
  try {
    p = decodeURIComponent(p)
  } catch (_) {}
  return p.replace(/%2e/gi, '.')
}

function isScannerProbe(pathname) {
  if (HONEYPOT_PATHS.has(pathname)) return true
  const p = normalizePathForProbe(pathname)
  return SCANNER_PATH_RE.test(p)
}

function buildSecurityPayload(req, eventType, extra = {}) {
  const auth = req.headers.get('authorization') || ''
  return {
    eventType,
    ipAddress: getClientIp(req),
    userAgent: req.headers.get('user-agent') || '',
    method: req.method || 'GET',
    path: req.nextUrl.pathname,
    queryString: req.nextUrl.search ? req.nextUrl.search.slice(1) : '',
    referer: req.headers.get('referer') || '',
    acceptLanguage: req.headers.get('accept-language') || '',
    tokenPresent: auth.toLowerCase().startsWith('bearer ') && auth.length > 10,
    extra,
  }
}

function queueSecurityLog(origin, payload, event) {
  const secret = getSecurityLogSecret()
  if (!secret || secret.length < 16) return

  const urls = [
    'http://127.0.0.1:3000/api/internal/security-event',
    `${origin}/api/internal/security-event`,
  ]

  const task = (async () => {
    for (const url of urls) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Security-Log-Secret': secret,
          },
          body: JSON.stringify(payload),
        })
        if (res.ok) return
      } catch (_) {}
    }
  })()

  if (event?.waitUntil) event.waitUntil(task)
}

async function autoBlockIp(origin, ip, event, reason = 'auto:scanner_probe') {
  const secret = getSecurityLogSecret()
  if (!secret || secret.length < 16 || !ip || isPrivateOrLoopback(ip)) return false

  const urls = [
    'http://127.0.0.1:3000/api/internal/auto-block-ip',
    `${origin}/api/internal/auto-block-ip`,
  ]

  const body = JSON.stringify({
    ip_address: ip,
    reason,
  })

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Security-Log-Secret': secret,
        },
        body,
      })
      if (res.ok) {
        blockedIpsCache.add(ip)
        return true
      }
    } catch (_) {}
  }
  return false
}

function recordProbeStrike(ip) {
  if (!ip || isPrivateOrLoopback(ip)) return { count: 0, banned: false }

  const now = Date.now()
  let entry = probeStrikes.get(ip)
  if (!entry || now - entry.firstAt > PROBE_WINDOW_MS) {
    entry = { count: 0, firstAt: now }
  }
  entry.count += 1
  probeStrikes.set(ip, entry)

  // prune occasionally
  if (probeStrikes.size > 5000) {
    for (const [k, v] of probeStrikes) {
      if (now - v.firstAt > PROBE_WINDOW_MS) probeStrikes.delete(k)
    }
  }

  return { count: entry.count, banned: entry.count >= PROBE_BAN_THRESHOLD }
}

function tarpitMs(strikeCount) {
  return Math.min(8000 + strikeCount * 2000, 20000)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function shouldLogDenied(pathname, method, userAgent) {
  if (HONEYPOT_PATHS.has(pathname)) return true
  if (pathname.startsWith('/api/admin/') || pathname.startsWith('/api/comptabilite/')) return true
  if (method === 'DELETE' || method === 'PUT' || method === 'PATCH') return true
  if (SUSPICIOUS_UA.test(userAgent || '')) return true
  return false
}

/**
 * 401 same-origin navigateur (session expirée / badge sidebar) ≠ scanner.
 * On garde le 401, on évite juste le bruit dans Alertes.
 */
function isSameOriginBrowserRequest(req) {
  const site = (req.headers.get('sec-fetch-site') || '').toLowerCase()
  if (site === 'same-origin' || site === 'same-site') return true
  const referer = req.headers.get('referer') || ''
  if (!referer) return false
  try {
    return new URL(referer).origin === req.nextUrl.origin
  } catch {
    return false
  }
}

/** Cron : Bearer CRON_SECRET (pas de session utilisateur) */
function verifyCronSecret(authHeader) {
  const secret = process.env.CRON_SECRET || ''
  if (!secret) return false
  const raw = authHeader || ''
  if (!raw.toLowerCase().startsWith('bearer ')) return false
  return raw.slice(7).trim() === secret
}

/**
 * Prestataires (INFI/MED/pharmacien) utilisent ces routes depuis le dashboard —
 * auth obligatoire mais pas rôle admin.
 */
function isUserPrestationsApi(pathname, searchParams, method) {
  if (pathname === '/api/admin/prestations') {
    if (method === 'POST') return true
    if (method === 'GET') {
      return (
        searchParams.has('user_email') ||
        searchParams.has('date') ||
        searchParams.has('analytic_code')
      )
    }
    return false
  }
  if (/^\/api\/admin\/prestations\/\d+$/.test(pathname)) return true
  return false
}

function isAdminOnlyApi(pathname, searchParams, method) {
  if (pathname.startsWith('/api/comptabilite/')) return true
  if (pathname.startsWith('/api/admin/cron/')) return false
  if (pathname.startsWith('/api/admin/')) {
    if (isUserPrestationsApi(pathname, searchParams, method)) return false
    return true
  }
  return false
}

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
    const pad = body.length % 4 === 0 ? '' : '='.repeat(4 - (body.length % 4))
    const b64 = body.replace(/-/g, '+').replace(/_/g, '/') + pad
    const payload = JSON.parse(atob(b64))
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null
    return payload
  } catch {
    return null
  }
}

function hasAdminRole(payload) {
  const roles = Array.isArray(payload.roles)
    ? payload.roles
    : payload.role
      ? [payload.role]
      : []
  return roles.some((r) => ADMIN_ROLES.has(String(r).toLowerCase()))
}

function authDeniedResponse(body, status = 401, headers = {}) {
  return NextResponse.json(body, { status, headers })
}

function ipBlockedResponse() {
  return new NextResponse(
    '<html><body style="font-family:sans-serif;text-align:center;padding:80px"><h1>403 — Accès refusé</h1><p>Votre adresse IP a été bloquée par l\'administrateur.</p></body></html>',
    { status: 403, headers: { 'Content-Type': 'text/html' } }
  )
}

async function refreshBlockedIps(baseUrl) {
  const urls = [
    'http://127.0.0.1:3000/api/admin/blocked-ips',
    `${baseUrl}/api/admin/blocked-ips`,
  ]
  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: 'no-store' })
      if (!res.ok) continue
      const data = await res.json()
      if (Array.isArray(data)) {
        blockedIpsCache = new Set(data.map((r) => r.ip_address))
        lastFetch = Date.now()
        return
      }
    } catch (_) {}
  }
}

async function handleScannerProbe(req, event, origin) {
  const ip = getClientIp(req)
  const pathname = req.nextUrl.pathname
  const isHoneypot = HONEYPOT_PATHS.has(pathname)
  const eventType = isHoneypot ? 'honeypot' : 'scanner_probe'
  const { count, banned } = recordProbeStrike(ip)

  // Fausse route admin (= piège) → blocage IP immédiat dès la 1re tentative
  if (isHoneypot && ip && !isPrivateOrLoopback(ip)) {
    queueSecurityLog(
      origin,
      buildSecurityPayload(req, eventType, {
        trap: true,
        strike: count,
        auto_ban: true,
        ban_reason: 'honeypot_first_hit',
      }),
      event
    )
    // Court délai pour ralentir un peu le scanner, puis ban
    await sleep(Math.min(tarpitMs(count), 8000))
    await autoBlockIp(origin, ip, event, `auto:honeypot ${pathname}`)
    return ipBlockedResponse()
  }

  const delay = tarpitMs(count)

  queueSecurityLog(
    origin,
    buildSecurityPayload(req, eventType, {
      trap: true,
      strike: count,
      tarpit_ms: delay,
      auto_ban: banned,
    }),
    event
  )

  await sleep(delay)

  if (banned && ip && !isPrivateOrLoopback(ip)) {
    await autoBlockIp(origin, ip, event, 'auto:scanner_probe')
    return ipBlockedResponse()
  }

  const retryAfter = Math.ceil(delay / 1000)
  return authDeniedResponse(
    { error: 'unauthorized', message: 'Authentification requise.' },
    401,
    { 'Retry-After': String(retryAfter) }
  )
}

export async function middleware(req, event) {
  const now = Date.now()
  const { pathname, searchParams } = req.nextUrl
  const method = req.method || 'GET'
  const origin = req.nextUrl.origin
  const userAgent = req.headers.get('user-agent') || ''

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    pathname.startsWith('/api/admin/blocked-ips') ||
    pathname.startsWith('/api/internal/security-event') ||
    pathname.startsWith('/api/internal/auto-block-ip')
  ) {
    return NextResponse.next()
  }

  if (now - lastFetch > CACHE_TTL_MS) {
    await refreshBlockedIps(origin)
  }

  const ip = getClientIp(req)
  if (ip && blockedIpsCache.has(ip)) {
    return ipBlockedResponse()
  }

  // Tarpit + strikes sur chemins scanner / honeypots
  if (isScannerProbe(pathname)) {
    return handleScannerProbe(req, event, origin)
  }

  if (pathname.startsWith('/api/')) {
    if (!isPublicApi(pathname)) {
      if (pathname.startsWith('/api/admin/cron/')) {
        if (!verifyCronSecret(req.headers.get('authorization'))) {
          if (shouldLogDenied(pathname, method, userAgent)) {
            queueSecurityLog(origin, buildSecurityPayload(req, 'api_unauthorized', { cron: true }), event)
          }
          return authDeniedResponse(
            { error: 'unauthorized', message: 'CRON_SECRET requis.' },
            401
          )
        }
      } else {
        const auth = req.headers.get('authorization') || ''
        const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : null
        const payload = token ? await verifyTokenEdge(token) : null

        if (!payload) {
          const looksLikeExpiredSession =
            method === 'GET' &&
            isSameOriginBrowserRequest(req) &&
            !SUSPICIOUS_UA.test(userAgent)
          if (shouldLogDenied(pathname, method, userAgent) && !looksLikeExpiredSession) {
            queueSecurityLog(origin, buildSecurityPayload(req, 'api_unauthorized'), event)
          }
          return authDeniedResponse(
            { error: 'unauthorized', message: 'Authentification requise.' },
            401
          )
        }

        if (isAdminOnlyApi(pathname, searchParams, method) && !hasAdminRole(payload)) {
          queueSecurityLog(
            origin,
            buildSecurityPayload(req, 'api_forbidden', {
              roles: payload.role || payload.roles || [],
            }),
            event
          )
          return authDeniedResponse(
            { error: 'forbidden', message: 'Accès admin requis.' },
            403
          )
        }
      }
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
