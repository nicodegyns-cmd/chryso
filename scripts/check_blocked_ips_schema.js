const { getPool } = require('../services/db')

async function main() {
  const pool = getPool()
  const cols = await pool.query(`
    SELECT column_name, data_type, is_nullable
    FROM information_schema.columns
    WHERE table_name = 'blocked_ips'
    ORDER BY ordinal_position
  `)
  const indexes = await pool.query(`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE tablename = 'blocked_ips'
  `)
  const constraints = await pool.query(`
    SELECT conname, contype, pg_get_constraintdef(oid) AS def
    FROM pg_constraint
    WHERE conrelid = 'blocked_ips'::regclass
  `)
  console.log(JSON.stringify({
    cols: cols.rows,
    indexes: indexes.rows,
    constraints: constraints.rows,
  }, null, 2))

  try {
    await pool.query(
      `INSERT INTO blocked_ips (ip_address, reason, blocked_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (ip_address) DO UPDATE SET reason = $2
       RETURNING *`,
      ['203.0.113.99', 'schema-test', 'test']
    )
    await pool.query(`DELETE FROM blocked_ips WHERE ip_address = '203.0.113.99'`)
    console.log('ON CONFLICT ok')
  } catch (e) {
    console.log('ON CONFLICT failed:', e.message)
  }
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
