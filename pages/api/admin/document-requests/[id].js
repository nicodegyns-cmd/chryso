import { getPool } from '../../../../services/db'
import { requireAdmin } from '../../../../services/apiAuth'
import { ensureTables, reviewDocumentRequest, rowsOf } from '../../../../services/documentTemplates'
import { sendDocumentAvailableEmail } from '../../../../services/emailService'

export default async function handler(req, res) {
  const admin = requireAdmin(req, res, { allowComptabilite: false })
  if (!admin) return

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).end('Method Not Allowed')
  }

  const id = Number(req.query.id)
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'invalid_id', message: 'Demande invalide.' })
  }

  const action = String(req.body?.action || '').toLowerCase()
  if (action !== 'approve' && action !== 'reject') {
    return res.status(400).json({ error: 'invalid_action', message: 'Action invalide.' })
  }

  const pool = getPool()
  try {
    await ensureTables(pool)
    const result = await reviewDocumentRequest(pool, id, {
      action,
      note: req.body?.note || null,
      adminId: admin.id,
    })
    if (result.error) {
      return res.status(result.status).json({ error: result.error, message: result.message })
    }
    if (result.status === 'approved') {
      try {
        const userQ = await pool.query(
          `SELECT u.email, u.first_name, t.name, t.signature_when
           FROM document_requests r
           JOIN users u ON u.id = r.user_id
           JOIN document_templates t ON t.id = r.template_id
           WHERE r.id = $1`,
          [id]
        )
        const row = rowsOf(userQ)[0]
        if (row?.email) {
          sendDocumentAvailableEmail({
            userEmail: row.email,
            firstName: row.first_name || '',
            documentName: row.name,
            signatureWhen: row.signature_when,
            reason: 'approved',
          }).catch((err) => console.warn('[document-requests] email failed:', err.message))
        }
      } catch (err) {
        console.warn('[document-requests] email lookup failed:', err.message)
      }
    }
    return res.status(200).json({ ok: true, status: result.status })
  } catch (err) {
    console.error('[api/admin/document-requests/id] POST', err)
    return res.status(500).json({ error: 'review_failed', message: err.message })
  }
}
