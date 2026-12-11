/**
 * Supprime les PDF orphelins qui sont des doublons
 * (le numéro existe déjà en base avec un autre PDF lié).
 *
 * Usage:
 *   node scripts/cleanup_orphan_pdfs.js --dry-run
 *   node scripts/cleanup_orphan_pdfs.js
 */
const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')

const dryRun = process.argv.includes('--dry-run')
const exportsDir = path.join(process.cwd(), 'public', 'exports')

async function main() {
  const pool = getPool()
  const diskFiles = fs.readdirSync(exportsDir).filter((f) => f.startsWith('facture-') && f.endsWith('.pdf'))

  const inDb = await pool.query(
    `SELECT pdf_url FROM prestations WHERE pdf_url IS NOT NULL AND pdf_url != ''`
  )
  const urlSet = new Set(inDb.rows.map((r) => r.pdf_url))

  const toDelete = []
  const toKeep = []

  for (const f of diskFiles) {
    const pdfUrl = `/api/exports/download?file=${encodeURIComponent(f)}`
    if (urlSet.has(pdfUrl)) {
      toKeep.push(f)
    } else {
      toDelete.push(f)
    }
  }

  console.log('\n========================================')
  console.log(' NETTOYAGE PDF ORPHELINS')
  console.log('========================================\n')
  console.log('Mode          :', dryRun ? 'DRY-RUN' : 'SUPPRESSION')
  console.log('PDF liés      :', toKeep.length)
  console.log('PDF orphelins :', toDelete.length)
  console.log('Espace libéré :', (toDelete.reduce((s, f) => {
    try { return s + fs.statSync(path.join(exportsDir, f)).size } catch { return s }
  }, 0) / 1024 / 1024).toFixed(1), 'Mo')
  console.log('')

  if (toDelete.length === 0) {
    console.log('Rien à supprimer.')
    process.exit(0)
  }

  if (dryRun) {
    console.log('Exemples (20 premiers) :')
    toDelete.slice(0, 20).forEach((f) => console.log('  ', f))
    if (toDelete.length > 20) console.log(`  ... et ${toDelete.length - 20} autres`)
    console.log('\nRelancez sans --dry-run pour supprimer.')
    process.exit(0)
  }

  let deleted = 0
  for (const f of toDelete) {
    try {
      fs.unlinkSync(path.join(exportsDir, f))
      deleted++
    } catch (e) {
      console.warn('Impossible de supprimer:', f, e.message)
    }
  }

  console.log(`✅ ${deleted} fichier(s) supprimé(s).`)
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
