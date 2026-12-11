import { getPool } from '../../../../../services/db'
import { requireAdmin } from '../../../../../services/apiAuth'
import { ensureTables, sendTemplate } from '../../../../../services/documentTemplates'
import { notifyDocumentAvailableInBackground } from '../../../../../services/emailService'

export default async function handler(req, res) {
  const admin = requireAdmin(req, res, { allowComptabilite: false })
  if (!admin) return

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).end('Method Not Allowed')
  }

  const id = Number(req.query.id)
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'invalid_id' })
  }

  const pool = getPool()
  try {
    await ensureTables(pool)
    const result = await sendTemplate(pool, id, {
      recipientType: req.body?.recipientType,
      userId: req.body?.userId,
      role: req.body?.role,
      roles: req.body?.roles,
      exemptUserIds: req.body?.exemptUserIds,
    })
    if (result.error) {
      return res.status(result.status).json({ error: result.error, message: result.message })
    }
    if (result.sent > 0) {
      notifyDocumentAvailableInBackground(result.recipients || [], {
        documentName: result.template?.name,
        signatureWhen: result.template?.signature_when,
        reason: 'assigned',
      })
    }
    return res.status(200).json({ sent: result.sent })
  } catch (err) {
    console.error('[api/admin/document-templates/send]', err)
    return res.status(500).json({ error: 'send_failed', message: err.message })
  }
}
