/**
 * Détecte les prestations en double (même utilisateur + date + activité).
 *
 * Usage:
 *   node scripts/find_duplicate_prestations.js
 *   node scripts/find_duplicate_prestations.js --date=2026-06-26
 *   node scripts/find_duplicate_prestations.js --fix --dry-run
 *   node scripts/find_duplicate_prestations.js --fix
 */
const { getPool } = require('../services/db')

const dryRun = process.argv.includes('--dry-run')
const doFix = process.argv.includes('--fix')
const dateArg = process.argv.find((a) => a.startsWith('--date='))
const filterDate = dateArg ? dateArg.split('=')[1] : null

const STATUS_PRIORITY = {
  Payé: 5,
  Facturé: 4,
  'Envoyé à la facturation': 3,
  "En attente d'approbation": 2,
  "En attente d'envoie": 2,
  'À saisir': 1,
}

function pickKeeper(rows) {
  const sorted = [...rows].sort((a, b) => {
    const pa = STATUS_PRIORITY[a.status] || 0
    const pb = STATUS_PRIORITY[b.status] || 0
    if (pb !== pa) return pb - pa
    const ia = a.invoice_number ? 1 : 0
    const ib = b.invoice_number ? 1 : 0
    if (ib !== ia) return ib - ia
    return Number(a.id) - Number(b.id)
  })
  return { keep: sorted[0], cancel: sorted.slice(1) }
}

async function main() {
  const pool = getPool()
  const params = []
  let dateClause = ''
  if (filterDate) {
    params.push(filterDate)
    dateClause = `AND p.date = $${params.length}`
  }

  const dupes = await pool.query(
    `
    SELECT
      p.user_id,
      p.date,
      COALESCE(
        NULLIF(TRIM(p.ebrigade_activity_code), ''),
        NULLIF(TRIM(a.code), ''),
        p.analytic_id::text,
        'sans-activite'
      ) AS activity_key,
      COUNT(*)::int AS cnt,
      array_agg(p.id ORDER BY p.id) AS ids
    FROM prestations p
    LEFT JOIN analytics a ON p.analytic_id = a.id
    WHERE COALESCE(p.status, '') != 'Annulé'
      ${dateClause}
    GROUP BY p.user_id, p.date, activity_key
    HAVING COUNT(*) > 1
    ORDER BY p.date DESC, p.user_id
    `,
    params
  )

  if (dupes.rows.length === 0) {
    console.log('Aucun doublon trouvé.')
    return
  }

  console.log(`--- ${dupes.rows.length} groupe(s) de doublons ---\n`)

  let totalCancel = 0

  for (const group of dupes.rows) {
    const details = await pool.query(
      `
      SELECT p.id, p.status, p.hours_actual, p.garde_hours, p.sortie_hours, p.overtime_hours,
             p.invoice_number, p.created_at,
             u.first_name, u.last_name, u.email,
             COALESCE(p.ebrigade_activity_name, a.name) AS activity_name
      FROM prestations p
      LEFT JOIN users u ON p.user_id = u.id
      LEFT JOIN analytics a ON p.analytic_id = a.id
      WHERE p.id = ANY($1::bigint[])
      ORDER BY p.id
      `,
      [group.ids]
    )

    const { keep, cancel } = pickKeeper(details.rows)
    totalCancel += cancel.length

    const userLabel = `${keep.first_name || ''} ${keep.last_name || ''}`.trim() || keep.email
    console.log(
      `${userLabel} | ${group.date} | ${keep.activity_name || group.activity_key} | ${group.cnt} prestations`
    )
    for (const row of details.rows) {
      const mark = Number(row.id) === Number(keep.id) ? 'GARDER' : 'ANNULER'
      console.log(
        `  [${mark}] #${row.id} ${row.status} | ${row.hours_actual || 0}h réelles | créé ${row.created_at}`
      )
    }
    console.log('')

    if (doFix && cancel.length > 0) {
      for (const row of cancel) {
        const note = `[auto] Doublon annulé — prestation conservée #${keep.id}`
        if (dryRun) {
          console.log(`  (dry-run) UPDATE #${row.id} → Annulé`)
        } else {
          await pool.query(
            `UPDATE prestations SET status = 'Annulé', comments = COALESCE(comments, '') || $2, updated_at = NOW() WHERE id = $1`,
            [row.id, note]
          )
          console.log(`  ✓ #${row.id} annulé`)
        }
      }
    }
  }

  console.log(`Total prestations à annuler: ${totalCancel}`)
  if (!doFix) {
    console.log('\nPour corriger: node scripts/find_duplicate_prestations.js --fix --dry-run')
    console.log('Puis sans dry-run: node scripts/find_duplicate_prestations.js --fix')
  } else if (dryRun) {
    console.log('\n(dry-run — aucune modification en base)')
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
