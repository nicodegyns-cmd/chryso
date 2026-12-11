// pages/api/comptabilite/correct-prestation.js
// Correction manuelle des montants/heures d'une prestation facturée

const { getPool } = require('../../../services/db')
const { parseDecimal } = require('../../../lib/parseDecimal')

function toNum(v) {
  return parseDecimal(v)
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const pool = getPool()
  const {
    prestation_id,
    remuneration,
    garde_hours,
    sortie_hours,
    overtime_hours,
    reason,
  } = req.body || {}

  if (!prestation_id) return res.status(400).json({ error: 'prestation_id requis' })
  if (!reason || !String(reason).trim()) return res.status(400).json({ error: 'La raison est requise' })

  const remu = toNum(remuneration)
  if (remu === null || remu < 0) {
    return res.status(400).json({ error: 'Montant total invalide' })
  }

  try {
    const origRes = await pool.query(
      `SELECT p.id, p.user_id, p.invoice_number, p.status, p.comments,
              u.role AS user_role
       FROM prestations p
       LEFT JOIN users u ON p.user_id = u.id
       WHERE p.id = $1`,
      [prestation_id]
    )
    if (!origRes.rows.length) return res.status(404).json({ error: 'Prestation introuvable' })

    const orig = origRes.rows[0]
    if (!['Facturé', 'Payé'].includes(orig.status)) {
      return res.status(400).json({ error: 'Seules les prestations facturées ou payées peuvent être corrigées ici' })
    }

    const isMed = (orig.user_role || '').toUpperCase().includes('MED')
    const gH = toNum(garde_hours)
    const sH = toNum(sortie_hours)
    const oH = toNum(overtime_hours)
    const note = `[correction ${new Date().toISOString().slice(0, 10)}] ${String(reason).trim()}`

    const updateRes = await pool.query(
      `UPDATE prestations SET
         remuneration_infi = CASE WHEN $2::boolean THEN NULL ELSE $3::numeric END,
         remuneration_med  = CASE WHEN $2::boolean THEN $3::numeric ELSE NULL END,
         garde_hours       = COALESCE($4::numeric, garde_hours),
         sortie_hours      = COALESCE($5::numeric, sortie_hours),
         overtime_hours    = COALESCE($6::numeric, overtime_hours),
         comments          = COALESCE(comments, '') || CASE WHEN comments IS NULL OR comments = '' THEN $7 ELSE E'\\n' || $7 END,
         updated_at        = NOW()
       WHERE id = $1
       RETURNING id, remuneration_infi, remuneration_med, garde_hours, sortie_hours, overtime_hours, invoice_number`,
      [prestation_id, isMed, remu, gH, sH, oH, note]
    )

    return res.status(200).json({
      success: true,
      prestation: updateRes.rows[0],
      message: 'Correction enregistrée en base. Elle sera prise en compte à la prochaine extraction de facturation.',
    })
  } catch (e) {
    console.error('[correct-prestation]', e.message)
    return res.status(500).json({ error: 'Erreur serveur: ' + e.message })
  }
}
