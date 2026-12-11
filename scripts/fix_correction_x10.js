const { getPool } = require('../services/db')

async function main() {
  const p = getPool()
  // Jean-François Deby: 2275 → 227.50
  const a = await p.query(
    `UPDATE prestations
     SET remuneration_infi = 227.50, updated_at = NOW()
     WHERE id = 1070 AND remuneration_infi = 2275.00
     RETURNING id, remuneration_infi, pay_type`
  )
  console.log('fixed 1070', a.rows[0] || 'no change')

  // Brieuc: 2817.50 → 281.75 (même échelle x10 que l'avoir -281.75)
  const b = await p.query(
    `UPDATE prestations
     SET remuneration_infi = 281.75, updated_at = NOW()
     WHERE id = 1031 AND remuneration_infi = 2817.50
     RETURNING id, remuneration_infi, pay_type`
  )
  console.log('fixed 1031', b.rows[0] || 'no change')
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
