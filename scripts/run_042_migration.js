const { getPool } = require('../services/db')

;(async () => {
  const pool = getPool()
  await pool.query(`
    ALTER TABLE activities
    ADD COLUMN IF NOT EXISTS enable_travel_allowance BOOLEAN NOT NULL DEFAULT FALSE
  `)
  const r = await pool.query(`
    UPDATE activities
    SET enable_travel_allowance = TRUE
    WHERE enable_travel_allowance = FALSE
      AND (
        LOWER(COALESCE(pay_type, '')) LIKE '%aps%'
        OR LOWER(COALESCE(ebrigade_activity_type, '')) LIKE '%aps%'
      )
  `)
  console.log('migration ok, aps updated:', r.rowCount)
  process.exit(0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
