// pages/api/comptabilite/avoirs.js
// Retourne les avoirs / compléments (corrections facture).
// ?pending=1 → uniquement ceux en attente (Envoyé à la facturation)

import { getPool } from '../../../services/db'

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const pool = getPool()
  const pendingOnly = req.query.pending === '1' || req.query.pending === 'true'

  try {
    await pool.query('ALTER TABLE prestations ADD COLUMN IF NOT EXISTS original_prestation_id BIGINT')
    await pool.query('ALTER TABLE prestations ADD COLUMN IF NOT EXISTS is_avoir BOOLEAN DEFAULT FALSE')
    await pool.query('ALTER TABLE prestations ADD COLUMN IF NOT EXISTS correction_notified_at TIMESTAMPTZ')
    await pool.query('ALTER TABLE prestations ADD COLUMN IF NOT EXISTS correction_notified_by TEXT')

    const statusClause = pendingOnly
      ? `AND p.status = 'Envoyé à la facturation'`
      : ''

    const result = await pool.query(`
      SELECT
        p.id,
        p.date,
        p.created_at,
        p.status,
        p.pay_type,
        p.comments        AS reason,
        p.invoice_number,
        COALESCE(p.remuneration_infi, p.remuneration_med) AS amount,
        p.original_prestation_id,
        p.is_avoir,
        p.correction_notified_at,
        p.correction_notified_by,
        u.first_name,
        u.last_name,
        u.email,
        u.role            AS user_role,
        COALESCE(a.name, 'Non assigné') AS analytic_name,
        orig.date         AS orig_date,
        orig.invoice_number AS orig_invoice_number,
        orig.status       AS orig_status
      FROM prestations p
      LEFT JOIN users u ON p.user_id = u.id
      LEFT JOIN analytics a ON p.analytic_id = a.id
      LEFT JOIN prestations orig ON orig.id = p.original_prestation_id
      WHERE (p.is_avoir = TRUE OR p.pay_type IN ('AVOIR', 'REGULARISATION'))
      ${statusClause}
      ORDER BY p.created_at DESC
    `)

    const avoirs = (result.rows || []).map((row) => ({
      ...row,
      adjustment_type: row.pay_type === 'REGULARISATION' ? 'complement' : 'avoir',
      is_pending: row.status === 'Envoyé à la facturation',
      is_notified: !!row.correction_notified_at,
    }))

    return res.status(200).json({ avoirs, pending_count: avoirs.filter((a) => a.is_pending).length })
  } catch (e) {
    console.error('[avoirs] error:', e.message)
    return res.status(500).json({ error: 'Erreur serveur: ' + e.message })
  }
}
