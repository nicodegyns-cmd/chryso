/**
 * Recalcule les montants facture comme le PDF (export-single-invoice).
 */
const { computePrestationLineTotal } = require('./invoiceLineCalc')

async function enrichInvoicesWithAmounts(pool, invoices) {
  if (!Array.isArray(invoices) || invoices.length === 0) return invoices

  const allIds = []
  const invoiceNumbers = new Set()

  for (const inv of invoices) {
    if (inv.invoice_number) invoiceNumbers.add(inv.invoice_number)
    if (Array.isArray(inv.prestation_ids)) {
      for (const id of inv.prestation_ids) {
        const n = parseInt(id, 10)
        if (n) allIds.push(n)
      }
    }
  }

  const nums = [...invoiceNumbers]
  if (allIds.length === 0 && nums.length === 0) return invoices

  const prestRes = await pool.query(
    `
    SELECT
      p.*,
      u.role AS user_role,
      COALESCE(act_r.remuneration_sortie_infi, 0) AS act_sortie_infi,
      COALESCE(act_r.remuneration_sortie_med, 0) AS act_sortie_med,
      COALESCE(act_r.remuneration_infi, 0) AS act_garde_infi,
      COALESCE(act_r.remuneration_med, 0) AS act_garde_med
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
    WHERE COALESCE(p.status, '') != 'Annulé'
      AND (
        ($1::int[] IS NOT NULL AND array_length($1::int[], 1) > 0 AND p.id = ANY($1::int[]))
        OR ($2::text[] IS NOT NULL AND array_length($2::text[], 1) > 0 AND p.invoice_number = ANY($2::text[]))
        OR (
          $2::text[] IS NOT NULL AND array_length($2::text[], 1) > 0
          AND p.pdf_url IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM unnest($2::text[]) AS n(num)
            WHERE p.pdf_url ILIKE ('%' || n.num || '%')
          )
        )
      )
    `,
    [allIds.length ? allIds : null, nums.length ? nums : null]
  )

  const totalsByNumber = new Map()
  const expenseByNumber = new Map()

  const assignToInvoice = (invNum, p) => {
    const isMed = String(p.user_role || '').toUpperCase().includes('MED')
    const lineTotal = computePrestationLineTotal(p, isMed)
    const exp = Number(p.expense_amount || 0) + Number(p.travel_allowance || 0)
    totalsByNumber.set(invNum, (totalsByNumber.get(invNum) || 0) + lineTotal)
    expenseByNumber.set(invNum, (expenseByNumber.get(invNum) || 0) + exp)
  }

  for (const p of prestRes.rows) {
    if (p.invoice_number) {
      assignToInvoice(p.invoice_number, p)
      continue
    }
    for (const num of nums) {
      if (p.pdf_url && String(p.pdf_url).includes(num)) {
        assignToInvoice(num, p)
        break
      }
    }
  }

  // Archives : rattacher par numéro dans pdf_url même si invoice_number a changé
  for (const inv of invoices) {
    if (inv.source !== 'disk_archive' || !inv.invoice_number) continue
    const num = inv.invoice_number
    if (totalsByNumber.has(num)) continue
    for (const p of prestRes.rows) {
      if (p.pdf_url && String(p.pdf_url).includes(`facture-${num}-`)) {
        assignToInvoice(num, p)
      }
    }
  }

  return invoices.map((inv) => {
    const num = inv.invoice_number
    if (!num || !totalsByNumber.has(num)) return inv
    const total = +totalsByNumber.get(num).toFixed(2)
    const expense = +(expenseByNumber.get(num) || 0).toFixed(2)
    return {
      ...inv,
      amount: +(total - expense).toFixed(2),
      expense_amount: expense,
    }
  })
}

module.exports = { enrichInvoicesWithAmounts }
