/**
 * Requête partagée pour lister les factures (admin + utilisateur).
 *
 * Règle de visibilité (compatible anciennes factures) :
 * - pdf_url renseigné (prestation-*.pdf, facture-*.pdf, etc.), OU
 * - numéro de facture + statut Facturé/Payé.
 */

function isInvoicedStatusClause(alias = 'p') {
  return `(
    LOWER(COALESCE(${alias}.status, '')) LIKE 'factur%'
    OR LOWER(COALESCE(${alias}.status, '')) LIKE 'pay%'
    OR LOWER(COALESCE(${alias}.status, '')) IN ('invoiced', 'paid')
  )`
}

/** Facture visible : PDF généré OU statut Facturé/Payé. */
function isAccessibleInvoiceClause(alias = 'p') {
  return `(
    (
      ${alias}.pdf_url IS NOT NULL AND TRIM(${alias}.pdf_url) != ''
    )
    OR ${isInvoicedStatusClause(alias)}
  )`
}

function buildInvoiceListSql({ userId = null } = {}) {
  const params = []
  let userClause = ''
  if (userId != null) {
    params.push(userId)
    userClause = ` AND p.user_id = $${params.length}`
  }

  const sql = `
    SELECT
      MIN(p.id) AS id,
      ARRAY_AGG(p.id ORDER BY p.id) AS prestation_ids,
      COALESCE(
        NULLIF(TRIM(MAX(p.invoice_number)), ''),
        MAX((regexp_match(p.pdf_url, 'facture-([0-9]{4}-[0-9]+)'))[1])
      ) AS invoice_number,
      MAX(p.pdf_url) FILTER (
        WHERE p.pdf_url IS NOT NULL AND TRIM(p.pdf_url) != ''
      ) AS pdf_url,
      MIN(p.user_id) AS user_id,
      MIN(p.analytic_id) AS analytic_id,
      SUM(
        CASE
          WHEN (COALESCE(act_rate.remuneration_infi, 0) > 0 OR COALESCE(act_rate.remuneration_med, 0) > 0)
               AND (COALESCE(p.garde_hours, 0) + COALESCE(p.sortie_hours, 0) + COALESCE(p.hours_actual, 0)) > 0 THEN
            CASE WHEN u.role ILIKE '%MED%' THEN
              (COALESCE(p.garde_hours, 0) + COALESCE(p.hours_actual, 0))
                * COALESCE(act_rate.remuneration_med, act_rate.remuneration_infi, 0)
              + COALESCE(p.sortie_hours, 0)
                * COALESCE(act_rate.remuneration_sortie_med, act_rate.remuneration_sortie_infi, act_rate.remuneration_med, act_rate.remuneration_infi, 0)
              + COALESCE(p.overtime_hours, 0)
                * COALESCE(act_rate.remuneration_med, act_rate.remuneration_infi, 0)
            ELSE
              (COALESCE(p.garde_hours, 0) + COALESCE(p.hours_actual, 0))
                * COALESCE(act_rate.remuneration_infi, act_rate.remuneration_med, 0)
              + COALESCE(p.sortie_hours, 0)
                * COALESCE(act_rate.remuneration_sortie_infi, act_rate.remuneration_sortie_med, act_rate.remuneration_infi, act_rate.remuneration_med, 0)
              + COALESCE(p.overtime_hours, 0)
                * COALESCE(act_rate.remuneration_infi, act_rate.remuneration_med, 0)
            END
          ELSE
            COALESCE(NULLIF(p.remuneration_infi, 0), p.remuneration_med, 0)
        END
      ) AS amount,
      SUM(COALESCE(p.expense_amount, 0)) AS expense_amount,
      MAX(p.status) AS status,
      MAX(p.created_at) AS created_at,
      MIN(p.date) AS date_min,
      MAX(p.date) AS date,
      MIN(a.name) AS analytic_name,
      MIN(a.code) AS analytic_code,
      MIN(u.first_name) AS first_name,
      MIN(u.last_name) AS last_name,
      MIN(u.email) AS email,
      MIN(u.company) AS company_name,
      TRIM(CONCAT(MIN(u.first_name), ' ', MIN(u.last_name))) AS user_name
    FROM prestations p
    LEFT JOIN users u ON p.user_id = u.id
    LEFT JOIN analytics a ON p.analytic_id = a.id
    LEFT JOIN LATERAL (
      SELECT act.remuneration_infi, act.remuneration_med, act.remuneration_sortie_infi, act.remuneration_sortie_med
      FROM activities act
      WHERE act.analytic_id = p.analytic_id
      ORDER BY act.date DESC
      LIMIT 1
    ) act_rate ON TRUE
    WHERE COALESCE(p.status, '') != 'Annulé'
      ${userClause}
      AND ${isAccessibleInvoiceClause('p')}
      AND (
        (p.invoice_number IS NOT NULL AND TRIM(p.invoice_number) != '')
        OR (p.pdf_url IS NOT NULL AND TRIM(p.pdf_url) != '')
      )
    GROUP BY COALESCE(
      NULLIF(TRIM(p.invoice_number), ''),
      (regexp_match(p.pdf_url, 'facture-([0-9]{4}-[0-9]+)'))[1],
      p.pdf_url
    )
    ORDER BY MAX(p.date) DESC NULLS LAST, MIN(p.id) DESC
  `

  return { sql, params }
}

module.exports = {
  buildInvoiceListSql,
  isInvoicedStatusClause,
  isAccessibleInvoiceClause,
}
