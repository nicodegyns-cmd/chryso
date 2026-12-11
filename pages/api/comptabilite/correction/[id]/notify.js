// Notifier l'utilisateur qu'une correction de facture est prise en compte

const { getPool } = require('../../../../../services/db')
const { sendCorrectionAcknowledgedEmail } = require('../../../../../services/emailService')

async function loadCorrectionForNotify(pool, id) {
  const res = await pool.query(
    `SELECT p.id, p.status, p.pay_type, p.is_avoir, p.comments AS reason,
            COALESCE(p.remuneration_infi, p.remuneration_med) AS amount,
            p.correction_notified_at,
            u.email, u.first_name, u.last_name,
            COALESCE(a.name, 'Non assigné') AS analytic_name,
            orig.invoice_number AS orig_invoice_number
     FROM prestations p
     LEFT JOIN users u ON u.id = p.user_id
     LEFT JOIN analytics a ON a.id = p.analytic_id
     LEFT JOIN prestations orig ON orig.id = p.original_prestation_id
     WHERE p.id = $1
       AND COALESCE(p.status, '') = 'Envoyé à la facturation'
       AND (p.is_avoir = TRUE OR p.pay_type IN ('AVOIR', 'REGULARISATION'))`,
    [id]
  )
  return res.rows[0] || null
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const pool = getPool()
  const id = parseInt(req.query.id, 10)
  if (!id) return res.status(400).json({ error: 'ID invalide' })

  try {
    await pool.query('ALTER TABLE prestations ADD COLUMN IF NOT EXISTS correction_notified_at TIMESTAMPTZ')
    await pool.query('ALTER TABLE prestations ADD COLUMN IF NOT EXISTS correction_notified_by TEXT')

    const row = await loadCorrectionForNotify(pool, id)
    if (!row) {
      return res.status(404).json({
        error: 'Correction introuvable ou déjà traitée',
      })
    }
    if (!row.email) {
      return res.status(400).json({ error: 'Cet utilisateur n\'a pas d\'adresse email' })
    }

    const adjustmentType = row.pay_type === 'REGULARISATION' ? 'complement' : 'avoir'
    const amountAbs = Math.abs(Number(row.amount || 0))

    const emailResult = await sendCorrectionAcknowledgedEmail({
      userEmail: row.email,
      firstName: row.first_name,
      adjustmentType,
      amountAbs,
      reason: row.reason,
      origInvoiceNumber: row.orig_invoice_number,
      analyticName: row.analytic_name,
    })

    if (!emailResult.sent) {
      return res.status(500).json({
        error: emailResult.error || 'Échec de l\'envoi de l\'email',
      })
    }

    const notifiedBy = String(req.body?.notified_by || 'Administration').trim() || 'Administration'

    const updated = await pool.query(
      `UPDATE prestations
       SET correction_notified_at = NOW(),
           correction_notified_by = $2,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, correction_notified_at, correction_notified_by`,
      [id, notifiedBy]
    )

    return res.status(200).json({
      success: true,
      message: `Notification envoyée à ${row.email}`,
      correction: updated.rows[0],
    })
  } catch (e) {
    console.error('[correction/notify]', e.message)
    return res.status(500).json({ error: 'Erreur serveur: ' + e.message })
  }
}
