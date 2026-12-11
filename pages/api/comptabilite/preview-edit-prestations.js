const { getPool } = require('../../../services/db')
const { BILLABLE_STATUSES } = require('../../../services/invoiceExportGuards')

function toNum(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(String(v).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

/** Taux garde dérivé du montant stocké / heures d'ORIGINE (jamais les nouvelles heures). */
function deriveGardeRateFromOriginal(orig, isMed) {
  const origGH = Number(orig.garde_hours || 0)
  const origSH = Number(orig.sortie_hours || 0)
  const origHA = Number(orig.hours_actual || 0)
  const stored = isMed
    ? Number(orig.remuneration_med || orig.remuneration_infi || 0)
    : Number(orig.remuneration_infi || orig.remuneration_med || 0)
  const sortieRate = isMed
    ? Number(orig.remuneration_sortie_med || orig.act_sortie_med || orig.remuneration_sortie_infi || orig.act_sortie_infi || 0)
    : Number(orig.remuneration_sortie_infi || orig.act_sortie_infi || orig.remuneration_sortie_med || orig.act_sortie_med || 0)

  if (origGH > 0) {
    const sortieAmt = +(sortieRate * origSH).toFixed(2)
    if (stored > 0 && stored >= sortieAmt - 0.01) {
      return Number(((stored - sortieAmt) / origGH).toFixed(2))
    }
  } else if (origHA > 0 && stored > 0) {
    return Number((stored / origHA).toFixed(2))
  }

  return isMed
    ? Number(orig.act_garde_med || orig.act_garde_infi || 0)
    : Number(orig.act_garde_infi || orig.act_garde_med || 0)
}

function deriveSortieRateFromOriginal(orig, isMed) {
  return isMed
    ? Number(orig.remuneration_sortie_med || orig.act_sortie_med || orig.remuneration_sortie_infi || orig.act_sortie_infi || 0)
    : Number(orig.remuneration_sortie_infi || orig.act_sortie_infi || orig.remuneration_sortie_med || orig.act_sortie_med || 0)
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { updates, reason } = req.body || {}
  if (!Array.isArray(updates) || updates.length === 0) {
    return res.status(400).json({ error: 'updates requis' })
  }

  const pool = getPool()
  const note = reason && String(reason).trim()
    ? `[preview ${new Date().toISOString().slice(0, 10)}] ${String(reason).trim()}`
    : null

  try {
    const updated = []

    for (const row of updates) {
      const id = Number(row.id)
      if (!Number.isFinite(id)) {
        return res.status(400).json({ error: 'id prestation invalide' })
      }

      const origRes = await pool.query(
        `SELECT
           p.id, p.status, p.invoice_number, p.comments, p.user_id,
           p.garde_hours, p.sortie_hours, p.hours_actual, p.overtime_hours,
           p.remuneration_infi, p.remuneration_med,
           p.remuneration_sortie_infi, p.remuneration_sortie_med,
           p.expense_amount, p.travel_allowance, p.activity_id, p.analytic_id,
           u.role AS user_role,
           COALESCE(act_r.remuneration_infi, 0) AS act_garde_infi,
           COALESCE(act_r.remuneration_med, 0) AS act_garde_med,
           COALESCE(act_r.remuneration_sortie_infi, 0) AS act_sortie_infi,
           COALESCE(act_r.remuneration_sortie_med, 0) AS act_sortie_med
         FROM prestations p
         LEFT JOIN users u ON u.id = p.user_id
         LEFT JOIN LATERAL (
           SELECT remuneration_sortie_infi, remuneration_sortie_med, remuneration_infi, remuneration_med
           FROM activities
           WHERE (p.activity_id IS NOT NULL AND id = p.activity_id)
              OR (p.activity_id IS NULL AND analytic_id = p.analytic_id)
           ORDER BY date DESC NULLS LAST
           LIMIT 1
         ) act_r ON true
         WHERE p.id = $1`,
        [id]
      )
      if (!origRes.rows.length) {
        return res.status(404).json({ error: `Prestation #${id} introuvable` })
      }

      const orig = origRes.rows[0]
      const status = String(orig.status || '')
      const inv = String(orig.invoice_number || '').trim()

      if (!BILLABLE_STATUSES.includes(status) || !inv) {
        return res.status(409).json({
          error: 'prestation_not_in_preview',
          message: `Prestation #${id} — modification autorisée uniquement pendant la prévisualisation (à facturer + numéro provisoire)`,
        })
      }

      const isMed = String(orig.user_role || '').toUpperCase().includes('MED')
      let remu = toNum(row.remuneration)
      const gHIn = toNum(row.garde_hours)
      const sHIn = toNum(row.sortie_hours)
      const oH = toNum(row.overtime_hours)
      const hAIn = toNum(row.hours_actual)
      const exp = toNum(row.expense_amount)
      const travel = toNum(row.travel_allowance)
      const hourlyRateIn = toNum(row.hourly_rate)
      const sortieRateIn = toNum(row.sortie_rate)

      const hoursChanged = gHIn !== null || sHIn !== null || hAIn !== null
      const ratesChanged = hourlyRateIn !== null || sortieRateIn !== null

      const gH = gHIn !== null ? gHIn : Number(orig.garde_hours || 0)
      const sH = sHIn !== null ? sHIn : Number(orig.sortie_hours || 0)
      const hA = hAIn !== null ? hAIn : Number(orig.hours_actual || 0)

      // Taux ancrés : valeur envoyée, sinon dérivés des heures/montant D'ORIGINE (pas des nouvelles heures)
      const gardeRate = hourlyRateIn !== null
        ? hourlyRateIn
        : deriveGardeRateFromOriginal(orig, isMed)
      const sortieRate = sortieRateIn !== null
        ? sortieRateIn
        : deriveSortieRateFromOriginal(orig, isMed)

      // Heures ou taux changés → montant = taux × heures (le taux ne dépend jamais des nouvelles heures)
      if (hoursChanged || ratesChanged) {
        if (gH > 0 || sH > 0) {
          remu = +((gardeRate * gH) + (sortieRate * sH)).toFixed(2)
        } else if (hA > 0) {
          remu = +(gardeRate * hA).toFixed(2)
        }
      }

      const sets = []
      const params = []
      let idx = 1

      if (remu !== null) {
        if (remu < 0) return res.status(400).json({ error: 'Montant invalide' })
        sets.push(`remuneration_infi = CASE WHEN $${idx}::boolean THEN NULL ELSE $${idx + 1}::numeric END`)
        sets.push(`remuneration_med = CASE WHEN $${idx}::boolean THEN $${idx + 1}::numeric ELSE NULL END`)
        params.push(isMed, remu)
        idx += 2
      }
      if (sortieRateIn !== null) {
        if (sortieRateIn < 0) return res.status(400).json({ error: 'Taux sortie invalide' })
        sets.push(`remuneration_sortie_infi = CASE WHEN $${idx}::boolean THEN NULL ELSE $${idx + 1}::numeric END`)
        sets.push(`remuneration_sortie_med = CASE WHEN $${idx}::boolean THEN $${idx + 1}::numeric ELSE NULL END`)
        params.push(isMed, sortieRateIn)
        idx += 2
      }
      if (gHIn !== null) { sets.push(`garde_hours = $${idx++}`); params.push(gHIn) }
      if (sHIn !== null) { sets.push(`sortie_hours = $${idx++}`); params.push(sHIn) }
      if (oH !== null) { sets.push(`overtime_hours = $${idx++}`); params.push(oH) }
      if (hAIn !== null) { sets.push(`hours_actual = $${idx++}`); params.push(hAIn) }
      if (exp !== null) { sets.push(`expense_amount = $${idx++}`); params.push(exp) }
      if (travel !== null) { sets.push(`travel_allowance = $${idx++}`); params.push(travel) }
      if (note) {
        sets.push(`comments = COALESCE(comments, '') || CASE WHEN comments IS NULL OR comments = '' THEN $${idx} ELSE E'\\n' || $${idx} END`)
        params.push(note)
        idx++
      }

      if (sets.length === 0) continue

      sets.push('updated_at = NOW()')
      params.push(id)

      const updateRes = await pool.query(
        `UPDATE prestations SET ${sets.join(', ')} WHERE id = $${idx} RETURNING id, garde_hours, sortie_hours, overtime_hours, hours_actual, remuneration_infi, remuneration_med, remuneration_sortie_infi, remuneration_sortie_med, expense_amount, travel_allowance`,
        params
      )
      updated.push(updateRes.rows[0])
    }

    if (updated.length === 0) {
      return res.status(400).json({ error: 'Aucune modification à enregistrer' })
    }

    return res.status(200).json({ success: true, updated })
  } catch (err) {
    console.error('[preview-edit-prestations]', err.message)
    return res.status(500).json({ error: err.message || 'Erreur interne' })
  }
}
