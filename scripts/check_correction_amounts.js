const { getPool } = require('../services/db')
const { computePrestationLineTotal, isMedRole, calcGardeSortieAmounts } = require('../services/invoiceLineCalc')

async function main() {
  const p = getPool()
  const r = await p.query(`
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
      FROM activities act
      WHERE act.analytic_id = p.analytic_id
      ORDER BY act.id DESC
      LIMIT 1
    ) act_r ON TRUE
    WHERE p.id IN (817, 1070, 1031)
  `)

  for (const row of r.rows) {
    const isMed = isMedRole(row.user_role)
    console.log(JSON.stringify({
      id: row.id,
      pay_type: row.pay_type,
      rem_infi: row.remuneration_infi,
      rem_med: row.remuneration_med,
      garde_h: row.garde_hours,
      sortie_h: row.sortie_hours,
      hours: row.hours_actual,
      overtime: row.overtime_hours,
      act_garde_infi: row.act_garde_infi,
      act_sortie_infi: row.act_sortie_infi,
      computed: computePrestationLineTotal(row, isMed),
      calc: calcGardeSortieAmounts(row, isMed),
    }, null, 2))
  }
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
