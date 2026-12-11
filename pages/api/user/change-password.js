const bcrypt = require('bcryptjs')
const { getPool } = require('../../../services/db')
const { requireAuth } = require('../../../services/apiAuth')

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).end(`Method ${req.method} Not Allowed`)
  }

  const authUser = requireAuth(req, res)
  if (!authUser) return

  const { oldPassword, newPassword } = req.body || {}
  if (!oldPassword || !newPassword) {
    return res.status(400).json({ error: 'missing_fields' })
  }

  const pool = getPool()
  const userId = authUser.id

  try {
    const q = await pool.query('SELECT id, password_hash FROM users WHERE id = $1', [userId])
    const rows = q?.rows ?? (Array.isArray(q) ? q[0] : [])
    if (!rows?.length) {
      return res.status(404).json({ error: 'User not found' })
    }

    const user = rows[0]
    if (!user.password_hash) {
      return res.status(400).json({ error: 'No password set for this user' })
    }

    const isMatch = await bcrypt.compare(oldPassword, user.password_hash)
    if (!isMatch) {
      return res.status(401).json({ error: 'Old password is incorrect' })
    }

    const newHash = await bcrypt.hash(newPassword, 10)
    await pool.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
      newHash,
      userId,
    ])

    const checkQ = await pool.query(
      'SELECT accepted_cgu, accepted_privacy, role FROM users WHERE id = $1',
      [userId]
    )
    const checkRows = checkQ?.rows ?? (Array.isArray(checkQ) ? checkQ[0] : [])
    if (checkRows?.length) {
      const u = checkRows[0]
      const internalRoles = ['admin', 'moderator', 'comptabilite', 'dispatcheur']
      const isInternal = (u.role || '').split(',').some((r) => internalRoles.includes(r.trim()))
      if (isInternal) {
        await pool.query(
          'UPDATE users SET must_complete_profile = $1, is_active = $2, onboarding_status = $3 WHERE id = $4',
          [false, 1, 'active', userId]
        )
      } else if (u.accepted_cgu && u.accepted_privacy) {
        await pool.query(
          'UPDATE users SET onboarding_status = $1, must_complete_profile = $2, is_active = $3 WHERE id = $4',
          ['pending_validation', 0, 0, userId]
        )
      }
    }

    return res.status(200).json({ success: true, message: 'Password changed successfully' })
  } catch (err) {
    console.error('[api/user/change-password] error', err)
    return res.status(500).json({ error: 'db_error', detail: err.message })
  }
}
