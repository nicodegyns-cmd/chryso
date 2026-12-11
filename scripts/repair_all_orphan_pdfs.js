/**
 * Répare tous les PDF orphelins détectés par audit_orphan_invoices.js
 *
 * Usage:
 *   node scripts/repair_all_orphan_pdfs.js --dry-run
 *   node scripts/repair_all_orphan_pdfs.js
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const dryRun = process.argv.includes('--dry-run')
const exportsDir = path.join(process.cwd(), 'public', 'exports')
const linkScript = path.join(__dirname, 'link_orphan_pdf.js')

function parseFactureFilename(name) {
  const m = name.match(/^facture-(\d{4}-\d+)-(.+)-(\d{10,13})\.pdf$/)
  if (!m) return null
  return { filename: name, invoiceNumber: m[1], timestamp: parseInt(m[3], 10) }
}

async function main() {
  const { getPool } = require('../services/db')
  const pool = getPool()

  const diskFiles = fs.readdirSync(exportsDir)
    .filter((f) => f.startsWith('facture-') && f.endsWith('.pdf'))
    .map(parseFactureFilename)
    .filter(Boolean)

  const inDb = await pool.query(`
    SELECT pdf_url, invoice_number FROM prestations
    WHERE pdf_url IS NOT NULL AND pdf_url != ''
  `)
  const urlSet = new Set(inDb.rows.map((r) => r.pdf_url))

  const linkedInvFile = new Set()
  for (const row of inDb.rows) {
    if (!row.pdf_url || !row.invoice_number) continue
    const m = row.pdf_url.match(/[?&]file=([^&]+)/)
    if (m) linkedInvFile.add(`${row.invoice_number}::${decodeURIComponent(m[1])}`)
  }

  const orphans = diskFiles.filter((f) => {
    const pdfUrl = `/api/exports/download?file=${encodeURIComponent(f.filename)}`
    if (urlSet.has(pdfUrl)) return false
    if (linkedInvFile.has(`${f.invoiceNumber}::${f.filename}`)) return false
    return true
  })

  // Pour les doublons de numéro : ne garder que le plus récent non lié par numéro
  const byNum = new Map()
  for (const o of orphans) {
    if (!byNum.has(o.invoiceNumber)) byNum.set(o.invoiceNumber, [])
    byNum.get(o.invoiceNumber).push(o)
  }

  const toRepair = []
  for (const [, files] of byNum) {
    // Trier par timestamp décroissant — traiter tous les orphelins
    files.sort((a, b) => b.timestamp - a.timestamp)
    for (const f of files) {
      toRepair.push(f)
    }
  }

  console.log(`\n${dryRun ? '[DRY-RUN]' : '[REPAIR]'} ${toRepair.length} PDF orphelin(s) à traiter\n`)

  let ok = 0
  let fail = 0

  for (const f of toRepair) {
    const flag = dryRun ? '--dry-run' : ''
    console.log(`\n>>> ${f.filename}`)
    try {
      const out = execSync(`node "${linkScript}" "${f.filename}" ${flag}`, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      console.log(out)
      ok++
    } catch (e) {
      console.error('ERREUR:', e.stderr || e.message)
      fail++
    }
  }

  console.log('\n========================================')
  console.log(`Terminé: ${ok} OK, ${fail} erreur(s)`)
  if (dryRun) console.log('Relancez sans --dry-run pour appliquer.')
  process.exit(fail > 0 ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
