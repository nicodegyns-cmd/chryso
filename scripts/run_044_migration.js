/** Run sql/044 document templates */
const { getPool } = require('../services/db')
const { ensureTables } = require('../services/documentTemplates')

async function main() {
  const pool = getPool()
  await ensureTables(pool)
  console.log('OK: document_templates + document_assignments + document_requests')
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
