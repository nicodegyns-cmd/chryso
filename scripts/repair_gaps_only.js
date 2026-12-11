/**
 * Répare UNIQUEMENT les numéros de facture absents en base
 * (trou dans la séquence — pas les doublons d'exports ratés).
 *
 * Usage:
 *   node scripts/repair_gaps_only.js --dry-run
 *   node scripts/repair_gaps_only.js
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')
const { getPool } = require('../services/db')

const dryRun = process.argv.includes('--dry-run')
const exportsDir = path.join(process.cwd(), 'public', 'exports')
const linkScript = path.join(__dirname, 'link_orphan_pdf.js')

function parseFactureFilename(name) {
  const m = name.match(/^facture-(\d{4}-\d+)-(.+)-(\d{10,13})\.pdf$/)
  if (!m) return null
  return {
    filename: name,
    invoiceNumber: m[1],
    safeName: m[2],
    timestamp: parseInt(m[3], 10),
    pdfUrl: `/api/exports/download?file=${encodeURIComponent(name)}`,
  }
}

async function main() {
  const pool = getPool()

  const diskFiles = fs.readdirSync(exportsDir)
    .filter((f) => f.startsWith('facture-') && f.endsWith('.pdf'))
    .map(parseFactureFilename)
    .filter(Boolean)

  const inDb = await pool.query(`
    SELECT pdf_url, invoice_number FROM prestations
    WHERE (pdf_url IS NOT NULL AND pdf_url != '')
       OR (invoice_number IS NOT NULL AND TRIM(invoice_number) != '')
  `)

  const urlSet = new Set(inDb.rows.filter((r) => r.pdf_url).map((r) => r.pdf_url))
  const invInDb = new Set(inDb.rows.filter((r) => r.invoice_number).map((r) => r.invoice_number))

  const orphans = diskFiles.filter((f) => !urlSet.has(f.pdfUrl))

  // Grouper orphelins par numéro de facture
  const orphansByNum = new Map()
  for (const f of orphans) {
    if (!orphansByNum.has(f.invoiceNumber)) orphansByNum.set(f.invoiceNumber, [])
    orphansByNum.get(f.invoiceNumber).push(f)
  }

  // Numéros présents sur disque (orphelins) mais ABSENTS de la base
  const gaps = [...orphansByNum.keys()]
    .filter((num) => !invInDb.has(num))
    .sort((a, b) => parseInt(a.split('-')[1], 10) - parseInt(b.split('-')[1], 10))

  console.log('\n========================================')
  console.log(' RÉPARATION CIBLÉE — TROUS UNIQUEMENT')
  console.log('========================================\n')
  console.log('Mode:', dryRun ? 'DRY-RUN' : 'APPLICATION')
  console.log('PDF orphelins total     :', orphans.length)
  console.log('Numéros absents en base :', gaps.length)
  console.log('')

  if (gaps.length === 0) {
    console.log('✅ Aucun trou à réparer — tous les numéros orphelins ont déjà une entrée en base.')
    console.log('   Les autres orphelins sont des doublons d\'exports ratés (ignorés).')
    process.exit(0)
  }

  // Pour chaque trou : prendre le PDF le plus récent (dernier export tenté)
  const toRepair = gaps.map((num) => {
    const files = orphansByNum.get(num)
    files.sort((a, b) => b.timestamp - a.timestamp)
    return files[0]
  })

  console.log('Factures à rattacher :\n')
  toRepair.forEach((f) => {
    console.log(`  ${f.invoiceNumber} → ${f.filename}`)
    console.log(`    ${f.safeName.replace(/_/g, ' ')} — ${new Date(f.timestamp).toLocaleString('fr-FR')}`)
  })
  console.log('')

  let ok = 0
  let fail = 0

  for (const f of toRepair) {
    console.log(`\n>>> ${f.invoiceNumber}`)
    try {
      const flag = dryRun ? '--dry-run' : ''
      const out = execSync(`node "${linkScript}" "${f.filename}" ${flag}`, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      console.log(out.trim())
      ok++
    } catch (e) {
      console.error('ERREUR:', (e.stderr || e.message).trim())
      fail++
    }
  }

  console.log('\n========================================')
  console.log(`Terminé: ${ok} OK, ${fail} erreur(s)`)
  if (dryRun) console.log('Relancez sans --dry-run pour appliquer.')
  console.log('========================================\n')

  process.exit(fail > 0 ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
