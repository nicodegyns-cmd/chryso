const { requireAuth } = require('../../../services/apiAuth')
const {
  ensureDispatcherTermsColumns,
  logDispatcherActivity,
  isDispatcherRole,
} = require('../../../services/dispatcherActivity')
const { getPool } = require('../../../services/db')

function isAcceptedFlag(value) {
  return value === true || value === 1 || value === '1' || value === 't' || value === 'true'
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).end()
  }

  const user = requireAuth(req, res)
  if (!user) return

  const pool = getPool()
  await ensureDispatcherTermsColumns(pool)

  const dbUser = await pool.query(
    'SELECT id, email, first_name, last_name, role FROM users WHERE id = $1',
    [user.id]
  )
  const row = dbUser.rows?.[0]
  if (!row || !isDispatcherRole([user.roles, row.role])) {
    return res.status(403).json({ error: 'forbidden', message: 'Rôle dispatcheur requis.' })
  }

  const acceptedCgu = isAcceptedFlag(req.body?.acceptedCgu)
  const acceptedPrivacy = isAcceptedFlag(req.body?.acceptedPrivacy)
  if (!acceptedCgu || !acceptedPrivacy) {
    return res.status(400).json({ error: 'both_required', message: 'Les deux acceptations sont obligatoires.' })
  }

  await pool.query(
    `UPDATE users
     SET accepted_dispatcher_cgu = TRUE,
         accepted_dispatcher_privacy = TRUE,
         accepted_dispatcher_at = NOW(),
         updated_at = NOW()
     WHERE id = $1`,
    [user.id]
  )

  try {
    await logDispatcherActivity({
      req,
      user,
      action: 'accept_terms',
      details: {},
    })
  } catch (_) { /* ignore */ }

  try {
    const { getClientIp } = require('../../../lib/clientIp')
    await pool.query(
      `INSERT INTO acceptance_audit_log (user_id, email, first_name, last_name, accepted_cgu, accepted_privacy, accepted_at, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7)`,
      [row.id, row.email, row.first_name, row.last_name, 1, 1, getClientIp(req) || null]
    )
  } catch (err) {
    console.warn('[dispatcher-terms] audit', err.message)
  }

  return res.status(200).json({ ok: true, accepted: true })
}
