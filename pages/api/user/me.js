const { getPool } = require('../../../services/db')
const { requireAuth } = require('../../../services/apiAuth')
const { ensureDispatcherTermsColumns } = require('../../../services/dispatcherActivity')

const USER_FIELDS =
  'id, email, role, first_name, last_name, ninami, telephone, address, pickup_address, niss, bce, company, account, fonction, liaison_ebrigade_id, must_complete_profile, accepted_cgu, accepted_privacy, accepted_dispatcher_cgu, accepted_dispatcher_privacy, accepted_dispatcher_at, onboarding_status, is_active'

async function ensurePickupAddressColumn(pool) {
  try {
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS pickup_address TEXT DEFAULT NULL')
  } catch (_) { /* already exists */ }
}

async function fetchUser(pool, id) {
  const q = await pool.query(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [id])
  const rows = q?.rows ?? (Array.isArray(q) ? q[0] : [])
  return rows?.[0] || null
}

export default async function handler(req, res) {
  const authUser = requireAuth(req, res)
  if (!authUser) return

  const pool = getPool()
  const userId = authUser.id
  await ensurePickupAddressColumn(pool)
  await ensureDispatcherTermsColumns(pool)

  if (req.method === 'GET') {
    try {
      const user = await fetchUser(pool, userId)
      if (!user) return res.status(404).json({ error: 'not_found' })
      return res.status(200).json({ user })
    } catch (err) {
      console.error('[api/user/me] GET error', err)
      return res.status(500).json({ error: 'db_error' })
    }
  }

  if (req.method === 'PUT' || req.method === 'PATCH') {
    const body = req.body || {}
    const {
      firstName,
      lastName,
      ninami,
      telephone,
      adresse,
      pickupAdresse,
      niss,
      bce,
      societe,
      compte,
      fonction,
      acceptedCgu,
      acceptedPrivacy,
    } = body

    try {
      const setClauses = []
      const params = []
      let paramIdx = 1

      if (typeof firstName !== 'undefined') {
        setClauses.push(`first_name = $${paramIdx++}`)
        params.push(firstName || null)
      }
      if (typeof lastName !== 'undefined') {
        setClauses.push(`last_name = $${paramIdx++}`)
        params.push(lastName || null)
      }
      if (typeof ninami !== 'undefined') {
        setClauses.push(`ninami = $${paramIdx++}`)
        params.push(ninami || null)
      }
      if (typeof telephone !== 'undefined') {
        setClauses.push(`telephone = $${paramIdx++}`)
        params.push(telephone || null)
      }
      if (typeof adresse !== 'undefined') {
        setClauses.push(`address = $${paramIdx++}`)
        params.push(adresse || null)
      }
      if (typeof pickupAdresse !== 'undefined') {
        setClauses.push(`pickup_address = $${paramIdx++}`)
        params.push(pickupAdresse || null)
      }
      if (typeof niss !== 'undefined') {
        setClauses.push(`niss = $${paramIdx++}`)
        params.push(niss || null)
      }
      if (typeof bce !== 'undefined') {
        setClauses.push(`bce = $${paramIdx++}`)
        params.push(bce || null)
      }
      if (typeof societe !== 'undefined') {
        setClauses.push(`company = $${paramIdx++}`)
        params.push(societe || null)
      }
      if (typeof compte !== 'undefined') {
        setClauses.push(`account = $${paramIdx++}`)
        params.push(compte || null)
      }
      if (typeof fonction !== 'undefined') {
        setClauses.push(`fonction = $${paramIdx++}`)
        params.push(fonction || null)
      }
      if (typeof acceptedCgu !== 'undefined') {
        setClauses.push(`accepted_cgu = $${paramIdx++}`)
        params.push(acceptedCgu ? 1 : 0)
      }
      if (typeof acceptedPrivacy !== 'undefined') {
        setClauses.push(`accepted_privacy = $${paramIdx++}`)
        params.push(acceptedPrivacy ? 1 : 0)
      }

      if (!setClauses.length) {
        return res.status(400).json({ error: 'no_fields', detail: 'Aucun champ à mettre à jour.' })
      }

      setClauses.push('updated_at = NOW()')

      let alreadyActive = false
      if (acceptedCgu && acceptedPrivacy) {
        const current = await fetchUser(pool, userId)
        alreadyActive =
          current &&
          (current.onboarding_status === 'active' || current.is_active == 1)
      }

      if (acceptedCgu && acceptedPrivacy && !alreadyActive) {
        setClauses.push(`must_complete_profile = $${paramIdx++}`)
        params.push(0)
        setClauses.push(`onboarding_status = $${paramIdx++}`)
        params.push('pending_validation')
        setClauses.push(`is_active = $${paramIdx++}`)
        params.push(0)
      }

      params.push(userId)
      const sql = `UPDATE users SET ${setClauses.join(', ')} WHERE id = $${paramIdx}`
      await pool.query(sql, params)

      const updatedUser = await fetchUser(pool, userId)
      if (!updatedUser) return res.status(404).json({ error: 'not_found' })

      if (acceptedCgu && acceptedPrivacy && !alreadyActive) {
        try {
          const { send } = require('../../../services/emailService')
          const appName = process.env.APP_NAME || 'Fenix'
          const html = `<p>Bonjour ${updatedUser.first_name || ''},</p><p>Merci d'avoir complété votre profil. Votre compte est maintenant <strong>en cours de validation</strong> par l'administration. Nous vous informerons par e-mail une fois la validation terminée.</p><p>-- ${appName}</p>`
          const text = `Bonjour ${updatedUser.first_name || ''},\n\nVotre compte est en cours de validation par l'administration. Nous vous informerons par e-mail une fois la validation terminée.`
          await send({
            to: updatedUser.email,
            subject: `${appName} - Compte en cours de validation`,
            html,
            text,
          })
        } catch (e) {
          console.warn('[api/user/me] pending validation email failed', e)
        }

        try {
          const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '')
            .split(',')[0]
            .trim()
          await pool.query(
            `INSERT INTO acceptance_audit_log (user_id, email, first_name, last_name, accepted_cgu, accepted_privacy, accepted_at, ip_address)
             VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7)`,
            [
              updatedUser.id,
              updatedUser.email,
              updatedUser.first_name,
              updatedUser.last_name,
              1,
              1,
              ip,
            ]
          )
        } catch (e) {
          console.warn('[api/user/me] audit log failed', e)
        }
      }

      return res.status(200).json({ user: updatedUser })
    } catch (err) {
      console.error('[api/user/me] PUT error', err)
      return res.status(500).json({ error: 'db_error', detail: err.message })
    }
  }

  res.setHeader('Allow', ['GET', 'PUT', 'PATCH'])
  return res.status(405).end(`Method ${req.method} Not Allowed`)
}
