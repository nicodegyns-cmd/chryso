const { getPool } = require('../services/db')
const { ensureTables, getAssignmentById, regenerateAssignmentPdf, rowsOf } = require('../services/documentTemplates')

async function main() {
  const pool = getPool()
  await ensureTables(pool)
  const q = await pool.query(
    `SELECT a.id, t.name
     FROM document_assignments a
     JOIN document_templates t ON t.id = a.template_id
     WHERE a.status = 'signed'
     ORDER BY a.id`
  )
  const rows = rowsOf(q)
  console.log(`Signed documents: ${rows.length}`)
  for (const row of rows) {
    const assignment = await getAssignmentById(pool, row.id)
    if (!assignment) continue
    await regenerateAssignmentPdf(pool, assignment)
    console.log(`OK #${row.id} ${row.name}`)
  }
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
