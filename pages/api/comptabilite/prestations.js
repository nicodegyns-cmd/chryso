// pages/api/comptabilite/prestations.js
import { getPool } from '../../../services/db'
const { computePrestationLineTotal, isMedRole } = require('../../../services/invoiceLineCalc')

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const pool = getPool()
    const { status, date_from, date_to, invoice_number, updated_from, updated_to, pdf_ts_min, pdf_ts_max } = req.query

    let sql = `
      SELECT
        p.id,
        p.user_id,
        p.analytic_id,
        p.ebrigade_activity_code,
        p.ebrigade_activity_name,
        COALESCE(a.name, 'Non assigné') AS analytic_name,
        COALESCE(a.code, '') AS analytic_code,
        COALESCE(act_direct.pay_type, act_analytic.pay_type) AS activity_type,
        p.overtime_hours,
        p.hours_actual,
        p.garde_hours,
        p.sortie_hours,
        p.remuneration_infi,
        p.remuneration_med,
        p.remuneration_sortie_infi,
        p.remuneration_sortie_med,
        p.expense_amount,
        p.travel_allowance,
        p.pay_type,
        p.date,
        p.status,
        p.created_at,
        p.pdf_url,
        p.invoice_number,
        u.first_name,
        u.last_name,
        u.email,
        u.role AS user_role,
        CONCAT(u.first_name, ' ', u.last_name) as user_name,
        COALESCE(act_r.remuneration_sortie_infi, 0) AS act_sortie_infi,
        COALESCE(act_r.remuneration_sortie_med, 0) AS act_sortie_med,
        COALESCE(act_r.remuneration_infi, 0) AS act_garde_infi,
        COALESCE(act_r.remuneration_med, 0) AS act_garde_med
      FROM prestations p
      LEFT JOIN users u ON p.user_id = u.id
      LEFT JOIN analytics a ON p.analytic_id = a.id
      LEFT JOIN activities act_direct ON p.activity_id = act_direct.id
      LEFT JOIN LATERAL (
        SELECT id, remuneration_infi, remuneration_med, remuneration_sortie_infi, remuneration_sortie_med, pay_type
        FROM activities
        WHERE analytic_id = p.analytic_id
          AND p.activity_id IS NULL
          AND p.analytic_id IS NOT NULL
        ORDER BY date DESC NULLS LAST
        LIMIT 1
      ) act_analytic ON true
      LEFT JOIN LATERAL (
        SELECT remuneration_sortie_infi, remuneration_sortie_med, remuneration_infi, remuneration_med
        FROM activities
        WHERE (p.activity_id IS NOT NULL AND id = p.activity_id)
           OR (p.activity_id IS NULL AND analytic_id = p.analytic_id)
        ORDER BY date DESC NULLS LAST
        LIMIT 1
      ) act_r ON true
      WHERE 1=1
    `
    const params = []

    if (status && status !== 'all') {
      if (status === 'sent_to_billing' || status === 'Envoyé à la facturation') {
        params.push('Envoyé à la facturation')
        params.push('sent_to_billing')
        sql += ` AND p.status IN ($${params.length - 1}, $${params.length})`
        // Include interrupted exports (invoice_number set but still "Envoyé…") so admins can recover them.
        // Clean pending rows have empty invoice_number; UI separates the two.
      } else if (status === 'invoiced' || status === 'Facturé') {
        params.push('Facturé')
        sql += ` AND p.status = $${params.length}`
      } else if (status === 'paid' || status === 'Payé') {
        params.push('Payé')
        sql += ` AND p.status = $${params.length}`
      }
    } else if (!status) {
      params.push('Envoyé à la facturation')
      params.push('sent_to_billing')
      sql += ` AND p.status IN ($${params.length - 1}, $${params.length})`
    }

    if (date_from) {
      params.push(date_from)
      sql += ` AND p.date::date >= $${params.length}`
    }
    if (date_to) {
      params.push(date_to)
      sql += ` AND p.date::date <= $${params.length}`
    }

    if (updated_from) {
      params.push(updated_from)
      sql += ` AND p.updated_at::date >= $${params.length}`
    }
    if (updated_to) {
      params.push(updated_to)
      sql += ` AND p.updated_at::date <= $${params.length}`
    }

    if (pdf_ts_min && pdf_ts_max) {
      params.push(parseInt(pdf_ts_min))
      params.push(parseInt(pdf_ts_max))
      sql += ` AND SUBSTRING(p.pdf_url FROM '-([0-9]{10,13})\.pdf') IS NOT NULL`
      sql += ` AND CAST(SUBSTRING(p.pdf_url FROM '-([0-9]{10,13})\.pdf') AS BIGINT) BETWEEN $${params.length - 1} AND $${params.length}`
    }

    if (invoice_number) {
      params.push(`%${invoice_number}%`)
      sql += ` AND p.invoice_number ILIKE $${params.length}`
    }

    sql += ` ORDER BY p.date DESC, p.created_at DESC`

    const result = await pool.query(sql, params)
    const prestations = (result.rows || result[0] || []).map((p) => {
      const billableStatus = p.status === 'Envoyé à la facturation' || p.status === 'sent_to_billing'
      const hasInvoiceNumber = !!String(p.invoice_number || '').trim()
      return {
        ...p,
        remuneration: computePrestationLineTotal(p, isMedRole(p.user_role)),
        export_interrupted: billableStatus && hasInvoiceNumber,
      }
    })

    return res.status(200).json(prestations)
  } catch (err) {
    console.error('[api/comptabilite/prestations]', err)
    return res.status(500).json({ error: err.message })
  }
}
