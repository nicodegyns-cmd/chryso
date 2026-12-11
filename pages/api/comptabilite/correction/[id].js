// Modifier ou supprimer une correction (avoir / complément) en attente de facturation

const { getPool } = require('../../../../services/db')
const { parseDecimal } = require('../../../../lib/parseDecimal')

function toNum(v) {
  return parseDecimal(v)
}
async function loadPendingCorrection(pool, id) {
  const res = await pool.query(
    `SELECT p.id, p.user_id, p.status, p.pay_type, p.is_avoir, p.comments,
            u.role AS user_role
     FROM prestations p
     LEFT JOIN users u ON u.id = p.user_id
     WHERE p.id = $1
       AND COALESCE(p.status, '') = 'Envoyé à la facturation'
       AND (p.is_avoir = TRUE OR p.pay_type IN ('AVOIR', 'REGULARISATION'))`,
    [id]
  )
  return res.rows[0] || null
}

export default async function handler(req, res) {
  const pool = getPool()
  const id = parseInt(req.query.id, 10)
  if (!id) return res.status(400).json({ error: 'ID invalide' })

  try {
    const row = await loadPendingCorrection(pool, id)
    if (!row) {
      return res.status(404).json({
        error: 'Correction introuvable ou déjà traitée (seules les corrections en attente peuvent être modifiées)',
      })
    }

    if (req.method === 'PATCH') {
      const { amount, reason, adjustment_type } = req.body || {}
      const absAmount = toNum(amount)
      if (absAmount === null || absAmount <= 0) {
        return res.status(400).json({ error: 'Le montant doit être supérieur à 0' })
      }
      if (!reason || !String(reason).trim()) {
        return res.status(400).json({ error: 'Le motif est obligatoire' })
      }

      const isComplement = adjustment_type === 'complement'
      const isAvoir = adjustment_type === 'avoir'
      if (!isComplement && !isAvoir) {
        return res.status(400).json({ error: 'Type invalide (complement ou avoir)' })
      }

      const signedAmount = isComplement ? absAmount : -absAmount
      const payType = isComplement ? 'REGULARISATION' : 'AVOIR'
      const isMed = String(row.user_role || '').toUpperCase().includes('MED')

      const updated = await pool.query(
        `UPDATE prestations SET
           pay_type = $2,
           is_avoir = $3,
           comments = $4,
           remuneration_infi = CASE WHEN $5::boolean THEN NULL ELSE $6::numeric END,
           remuneration_med  = CASE WHEN $5::boolean THEN $6::numeric ELSE NULL END,
           updated_at = NOW()
         WHERE id = $1
         RETURNING id, pay_type, is_avoir, comments,
                   remuneration_infi, remuneration_med, status`,
        [id, payType, !isComplement, String(reason).trim(), isMed, signedAmount]
      )

      return res.status(200).json({
        success: true,
        correction: updated.rows[0],
        message: 'Correction mise à jour',
      })
    }

    if (req.method === 'DELETE') {
      await pool.query('DELETE FROM prestations WHERE id = $1', [id])
      return res.status(200).json({ success: true, message: 'Correction supprimée' })
    }

    return res.status(405).json({ error: 'Method not allowed' })
  } catch (e) {
    console.error('[correction/id]', e.message)
    return res.status(500).json({ error: 'Erreur serveur: ' + e.message })
  }
}
