/**
 * Copie applicative des e-mails transactionnels.
 * N'envoie rien à la place du mail : un échec ici ne doit jamais remonter à l'envoi SMTP.
 * Les secrets (mot de passe temporaire, lien de reset, lien d'invitation) ne sont pas stockés.
 */
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { getPool } = require('./db')

const BODY_MAX = 1200
const TITLE_MAX = 240

const SAFE_BODIES = {
  account_created: 'Un compte a été créé pour vous. Vos identifiants de connexion sont dans l’e-mail. Changez le mot de passe temporaire dès la première connexion.',
  password_reset: 'Une réinitialisation de mot de passe a été demandée. Le lien sécurisé est dans votre e-mail.',
  password_changed: 'Votre mot de passe a été modifié. Si vous n’êtes pas à l’origine de ce changement, contactez l’administration.',
  invitation: 'Vous avez été invité à rejoindre la plateforme. Le lien pour créer votre compte est dans votre e-mail (valable 7 jours).',
}

let tablesReady = null

function extractEmails(to) {
  const list = Array.isArray(to) ? to : [to]
  const emails = []
  for (const item of list) {
    if (!item) continue
    if (typeof item === 'string') {
      for (const part of item.split(',')) {
        const wrapped = part.match(/<([^>]+)>/)
        const email = (wrapped ? wrapped[1] : part).trim().toLowerCase()
        if (email.includes('@')) emails.push(email)
      }
    } else if (typeof item === 'object' && item.address) {
      const email = String(item.address).trim().toLowerCase()
      if (email.includes('@')) emails.push(email)
    }
  }
  return [...new Set(emails)]
}

function htmlToText(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

function classify(subject) {
  const s = String(subject || '').toLowerCase()
  if (s.includes('identifiant')) return 'account_created'
  if (s.includes('mot de passe modifié') || s.includes('mot de passe modifie')) return 'password_changed'
  if (s.includes('réinitialiser') || s.includes('reinitialiser')) return 'password_reset'
  if (s.includes('invitation')) return 'invitation'
  if (s.includes('rappel') || s.includes('encoder')) return 'reminder'
  if (s.includes('support')) return 'support'
  if (s.includes('document') || s.includes('signature')) return 'document'
  if (s.includes('correction')) return 'invoice_correction'
  if (s.includes('facture')) return 'invoice'
  if (s.includes('compte')) return 'account'
  if (s.includes('prestation') || s.includes('demande') || s.includes('valid') || s.includes('refus')) return 'prestation'
  return 'message'
}

function cleanTitle(subject) {
  const names = [process.env.APP_NAME, 'Fénix', 'Fenix'].filter(Boolean)
  let title = String(subject || 'Notification').replace(/\s+/g, ' ').trim()
  for (const name of names) {
    const prefix = new RegExp(`^${String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[—–:-]\\s*`, 'i')
    title = title.replace(prefix, '')
  }
  title = title.replace(/^[\s💬📄🔔⚠️✅⏰]+/, '').trim()
  if (!title) title = 'Notification'
  return title.slice(0, TITLE_MAX)
}

function findHref(text) {
  const source = String(text || '')
  const absolute = source.match(/https?:\/\/[^\s"'<>]+(\/(?:prestations|invoices|documents|support|profile|login|disponibilites|dashboard)(?:\/[^\s"'<>]*)?)/i)
  if (absolute) return absolute[1].replace(/[).,]+$/, '')
  const relative = source.match(/(?:^|\s)(\/(?:prestations|invoices|documents|support|profile|login|disponibilites|dashboard)(?:\/[^\s"'<>]*)?)/i)
  if (relative) return relative[1].replace(/[).,]+$/, '')
  return null
}

function trimFooter(text) {
  return String(text || '')
    .split('\n')
    .filter((line) => {
      const l = line.trim().toLowerCase()
      if (!l) return true
      if (l.startsWith('©') || l.startsWith('(c)')) return false
      if (l.includes('tous droits réservés') || l.includes('tous droits reserves')) return false
      if (l.includes('ne pas y répondre') || l.includes('ne pas y repondre')) return false
      if (l.includes('envoyé automatiquement') || l.includes('envoye automatiquement')) return false
      if (l.includes('email est envoyé automatiquement') || l.includes('email a été envoyé automatiquement')) return false
      return true
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function redactSecrets(text) {
  return String(text || '')
    .replace(/mot de passe(?:\s+temporaire)?\s*[:：][^\n]*/gi, 'Mot de passe : envoyé par e-mail')
    .replace(/https?:\/\/\S*(?:reset|token|signup|invitation|complete-signup)\S*/gi, 'lien envoyé par e-mail')
}

function buildNotice({ subject, text, html, appNotice }) {
  if (appNotice === false) return null
  const kind = (appNotice && appNotice.kind) || classify(subject)
  const title = cleanTitle((appNotice && appNotice.title) || subject)
  let body
  if (appNotice && appNotice.body) {
    body = String(appNotice.body)
  } else if (SAFE_BODIES[kind]) {
    body = SAFE_BODIES[kind]
  } else {
    body = trimFooter(redactSecrets(text || htmlToText(html)))
  }
  body = body.replace(/\s+\n/g, '\n').trim()
  if (body.length > BODY_MAX) body = `${body.slice(0, BODY_MAX - 1).trim()}…`
  if (!body) body = title
  const href = (appNotice && appNotice.href) || findHref(`${text || ''}\n${html || ''}`)
  return {
    kind: String(kind).slice(0, 64),
    title,
    body,
    href: href ? String(href).slice(0, 500) : null,
    emailSubject: String(subject || '').slice(0, 500) || null,
  }
}

async function ensureTables(pool) {
  if (tablesReady) return tablesReady
  tablesReady = (async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_notifications (
        id            BIGSERIAL PRIMARY KEY,
        user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        email         VARCHAR(254) NOT NULL,
        kind          VARCHAR(64) NOT NULL DEFAULT 'message',
        title         VARCHAR(255) NOT NULL,
        body          TEXT NOT NULL,
        href          VARCHAR(500),
        email_subject VARCHAR(500),
        read_at       TIMESTAMP,
        created_at    TIMESTAMP NOT NULL DEFAULT NOW()
      )
    `)
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_app_notifications_user_created
        ON app_notifications (user_id, created_at DESC)
    `)
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_app_notifications_user_unread
        ON app_notifications (user_id)
        WHERE read_at IS NULL
    `)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_push_devices (
        id           BIGSERIAL PRIMARY KEY,
        user_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform     VARCHAR(16) NOT NULL,
        token        TEXT NOT NULL,
        created_at   TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at   TIMESTAMP NOT NULL DEFAULT NOW(),
        last_seen_at TIMESTAMP NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, token)
      )
    `)
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_app_push_devices_user
        ON app_push_devices (user_id)
    `)
  })().catch((err) => {
    tablesReady = null
    throw err
  })
  return tablesReady
}

async function recordEmailNotification(options = {}) {
  if (options.appNotice === false) return { stored: 0 }
  const notice = buildNotice(options)
  if (!notice) return { stored: 0 }
  const emails = extractEmails(options.to)
  if (emails.length === 0) return { stored: 0 }

  const pool = getPool()
  await ensureTables(pool)
  let stored = 0
  for (const email of emails) {
    const found = await pool.query(
      'SELECT id, email FROM users WHERE LOWER(email) = ? LIMIT 1',
      [email]
    )
    const user = (found.rows || found[0] || [])[0]
    if (!user) continue
    await pool.query(
      `INSERT INTO app_notifications (user_id, email, kind, title, body, href, email_subject)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [user.id, user.email, notice.kind, notice.title, notice.body, notice.href, notice.emailSubject]
    )
    stored += 1
    sendPushToUser(user.id, notice).catch((err) => {
      console.warn('[AppNotifications] push non envoyé:', err.message)
    })
  }
  return { stored }
}

function scheduleEmailNotification(options) {
  setImmediate(() => {
    recordEmailNotification(options).catch((err) => {
      console.warn('[AppNotifications] copie non enregistrée:', err.message)
    })
  })
}

async function listForUser(userId, { limit = 40 } = {}) {
  const pool = getPool()
  await ensureTables(pool)
  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100)
  const itemsQuery = await pool.query(
    `SELECT id, kind, title, body, href, read_at, created_at
     FROM app_notifications
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ?`,
    [userId, safeLimit]
  )
  const countQuery = await pool.query(
    'SELECT COUNT(*)::int AS count FROM app_notifications WHERE user_id = ? AND read_at IS NULL',
    [userId]
  )
  const countRow = (countQuery.rows || countQuery[0] || [])[0] || {}
  return {
    items: itemsQuery.rows || itemsQuery[0] || [],
    unread_count: Number(countRow.count || 0),
  }
}

async function markRead(userId, { ids, all } = {}) {
  const pool = getPool()
  await ensureTables(pool)
  if (all) {
    await pool.query(
      'UPDATE app_notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL',
      [userId]
    )
    return
  }
  const cleanIds = (Array.isArray(ids) ? ids : [])
    .map((id) => Number(id))
    .filter((id) => Number.isInteger(id) && id > 0)
  if (cleanIds.length === 0) return
  const placeholders = cleanIds.map(() => '?').join(', ')
  await pool.query(
    `UPDATE app_notifications
     SET read_at = NOW()
     WHERE user_id = ? AND id IN (${placeholders}) AND read_at IS NULL`,
    [userId, ...cleanIds]
  )
}

async function registerDevice(userId, { platform, token }) {
  const pool = getPool()
  await ensureTables(pool)
  const plat = String(platform || '').toLowerCase()
  if (plat !== 'android' && plat !== 'ios') {
    const err = new Error('platform_invalid')
    err.code = 'platform_invalid'
    throw err
  }
  const deviceToken = String(token || '').trim()
  if (deviceToken.length < 20 || deviceToken.length > 4096) {
    const err = new Error('token_invalid')
    err.code = 'token_invalid'
    throw err
  }
  await pool.query(
    `INSERT INTO app_push_devices (user_id, platform, token)
     VALUES (?, ?, ?)
     ON CONFLICT (user_id, token)
     DO UPDATE SET platform = EXCLUDED.platform, updated_at = NOW(), last_seen_at = NOW()`,
    [userId, plat, deviceToken]
  )
}

async function unregisterDevice(userId, token) {
  const pool = getPool()
  await ensureTables(pool)
  const deviceToken = String(token || '').trim()
  if (!deviceToken) return
  await pool.query(
    'DELETE FROM app_push_devices WHERE user_id = ? AND token = ?',
    [userId, deviceToken]
  )
}

let cachedServiceAccount
let cachedAccessToken = null

function loadServiceAccount() {
  if (cachedServiceAccount !== undefined) return cachedServiceAccount
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      cachedServiceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
      return cachedServiceAccount
    }
    const candidates = [
      process.env.FIREBASE_SERVICE_ACCOUNT_PATH,
      path.join(process.cwd(), 'private', 'firebase-service-account.json'),
    ].filter(Boolean)
    for (const file of candidates) {
      if (fs.existsSync(file)) {
        cachedServiceAccount = JSON.parse(fs.readFileSync(file, 'utf8'))
        return cachedServiceAccount
      }
    }
  } catch (err) {
    console.warn('[AppNotifications] compte Firebase illisible:', err.message)
  }
  cachedServiceAccount = null
  return null
}

function b64url(value) {
  return Buffer.from(value).toString('base64url')
}

async function firebaseAccessToken(account) {
  const now = Math.floor(Date.now() / 1000)
  if (cachedAccessToken && cachedAccessToken.exp > now + 60) return cachedAccessToken.value
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claim = b64url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }))
  const unsigned = `${header}.${claim}`
  const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url')
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  })
  const data = await response.json()
  if (!response.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'firebase_token')
  }
  cachedAccessToken = { value: data.access_token, exp: now + Number(data.expires_in || 3600) }
  return data.access_token
}

async function sendPushToUser(userId, notice) {
  const account = loadServiceAccount()
  if (!account) return
  const pool = getPool()
  const found = await pool.query(
    'SELECT token FROM app_push_devices WHERE user_id = ?',
    [userId]
  )
  const tokens = (found.rows || found[0] || []).map((row) => row.token).filter(Boolean)
  if (tokens.length === 0) return
  const accessToken = await firebaseAccessToken(account)
  const title = String(notice.title || 'Fénix').slice(0, 120)
  const body = String(notice.body || '').replace(/\s+/g, ' ').trim().slice(0, 180)
  for (const token of tokens) {
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token,
          notification: { title, body },
          data: { href: notice.href || '', title, body },
          android: {
            priority: 'HIGH',
            notification: { channel_id: 'fenix', sound: 'default' },
          },
          apns: {
            payload: { aps: { sound: 'default' } },
          },
        },
      }),
    })
    if (response.status === 404 || response.status === 400) {
      const detail = await response.json().catch(() => ({}))
      const code = detail.error && detail.error.status
      if (code === 'NOT_FOUND' || code === 'INVALID_ARGUMENT' || code === 'UNREGISTERED') {
        await pool.query('DELETE FROM app_push_devices WHERE user_id = ? AND token = ?', [userId, token])
      }
    }
  }
}

module.exports = {
  buildNotice,
  extractEmails,
  recordEmailNotification,
  scheduleEmailNotification,
  listForUser,
  markRead,
  registerDevice,
  unregisterDevice,
}
