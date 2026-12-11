const { getPool } = require('./services/db')
const pool = getPool()

async function main() {
  // Find batches where many prestations were invoiced at the same time (the failed export)
  const { rows } = await pool.query(`
    SELECT 
      date_trunc('hour', p.updated_at) AS batch_hour,
      COUNT(*) AS nb,
      array_agg(DISTINCT COALESCE(a.name, 'Non assigné') ORDER BY COALESCE(a.name, 'Non assigné')) AS analytics,
      MIN(p.date::date) AS earliest_prestation,
      MAX(p.date::date) AS latest_prestation
    FROM prestations p
    LEFT JOIN analytics a ON p.analytic_id = a.id
    WHERE p.status = 'Facturé'
    GROUP BY date_trunc('hour', p.updated_at)
    HAVING COUNT(*) >= 3
    ORDER BY batch_hour DESC
    LIMIT 20
  `)

  if (rows.length === 0) {
    console.log('Aucun lot trouvé (>= 3 prestations dans la même heure)')
    process.exit(0)
  }

  console.log('=== Lots de facturation par heure (>= 3 prestations) ===\n')
  rows.forEach(r => {
    console.log(`[${r.batch_hour?.toISOString().slice(0,16)}] ${r.nb} prestations`)
    console.log(`  Analytiques: ${r.analytics.join(', ')}`)
    console.log(`  Prestations du: ${r.earliest_prestation} au ${r.latest_prestation}`)
    console.log()
  })

  process.exit(0)
}

main().catch(e => { console.error(e.message); process.exit(1) })
