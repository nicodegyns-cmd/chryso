const { getPool } = require('../services/db')
const { ensureDispatcherTermsColumns } = require('../services/dispatcherActivity')

async function main() {
  const pool = getPool()
  await ensureDispatcherTermsColumns(pool)
  console.log('OK: dispatcher terms columns')
  process.exit(0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
