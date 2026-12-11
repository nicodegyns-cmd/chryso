const fs = require('fs')
const path = require('path')
const { isDisponibilitesEnabled } = require('./disponibilites')

function featureDisabledResponse(res) {
  return res.status(404).json({ error: 'feature_disabled', message: 'Module non activé' })
}

async function ensureDeparturePointsTable(pool) {
  const check = await pool.query(`
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'establishment_departure_points'
    LIMIT 1
  `)
  if (check.rows?.length) return

  const sqlPath = path.join(process.cwd(), 'sql', '032_create_establishment_departure_points.sql')
  const sql = fs.readFileSync(sqlPath, 'utf8')
  const statements = sql
    .split(';')
    .map(s => s.replace(/^--[^\n]*\n?/gm, '').trim())
    .filter(s => s.length > 0)

  for (const statement of statements) {
    await pool.query(statement)
  }
}

module.exports = {
  isEtablissementEnabled: isDisponibilitesEnabled,
  featureDisabledResponse,
  ensureDeparturePointsTable,
}
