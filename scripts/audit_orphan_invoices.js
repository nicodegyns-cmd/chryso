/**
 * Audit : PDF factures sur disque vs base de données
 *
 * Usage:
 *   node scripts/audit_orphan_invoices.js
 *   node scripts/audit_orphan_invoices.js --fix-dry-run
 */
const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')

const dryRunOnly = process.argv.includes('--fix-dry-run')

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
  const exportsDir = path.join(process.cwd(), 'public', 'exports')

  if (!fs.existsSync(exportsDir)) {
    console.error('Dossier exports introuvable:', exportsDir)
    process.exit(1)
  }

  const diskFiles = fs.readdirSync(exportsDir)
    .filter((f) => f.startsWith('facture-') && f.endsWith('.pdf'))
    .map(parseFactureFilename)
    .filter(Boolean)

  console.log('\n========================================')
  console.log(' AUDIT FACTURES ORPHELINES')
  console.log('========================================\n')
  console.log('PDF individuels sur disque:', diskFiles.length)

  // Tous les pdf_url et invoice_number en base
  const inDb = await pool.query(`
    SELECT
      invoice_number,
      pdf_url,
      COUNT(*) AS prestation_count,
      ARRAY_AGG(id ORDER BY id) AS ids
    FROM prestations
    WHERE (pdf_url IS NOT NULL AND pdf_url != '')
       OR (invoice_number IS NOT NULL AND TRIM(invoice_number) != '')
    GROUP BY invoice_number, pdf_url
  `)

  const urlSet = new Set()
  const invMap = new Map() // invoice_number -> [{pdf_url, count, ids}]
  for (const row of inDb.rows) {
    if (row.pdf_url) urlSet.add(row.pdf_url)
    const inv = row.invoice_number
    if (!inv) continue
    if (!invMap.has(inv)) invMap.set(inv, [])
    invMap.get(inv).push(row)
  }

  // 1. PDF sur disque sans lien en base
  const orphans = []
  const linked = []

  for (const f of diskFiles) {
    const byUrl = urlSet.has(f.pdfUrl)
    const byInv = invMap.has(f.invoiceNumber)
    const invRows = invMap.get(f.invoiceNumber) || []
    const invLinkedToThisFile = invRows.some((r) => r.pdf_url === f.pdfUrl)

    if (!byUrl && !invLinkedToThisFile) {
      orphans.push(f)
    } else {
      linked.push({ ...f, linkedByUrl: byUrl, linkedByInv: invLinkedToThisFile })
    }
  }

  console.log('Liés en base          :', linked.length)
  console.log('ORPHELINS (disk only) :', orphans.length)

  if (orphans.length > 0) {
    console.log('\n--- PDF orphelins (sur disque, pas en base) ---\n')
    // Grouper par numéro de facture
    const byNum = new Map()
    for (const o of orphans) {
      if (!byNum.has(o.invoiceNumber)) byNum.set(o.invoiceNumber, [])
      byNum.get(o.invoiceNumber).push(o)
    }

    const sortedNums = [...byNum.keys()].sort(
      (a, b) => parseInt(a.split('-')[1], 10) - parseInt(b.split('-')[1], 10)
    )

    for (const num of sortedNums) {
      const files = byNum.get(num)
      console.log(`\n📄 ${num} (${files.length} fichier(s))`)
      for (const f of files) {
        console.log(`   ${f.filename}`)
        console.log(`   Fournisseur: ${f.safeName.replace(/_/g, ' ')}`)
        console.log(`   Date export: ${new Date(f.timestamp).toLocaleString('fr-FR')}`)
      }
    }

    console.log('\n--- Commandes de réparation (une par fichier) ---\n')
    for (const o of orphans) {
      console.log(`node scripts/link_orphan_pdf.js ${o.filename} --dry-run`)
    }
  }

  // 2. Numéros en base sans PDF sur disque
  const missingOnDisk = []
  for (const row of inDb.rows) {
    if (!row.pdf_url) continue
    const fileParam = row.pdf_url.match(/[?&]file=([^&]+)/)
    const fname = fileParam ? decodeURIComponent(fileParam[1]) : null
    if (!fname) continue
    const fp = path.join(exportsDir, fname)
    if (!fs.existsSync(fp)) {
      missingOnDisk.push({
        invoice_number: row.invoice_number,
        pdf_url: row.pdf_url,
        filename: fname,
        prestation_count: row.prestation_count,
      })
    }
  }

  console.log('\n--- PDF en base mais fichier MANQUANT sur disque ---')
  console.log('Count:', missingOnDisk.length)
  if (missingOnDisk.length > 0) {
    missingOnDisk.slice(0, 30).forEach((r) => {
      console.log(`  ${r.invoice_number} → ${r.filename} (${r.prestation_count} prest.)`)
    })
    if (missingOnDisk.length > 30) console.log(`  ... et ${missingOnDisk.length - 30} autres`)
  }

  // 3. Doublons de numéro sur disque (même invoice_number, fichiers différents)
  const diskByNum = new Map()
  for (const f of diskFiles) {
    if (!diskByNum.has(f.invoiceNumber)) diskByNum.set(f.invoiceNumber, [])
    diskByNum.get(f.invoiceNumber).push(f)
  }
  const diskDuplicates = [...diskByNum.entries()].filter(([, files]) => files.length > 1)

  console.log('\n--- Numéros dupliqués sur DISQUE (plusieurs PDF) ---')
  console.log('Count:', diskDuplicates.length)
  diskDuplicates.forEach(([num, files]) => {
    console.log(`\n  ${num}:`)
    files.forEach((f) => {
      const linked = urlSet.has(f.pdfUrl)
      console.log(`    ${linked ? '✓ lié' : '✗ orphelin'}  ${f.filename}`)
    })
  })

  // 4. Trous dans la séquence en base (année courante)
  const year = new Date().getFullYear()
  const seqRes = await pool.query(`
    SELECT invoice_number
    FROM prestations
    WHERE invoice_number LIKE $1
    GROUP BY invoice_number
    ORDER BY CAST(SPLIT_PART(invoice_number, '-', 2) AS INTEGER)
  `, [`${year}-%`])

  const seqNums = seqRes.rows.map((r) => parseInt(r.invoice_number.split('-')[1], 10))
  const gaps = []
  if (seqNums.length > 0) {
    const min = seqNums[0]
    const max = seqNums[seqNums.length - 1]
    const set = new Set(seqNums)
    for (let n = min; n <= max; n++) {
      if (!set.has(n)) gaps.push(`${year}-${String(n).padStart(5, '0')}`)
    }
  }

  console.log(`\n--- Trous dans la séquence ${year}-***** en BASE ---`)
  console.log('Count:', gaps.length)
  if (gaps.length > 0) {
    // Croiser avec orphelins disque
    const orphanNums = new Set(orphans.map((o) => o.invoiceNumber))
    const gapsWithOrphanPdf = gaps.filter((g) => orphanNums.has(g))
    const gapsWithoutPdf = gaps.filter((g) => !orphanNums.has(g))

    console.log('\n  Trous avec PDF orphelin sur disque (réparables):', gapsWithOrphanPdf.length)
    gapsWithOrphanPdf.forEach((g) => console.log(`    ${g}`))

    console.log('\n  Trous SANS PDF sur disque (numéro sauté ou jamais généré):', gapsWithoutPdf.length)
    if (gapsWithoutPdf.length <= 40) {
      gapsWithoutPdf.forEach((g) => console.log(`    ${g}`))
    } else {
      gapsWithoutPdf.slice(0, 20).forEach((g) => console.log(`    ${g}`))
      console.log(`    ... et ${gapsWithoutPdf.length - 20} autres`)
    }
  }

  // 5. Résumé
  console.log('\n========================================')
  console.log(' RÉSUMÉ')
  console.log('========================================')
  console.log(`PDF orphelins à rattacher     : ${orphans.length}`)
  console.log(`PDF en base, fichier absent   : ${missingOnDisk.length}`)
  console.log(`Numéros dupliqués sur disque  : ${diskDuplicates.length}`)
  console.log(`Trous séquence en base        : ${gaps.length}`)
  console.log(`Trous avec PDF réparable      : ${gaps.filter((g) => orphans.some((o) => o.invoiceNumber === g)).length}`)
  console.log('')

  if (orphans.length > 0) {
    console.log('Pour tout réparer en masse (dry-run d\'abord):')
    console.log('  node scripts/repair_all_orphan_pdfs.js --dry-run')
    console.log('  node scripts/repair_all_orphan_pdfs.js')
  }

  process.exit(0)
}

main().catch((e) => {
  console.error('❌', e)
  process.exit(1)
})
