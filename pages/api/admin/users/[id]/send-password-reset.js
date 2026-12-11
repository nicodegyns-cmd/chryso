const crypto = require('crypto')
const { getPool } = require('../../../../../services/db')
const { requireAdmin } = require('../../../../../services/apiAuth')
const { sendPasswordResetEmail } = require('../../../../../services/emailService')

export default async function handler(req, res) {
  const adminUser = requireAdmin(req, res)
  if (!adminUser) return

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).end('Method Not Allowed')
  }

  const { id } = req.query
  const pool = getPool()

  try {
    const q = await pool.query(
      'SELECT id, email, first_name, last_name FROM users WHERE id = $1 LIMIT 1',
      [id]
    )
    const rows = (q && q.rows) ? q.rows : Array.isArray(q) ? q[0] : []
    const user = rows && rows[0]
    if (!user) {
      return res.status(404).json({ error: 'User not found' })
    }
    if (!user.email) {
      return res.status(400).json({ error: 'Cet utilisateur n\'a pas d\'adresse email.' })
    }

    const resetToken = crypto.randomBytes(32).toString('hex')
    const sentAt = new Date()

    await pool.query(
      `UPDATE users
       SET password_reset_token = $1, password_reset_sent_at = $2
       WHERE id = $3`,
      [resetToken, sentAt, user.id]
    )

    const resetLink = `${process.env.APP_URL || 'https://fenix.nexio7.be'}/reset-password?token=${resetToken}`
    const emailResult = await sendPasswordResetEmail({
      to: user.email,
      userName: user.first_name || user.email,
      resetLink,
    })

    if (!emailResult || !emailResult.sent) {
      return res.status(500).json({
        error: emailResult?.error || 'Erreur lors de l\'envoi de l\'email',
        message: emailResult?.error || 'Impossible d\'envoyer l\'email de réinitialisation',
      })
    }

    console.log('[send-password-reset] sent by admin', adminUser.email, 'to', user.email)

    return res.status(200).json({
      success: true,
      message: `Email de réinitialisation envoyé à ${user.email}`,
    })
  } catch (err) {
    console.error('[send-password-reset] error', err)
    return res.status(500).json({ error: err.message || 'internal' })
  }
}
