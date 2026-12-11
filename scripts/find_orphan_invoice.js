const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')

const TARGET = process.argv[2] || '2026-20462'

async function main() {
  const pool = getPool()
  const exportsDir = path.join(process.cwd(), 'public', 'exports')

  console.log('\n=== Recherche facture', TARGET, '===\n')

  // 1. Fichier PDF individuel sur disque
  let diskFiles = []
  if (fs.existsSync(exportsDir)) {
    diskFiles = fs.readdirSync(exportsDir).filter((f) => f.includes(TARGET) && f.endsWith('.pdf'))
  }
  console.log('PDF individuels sur disque:', diskFiles.length ? diskFiles : '(aucun)')

  // 2. Compilations contenant ce numéro dans le nom de fichier
  const compilations = fs.existsSync(exportsDir)
    ? fs.readdirSync(exportsDir).filter((f) => f.startsWith('Compilation_Factures_') && f.endsWith('.pdf'))
    : []
  console.log('Compilations sur disque:', compilations.length)

  // 3. En base
  const inDb = await pool.query(
    `SELECT id, user_id, status, invoice_number, pdf_url, date
     FROM prestations WHERE invoice_number = $1`,
    [TARGET]
  )
  console.log('Prestations en base avec ce numéro:', inDb.rows.length)
  if (inDb.rows.length) console.log(inDb.rows)

  // 4. Plage de numéros autour
  const parts = TARGET.split('-')
  const seq = parseInt(parts[1], 10)
  const year = parts[0]
  const range = await pool.query(
    `SELECT invoice_number, COUNT(*) AS cnt,
            MIN(id) AS min_id, MAX(id) AS max_id,
            BOOL_OR(pdf_url IS NOT NULL AND pdf_url != '') AS has_pdf
     FROM prestations
     WHERE invoice_number LIKE $1
     GROUP BY invoice_number
     ORDER BY CAST(SPLIT_PART(invoice_number, '-', 2) AS INTEGER)`,
    [`${year}-%`]
  )
  const nums = range.rows.map((r) => parseInt(String(r.invoice_number).split('-')[1], 10))
  const maxNum = Math.max(...nums)
  const minNum = Math.min(...nums.filter((n) => n >= seq - 50))
  console.log(`\nNuméros en base: ${minNum} → ${maxNum} (${range.rows.length} factures distinctes)`)

  const missing = []
  for (let n = minNum; n <= Math.min(seq + 5, maxNum); n++) {
    const num = `${year}-${String(n).padStart(5, '0')}`
    if (!range.rows.find((r) => r.invoice_number === num)) missing.push(num)
  }
  if (missing.length) {
    console.log('\nNuméros MANQUANTS en base (trous dans la séquence):')
    console.log(missing.join(', '))
  }

  // 5. Si PDF sur disque, extraire timestamp et chercher prestations du même lot
  if (diskFiles.length > 0) {
    const f = diskFiles[0]
    const tsMatch = f.match(/-(\d{10,13})\.pdf$/)
    const ts = tsMatch ? parseInt(tsMatch[1], 10) : null
    const nameMatch = f.match(/^facture-\d{4}-\d+-(.+)-\d+\.pdf$/)
    const safeName = nameMatch ? nameMatch[1] : null
    console.log('\nFichier:', f)
    console.log('Timestamp PDF:', ts, ts ? new Date(ts).toISOString() : '')
    console.log('Nom extrait:', safeName)

    if (ts) {
      const batch = await pool.query(
        `SELECT id, user_id, invoice_number, status, pdf_url, date
         FROM prestations
         WHERE pdf_url IS NOT NULL
           AND SUBSTRING(pdf_url FROM '-([0-9]{10,13})\\.pdf') IS NOT NULL
           AND CAST(SUBSTRING(pdf_url FROM '-([0-9]{10,13})\\.pdf') AS BIGINT)
               BETWEEN $1 AND $2
         ORDER BY pdf_url, id`,
        [ts - 60000, ts + 60000]
      )
      console.log('\nPrestations du même lot (±60s):', batch.rows.length)
      batch.rows.forEach((r) => console.log(`  id=${r.id} inv=${r.invoice_number} status=${r.status}`))
    }
  }

  // 6. pdf_url pointant vers un fichier 20462
  const byUrl = await pool.query(
    `SELECT id, invoice_number, status, pdf_url FROM prestations
     WHERE pdf_url ILIKE $1`,
    [`%${TARGET}%`]
  )
  console.log('\nPrestations avec pdf_url contenant', TARGET + ':', byUrl.rows.length)
  if (byUrl.rows.length) console.log(byUrl.rows)

  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
