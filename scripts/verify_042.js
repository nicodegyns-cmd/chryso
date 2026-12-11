const { getPool } = require('../services/db')

;(async () => {
  const pool = getPool()
  const total = await pool.query('SELECT COUNT(*)::int AS n FROM activities')
  const withTravel = await pool.query('SELECT COUNT(*)::int AS n FROM activities WHERE enable_travel_allowance = TRUE')
  console.log('total', total.rows[0].n, 'with_travel', withTravel.rows[0].n)
  process.exit(0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
