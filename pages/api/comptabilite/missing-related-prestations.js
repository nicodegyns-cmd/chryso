import { getPool } from '../../../services/db'

const MISSING_STATUSES = [
  "En attente d'approbation",
  "En attente d'envoie",
  'Envoyé à la facturation',
  'sent_to_billing',
  'A saisir',
  'À saisir',
]

/**
 * Find prestations for the same prestataire + analytic that are NOT in the current invoice
 * and still look like open/pending demandes (so the admin can catch missing lines while validating).
 *
 * POST body:
 * {
 *   user_id, analytic_id,
 *   exclude_ids: number[],
 *   date_from?: 'YYYY-MM-DD',
 *   date_to?: 'YYYY-MM-DD'
 * }
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const {
      user_id,
      analytic_id = null,
      exclude_ids = [],
      date_from = null,
      date_to = null,
    } = req.body || {}

    const userId = Number(user_id)
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'user_id requis' })
    }

    const exclude = (Array.isArray(exclude_ids) ? exclude_ids : [])
      .map(Number)
      .filter(Number.isFinite)

    const pool = getPool()
    const params = [userId]
    let sql = `
      SELECT
        p.id,
        p.date,
        p.status,
        p.invoice_number,
        p.hours_actual,
        p.garde_hours,
        p.sortie_hours,
        p.overtime_hours,
        p.ebrigade_activity_name,
        p.analytic_id,
        COALESCE(a.name, 'Non assigné') AS analytic_name,
        COALESCE(p.remuneration_infi, p.remuneration_med, 0) AS amount
      FROM prestations p
      LEFT JOIN analytics a ON a.id = p.analytic_id
      WHERE p.user_id = $1
        AND COALESCE(p.status, '') <> 'Annulé'
        AND COALESCE(p.status, '') <> 'Facturé'
        AND COALESCE(p.status, '') <> 'Payé'
        AND p.status = ANY($${params.length + 1}::text[])
    `
    params.push(MISSING_STATUSES)

    if (analytic_id === null || analytic_id === 'null' || analytic_id === '') {
      sql += ` AND p.analytic_id IS NULL`
    } else if (analytic_id !== undefined) {
      params.push(Number(analytic_id))
      sql += ` AND p.analytic_id = $${params.length}`
    }

    if (exclude.length) {
      params.push(exclude)
      sql += ` AND NOT (p.id = ANY($${params.length}::bigint[]))`
    }

    if (date_from) {
      params.push(date_from)
      sql += ` AND p.date::date >= $${params.length}`
    }
    if (date_to) {
      params.push(date_to)
      sql += ` AND p.date::date <= $${params.length}`
    }

    sql += ` ORDER BY p.date ASC, p.id ASC LIMIT 50`

    const q = await pool.query(sql, params)
    const rows = q.rows || []

    return res.status(200).json({
      missing: rows.map((r) => ({
        ...r,
        export_interrupted: !!(String(r.invoice_number || '').trim()) &&
          (r.status === 'Envoyé à la facturation' || r.status === 'sent_to_billing'),
      })),
      count: rows.length,
    })
  } catch (err) {
    console.error('[missing-related-prestations]', err.message)
    return res.status(500).json({ error: err.message || 'Erreur interne' })
  }
}
