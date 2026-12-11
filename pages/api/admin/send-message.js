// Augmenter le timeout pour les envois en masse
export const config = {
  api: { responseLimit: false },
  maxDuration: 120,
}

import { getPool } from '../../../services/db'
import { send, sendSupportMigrationAnnouncementEmail } from '../../../services/emailService'

function buildGenericEmailHtml(recipient, message) {
  const appName = process.env.APP_NAME || 'Fénix'
  const appUrl = process.env.APP_URL || 'https://fenix.nexio7.be'
  const color = '#0066cc'
  const safeMessage = String(message || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')

  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #ffffff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    <div style="text-align: center; margin-bottom: 24px; border-bottom: 2px solid ${color}; padding-bottom: 16px;">
      <h1 style="color: ${color}; margin: 0; font-size: 24px;">${appName}</h1>
    </div>
    <p style="margin-top: 0;">Bonjour ${recipient.first_name || ''} ${recipient.last_name || ''},</p>
    <div style="background: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0; color: #374151; font-size: 14px; line-height: 1.55;">
      ${safeMessage}
    </div>
    <p style="color: #666; font-size: 13px;">Connectez-vous sur <a href="${appUrl}" style="color: ${color}; font-weight: bold;">${appUrl}</a></p>
    <p style="color: #999; font-size: 12px; margin-top: 24px;">— L'équipe ${appName}</p>
  </div>
</body>
</html>`
}

async function fetchAllEligibleUsers(pool) {
  const [rows] = await pool.query(`
    SELECT id, email, first_name, last_name
    FROM users
    WHERE email IS NOT NULL
      AND TRIM(email) != ''
      AND COALESCE(onboarding_status, '') NOT IN ('invited', 'deleted')
    ORDER BY email ASC
  `)
  return rows || []
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const {
      recipientType,
      recipientId,
      recipientRole,
      customEmail,
      messageTemplate,
      subject,
      message,
    } = req.body
    const pool = getPool()
    const useSupportTemplate = messageTemplate === 'support_announcement'

    if (!useSupportTemplate && (!subject?.trim() || !message?.trim())) {
      return res.status(400).json({ error: 'Sujet et message sont requis' })
    }

    let recipients = []

    if (recipientType === 'individual' && recipientId) {
      const [userRows] = await pool.query(
        'SELECT id, email, first_name, last_name FROM users WHERE id = ?',
        [recipientId]
      )
      if (userRows?.length > 0) {
        recipients.push(userRows[0])
      } else {
        return res.status(404).json({ error: 'Utilisateur non trouvé' })
      }
    } else if (recipientType === 'customEmail' && customEmail) {
      recipients.push({
        id: null,
        email: customEmail.trim(),
        first_name: 'Utilisateur',
        last_name: '',
      })
    } else if (recipientType === 'role' && recipientRole) {
      const [users] = await pool.query(
        'SELECT id, email, first_name, last_name, role FROM users'
      )
      recipients = (users || []).filter(u => {
        try {
          const roles = typeof u.role === 'string' ? JSON.parse(u.role) : (Array.isArray(u.role) ? u.role : [u.role])
          return roles.includes(recipientRole)
        } catch (e) {
          return u.role === recipientRole
        }
      }).filter(u => u.email && String(u.email).trim())
    } else if (recipientType === 'all') {
      recipients = await fetchAllEligibleUsers(pool)
    } else {
      return res.status(400).json({ error: 'Type de destinataire ou sélection invalide' })
    }

    if (recipients.length === 0) {
      return res.status(400).json({ error: 'Aucun destinataire trouvé' })
    }

    const results = []
    const useSequential = recipientType === 'all' || recipients.length > 15

    async function sendOne(recipient) {
      if (useSupportTemplate) {
        const result = await sendSupportMigrationAnnouncementEmail({
          userEmail: recipient.email,
          firstName: recipient.first_name,
        })
        if (!result.sent) throw new Error(result.error || 'Échec envoi')
        return recipient.email
      }

      const html = buildGenericEmailHtml(recipient, message)
      const text = `Bonjour ${recipient.first_name || ''},\n\n${message}\n\n— L'équipe ${process.env.APP_NAME || 'Fénix'}`
      const result = await send({ to: recipient.email, subject, html, text })
      if (!result.sent) throw new Error(result.error || 'Échec envoi')
      return recipient.email
    }

    if (useSequential) {
      for (const recipient of recipients) {
        try {
          await sendOne(recipient)
          results.push({ email: recipient.email, ok: true, error: null })
          await new Promise(r => setTimeout(r, 300))
        } catch (err) {
          results.push({ email: recipient.email, ok: false, error: err.message || String(err) })
        }
      }
    } else {
      const settled = await Promise.allSettled(recipients.map(r => sendOne(r)))
      settled.forEach((r, i) => {
        results.push({
          email: recipients[i]?.email,
          ok: r.status === 'fulfilled',
          error: r.status === 'rejected' ? (r.reason?.message || String(r.reason)) : null,
        })
      })
    }

    const sentCount = results.filter(r => r.ok).length
    const failedCount = results.filter(r => !r.ok).length
    const errors = results.filter(r => !r.ok).map(r => `${r.email}: ${r.error}`)

    return res.status(200).json({
      success: true,
      message: `Message envoyé à ${sentCount} destinataire${sentCount !== 1 ? 's' : ''}${failedCount > 0 ? ` (${failedCount} erreur${failedCount !== 1 ? 's' : ''})` : ''}`,
      stats: {
        total: recipients.length,
        sent: sentCount,
        failed: failedCount,
      },
      errors: errors.length > 0 ? errors.slice(0, 20) : undefined,
    })
  } catch (error) {
    console.error('Send message error:', error)
    return res.status(500).json({ error: error.message || 'Erreur serveur' })
  }
}
