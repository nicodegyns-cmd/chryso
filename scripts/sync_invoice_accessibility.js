/**
 * Synchronise les factures individuelles pour qu'elles soient accessibles dans
 * /admin/facturation et dans les vues utilisateur.
 *
 * Objectifs:
 * - rattacher les PDF facture présents sur disque aux prestations concernées
 * - normaliser toutes les prestations d'une même facture vers un PDF canonique
 * - reporter les factures encore sans fichier exploitable
 *
 * Usage:
 *   node scripts/sync_invoice_accessibility.js --dry-run
 *   node scripts/sync_invoice_accessibility.js
 *
 * Filtres optionnels:
 *   --invoice=2026-20740
 *   --user-id=252
 *   --email=brieuc@example.com
 */

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')
const { getPool } = require('../services/db')

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const forceStatusVisible = args.includes('--force-status-visible')
const invoiceFilterArg = args.find((arg) => arg.startsWith('--invoice='))
const userIdFilterArg = args.find((arg) => arg.startsWith('--user-id='))
const emailFilterArg = args.find((arg) => arg.startsWith('--email='))

const invoiceFilter = invoiceFilterArg ? invoiceFilterArg.replace('--invoice=', '').trim() : null
const userIdFilter = userIdFilterArg ? parseInt(userIdFilterArg.replace('--user-id=', '').trim(), 10) : null
const emailFilter = emailFilterArg ? emailFilterArg.replace('--email=', '').trim().toLowerCase() : null

const exportsDir = path.join(process.cwd(), 'public', 'exports')
const linkScript = path.join(__dirname, 'link_orphan_pdf.js')

function parseFactureFilename(name) {
  const match = name.match(/^facture-(\d{4}-\d+)-(.+)-(\d{10,13})\.pdf$/)
  if (!match) return null
  return {
    filename: name,
    invoiceNumber: match[1],
    safeName: match[2],
    timestamp: parseInt(match[3], 10),
  }
}

function fileToPdfUrl(filename) {
  return `/api/exports/download?file=${encodeURIComponent(filename)}`
}

function extractFilenameFromPdfUrl(pdfUrl) {
  if (!pdfUrl) return null
  try {
    const url = new URL(pdfUrl, 'http://localhost')
    const file = url.searchParams.get('file')
    if (file) return decodeURIComponent(file)
  } catch (_) {
    // ignore
  }

  const match = String(pdfUrl).match(/([^/]+\.pdf)$/i)
  return match ? match[1] : null
}

function chooseCanonicalFile(files) {
  if (!Array.isArray(files) || files.length === 0) return null
  return [...files].sort((a, b) => b.timestamp - a.timestamp)[0]
}

function formatRowLabel(row) {
  const parts = [
    `id=${row.id}`,
    `user=${row.user_id}`,
    `inv=${row.invoice_number || '—'}`,
    `status=${row.status || '—'}`,
    `pdf=${row.pdf_url ? 'oui' : 'non'}`,
  ]
  return parts.join(' ')
}

function hasVisibleInvoiceStatus(status) {
  const s = String(status || '').toLowerCase()
  return s.startsWith('factur') || s.startsWith('pay') || s === 'invoiced' || s === 'paid'
}

async function runLinkScript(filename) {
  const argsList = [linkScript, filename]
  if (dryRun) argsList.push('--dry-run')

  const result = spawnSync('node', argsList, {
    cwd: process.cwd(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error || null,
  }
}

async function main() {
  if (!fs.existsSync(exportsDir)) {
    throw new Error(`Dossier introuvable: ${exportsDir}`)
  }

  const pool = getPool()

  const dbRowsQuery = await pool.query(
    `SELECT
       p.id,
       p.user_id,
       p.invoice_number,
       p.pdf_url,
       p.status,
       p.created_at,
       p.date,
       u.email,
       u.company,
       u.first_name,
       u.last_name
     FROM prestations p
     LEFT JOIN users u ON u.id = p.user_id
     WHERE (
       (p.invoice_number IS NOT NULL AND TRIM(p.invoice_number) != '')
       OR (p.pdf_url IS NOT NULL AND TRIM(p.pdf_url) != '')
     )
     ORDER BY p.invoice_number NULLS LAST, p.id ASC`
  )

  const dbRows = dbRowsQuery.rows || []

  const filteredDbRows = dbRows.filter((row) => {
    if (invoiceFilter && String(row.invoice_number || '') !== invoiceFilter) return false
    if (userIdFilter && Number(row.user_id) !== userIdFilter) return false
    if (emailFilter && String(row.email || '').toLowerCase() !== emailFilter) return false
    return true
  })

  const rowsByInvoice = new Map()
  for (const row of filteredDbRows) {
    if (row.invoice_number) {
      if (!rowsByInvoice.has(row.invoice_number)) rowsByInvoice.set(row.invoice_number, [])
      rowsByInvoice.get(row.invoice_number).push(row)
    }
  }

  const diskFiles = fs.readdirSync(exportsDir)
    .map(parseFactureFilename)
    .filter(Boolean)
    .filter((file) => {
      if (invoiceFilter && file.invoiceNumber !== invoiceFilter) return false
      return true
    })

  const diskByInvoice = new Map()
  for (const file of diskFiles) {
    if (!diskByInvoice.has(file.invoiceNumber)) diskByInvoice.set(file.invoiceNumber, [])
    diskByInvoice.get(file.invoiceNumber).push(file)
  }

  const invoiceNumbers = new Set([
    ...rowsByInvoice.keys(),
    ...diskByInvoice.keys(),
  ])

  let invoicesChecked = 0
  let invoiceGroupsUpdated = 0
  let rowsUpdated = 0
  let orphanFilesRouted = 0
  let statusForcedVisible = 0
  const unresolvedInvoices = []

  console.log('\n========================================')
  console.log(' SYNCHRONISATION DES FACTURES INDIVIDUELLES')
  console.log('========================================\n')
  console.log('Mode              :', dryRun ? 'DRY-RUN' : 'APPLICATION')
  console.log('Force visibilité  :', forceStatusVisible ? 'oui' : 'non')
  console.log('Facture filtre    :', invoiceFilter || 'toutes')
  console.log('Utilisateur filtre :', userIdFilter || emailFilter || 'aucun')
  console.log('PDF sur disque    :', diskFiles.length)
  console.log('Lignes en base    :', filteredDbRows.length)
  console.log('')

  for (const invoiceNumber of [...invoiceNumbers].sort()) {
    invoicesChecked++

    const diskGroup = diskByInvoice.get(invoiceNumber) || []
    const dbGroup = rowsByInvoice.get(invoiceNumber) || []
    const canonicalDiskFile = chooseCanonicalFile(diskGroup)

    let canonicalPdfUrl = null
    if (canonicalDiskFile && fs.existsSync(path.join(exportsDir, canonicalDiskFile.filename))) {
      canonicalPdfUrl = fileToPdfUrl(canonicalDiskFile.filename)
    }

    if (!canonicalPdfUrl && dbGroup.length > 0) {
      const candidateRows = [...dbGroup]
        .filter((row) => row.pdf_url && fs.existsSync(path.join(exportsDir, extractFilenameFromPdfUrl(row.pdf_url) || '')))
        .sort((a, b) => {
          const aFile = parseFactureFilename(extractFilenameFromPdfUrl(a.pdf_url) || '')
          const bFile = parseFactureFilename(extractFilenameFromPdfUrl(b.pdf_url) || '')
          return (bFile?.timestamp || 0) - (aFile?.timestamp || 0)
        })
      if (candidateRows[0]?.pdf_url) {
        canonicalPdfUrl = candidateRows[0].pdf_url
      }
    }

    if (dbGroup.length === 0 && canonicalDiskFile) {
      const routed = await runLinkScript(canonicalDiskFile.filename)
      if (routed.status !== 0) {
        console.warn(`⚠️  ${invoiceNumber} : impossible de rattacher automatiquement ${canonicalDiskFile.filename}`)
        if (routed.stderr) console.warn(routed.stderr.trim())
        unresolvedInvoices.push(invoiceNumber)
        continue
      }

      orphanFilesRouted++

      const refreshed = await pool.query(
        `SELECT id, user_id, invoice_number, pdf_url, status
         FROM prestations
         WHERE invoice_number = $1
         ORDER BY id ASC`,
        [invoiceNumber]
      )

      rowsByInvoice.set(invoiceNumber, refreshed.rows || [])
    }

    const refreshedGroup = rowsByInvoice.get(invoiceNumber) || []
    if (refreshedGroup.length === 0) {
      unresolvedInvoices.push(invoiceNumber)
      continue
    }

    if (!canonicalPdfUrl) {
      unresolvedInvoices.push(invoiceNumber)
      continue
    }

    const idsToUpdate = refreshedGroup
      .filter((row) => row.pdf_url !== canonicalPdfUrl || String(row.invoice_number || '') !== invoiceNumber)
      .map((row) => row.id)

    if (idsToUpdate.length === 0) {
      continue
    }

    console.log(`\n>>> Facture ${invoiceNumber}`)
    console.log(`    PDF canonique: ${canonicalPdfUrl}`)
    refreshedGroup.forEach((row) => {
      if (row.pdf_url !== canonicalPdfUrl) {
        console.log(`    - ${formatRowLabel(row)}`)
      }
    })

    if (!dryRun) {
      const updated = await pool.query(
        `UPDATE prestations
         SET invoice_number = $1,
             pdf_url = $2,
             status = 'Facturé',
             updated_at = NOW()
         WHERE id = ANY($3)
         RETURNING id`,
        [invoiceNumber, canonicalPdfUrl, idsToUpdate]
      )
      rowsUpdated += updated.rows.length
      if (updated.rows.length > 0) invoiceGroupsUpdated++
    } else {
      rowsUpdated += idsToUpdate.length
      invoiceGroupsUpdated++
    }
  }

  const missingPdfRows = await pool.query(
    `SELECT
       p.id,
       p.user_id,
       p.invoice_number,
       p.pdf_url,
       p.status,
       u.email,
       u.company
     FROM prestations p
     LEFT JOIN users u ON u.id = p.user_id
     WHERE p.invoice_number IS NOT NULL
       AND TRIM(p.invoice_number) != ''
       AND (p.pdf_url IS NULL OR TRIM(p.pdf_url) = '')
     ORDER BY p.invoice_number ASC, p.id ASC`
  )

  const filteredMissingPdfRows = (missingPdfRows.rows || []).filter((row) => {
    if (invoiceFilter && String(row.invoice_number || '') !== invoiceFilter) return false
    if (userIdFilter && Number(row.user_id) !== userIdFilter) return false
    if (emailFilter && String(row.email || '').toLowerCase() !== emailFilter) return false
    return true
  })

  const stillMissingPdf = []
  for (const row of filteredMissingPdfRows) {
    const diskGroup = diskByInvoice.get(row.invoice_number) || []
    const canonicalDiskFile = chooseCanonicalFile(diskGroup)
    if (!canonicalDiskFile) {
      if (forceStatusVisible && !hasVisibleInvoiceStatus(row.status)) {
        if (!dryRun) {
          const forced = await pool.query(
            `UPDATE prestations
             SET status = 'Facturé',
                 updated_at = NOW()
             WHERE id = $1
             RETURNING id`,
            [row.id]
          )
          statusForcedVisible += forced.rows.length
        } else {
          statusForcedVisible += 1
        }
      }

      stillMissingPdf.push({
        invoice_number: row.invoice_number,
        row_id: row.id,
        user_id: row.user_id,
        status: row.status,
      })
      continue
    }

    const canonicalPdfUrl = fileToPdfUrl(canonicalDiskFile.filename)
    if (row.pdf_url === canonicalPdfUrl) continue

    if (dryRun) {
      rowsUpdated++
      continue
    }

    const result = await pool.query(
      `UPDATE prestations
       SET pdf_url = $1,
           status = 'Facturé',
           updated_at = NOW()
       WHERE id = $2
       RETURNING id`,
      [canonicalPdfUrl, row.id]
    )
    rowsUpdated += result.rows.length
  }

  console.log('\n========================================')
  console.log(' RÉCAPITULATIF')
  console.log('========================================')
  console.log(`Factures analysées           : ${invoicesChecked}`)
  console.log(`Groupes normalisés           : ${invoiceGroupsUpdated}`)
  console.log(`Lignes mises à jour          : ${rowsUpdated}`)
  console.log(`Statuts forcés visibles      : ${statusForcedVisible}`)
  console.log(`Orphelins routés via script  : ${orphanFilesRouted}`)
  console.log(`Factures non résolues        : ${unresolvedInvoices.length}`)

  if (unresolvedInvoices.length > 0) {
    console.log('\nFactures encore sans fichier canonique:')
    unresolvedInvoices.slice(0, 40).forEach((inv) => console.log(`  - ${inv}`))
    if (unresolvedInvoices.length > 40) {
      console.log(`  ... et ${unresolvedInvoices.length - 40} autres`)
    }
  }

  if (stillMissingPdf.length > 0) {
    console.log('\nPrestations avec invoice_number mais sans pdf_url canonique:')
    stillMissingPdf.slice(0, 40).forEach((row) => {
      console.log(`  - id=${row.row_id} invoice=${row.invoice_number} user=${row.user_id} status=${row.status || '—'}`)
    })
    if (stillMissingPdf.length > 40) {
      console.log(`  ... et ${stillMissingPdf.length - 40} autres`)
    }
  }

  if (dryRun) {
    console.log('\n[DRY-RUN] Aucune modification effectuée.')
    process.exit(0)
  }

  console.log('\nLa synchronisation est terminée. Vérifiez ensuite /admin/facturation et la vue utilisateur.')
  process.exit(0)
}

main().catch((err) => {
  console.error('❌', err.message)
  process.exit(1)
})