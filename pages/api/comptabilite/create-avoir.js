// pages/api/comptabilite/create-avoir.js
// Crée un avoir (note de crédit) lié à une prestation déjà facturée/payée
// Génère une prestation avec montant négatif, statut "Envoyé à la facturation"
// Elle sera incluse automatiquement dans le prochain export de facturation

const { getPool } = require('../../../services/db')
const { parseDecimal } = require('../../../lib/parseDecimal')

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const pool = getPool()
  const { prestation_id, amount, reason, adjustment_type } = req.body || {}

  if (!prestation_id) return res.status(400).json({ error: 'prestation_id requis' })
  const absAmount = Math.abs(parseDecimal(amount) || 0)
  if (!absAmount || absAmount <= 0) return res.status(400).json({ error: 'Le montant doit être supérieur à 0' })
  if (!reason || !reason.trim()) return res.status(400).json({ error: 'La raison est requise' })

  const isComplement = adjustment_type === 'complement'

  try {
    // Fetch the original prestation
    const origRes = await pool.query(
      `SELECT p.id, p.user_id, p.analytic_id, p.invoice_number, p.pay_type,
              p.remuneration_infi, p.remuneration_med,
              u.email AS user_email, u.role AS user_role
       FROM prestations p
       LEFT JOIN users u ON p.user_id = u.id
       WHERE p.id = $1`,
      [prestation_id]
    )

    if (!origRes.rows || origRes.rows.length === 0) {
      return res.status(404).json({ error: 'Prestation introuvable' })
    }

    const orig = origRes.rows[0]
    const signedAmount = isComplement ? absAmount : -absAmount
    const payType = isComplement ? 'REGULARISATION' : 'AVOIR'
    const today = new Date().toISOString().slice(0, 10)

    // Determine remuneration fields based on user role
    const isMed = (orig.user_role || '').toUpperCase().includes('MED')
    const remuInfi = isMed ? null : signedAmount
    const remuMed = isMed ? signedAmount : null

    // Ensure avoir-related columns exist
    try { await pool.query("ALTER TABLE prestations ADD COLUMN IF NOT EXISTS is_avoir BOOLEAN DEFAULT FALSE") } catch (e) {}
    try { await pool.query("ALTER TABLE prestations ADD COLUMN IF NOT EXISTS original_prestation_id BIGINT") } catch (e) {}

    const insertRes = await pool.query(
      `INSERT INTO prestations
         (user_id, analytic_id, date, status, pay_type, comments,
          remuneration_infi, remuneration_med,
          garde_hours, sortie_hours, hours_actual, overtime_hours,
          is_avoir, original_prestation_id, created_at, updated_at)
       VALUES ($1, $2, $3, 'Envoyé à la facturation', $8, $4,
               $5, $6,
               0, 0, 0, 0,
               $9, $7, NOW(), NOW())
       RETURNING id`,
      [
        orig.user_id,
        orig.analytic_id,
        today,
        reason.trim(),
        remuInfi,
        remuMed,
        prestation_id,
        payType,
        !isComplement,
      ]
    )

    const newId = insertRes.rows[0].id
    const label = isComplement ? 'Complément' : 'Avoir'
    console.log(`[create-avoir] ${label} #${newId} pour prestation #${prestation_id}, montant: ${signedAmount}€`)

    return res.status(200).json({
      success: true,
      avoir_id: newId,
      amount: signedAmount,
      adjustment_type: isComplement ? 'complement' : 'avoir',
      message: isComplement
        ? `Complément créé (prestation #${newId}, +${absAmount.toFixed(2)}€). Il sera ajouté sur la prochaine facture.`
        : `Avoir créé (prestation #${newId}, -${absAmount.toFixed(2)}€). Il sera déduit sur la prochaine facture.`,
    })
  } catch (e) {
    console.error('[create-avoir] error:', e.message)
    return res.status(500).json({ error: 'Erreur serveur: ' + e.message })
  }
}
