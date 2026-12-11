/**
 * Rattache un PDF orphelin (sur disque) aux prestations en base.
 *
 * Usage:
 *   node scripts/link_orphan_pdf.js <filename> [--dry-run]
 *   node scripts/link_orphan_pdf.js facture-2026-20462-Sirona_Consult_SRL-1780474345899.pdf
 *   node scripts/link_orphan_pdf.js facture-2026-20462-Sirona_Consult_SRL-1780474345899.pdf --ids=123,456
 */
const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const idsArg = args.find((a) => a.startsWith('--ids='))
const forcedIds = idsArg
  ? idsArg.replace('--ids=', '').split(',').map((x) => parseInt(x.trim(), 10)).filter(Boolean)
  : null
const filename = args.find((a) => !a.startsWith('--'))

if (!filename) {
  console.error('Usage: node scripts/link_orphan_pdf.js <filename> [--dry-run] [--ids=1,2,3]')
  process.exit(1)
}

function parseFilename(name) {
  const m = name.match(/^facture-(\d{4}-\d+)-(.+)-(\d{10,13})\.pdf$/)
  if (!m) throw new Error('Format de fichier non reconnu: ' + name)
  return {
    invoiceNumber: m[1],
    safeName: m[2],
    timestamp: parseInt(m[3], 10),
  }
}

function safeNameToPattern(safeName) {
  return safeName.replace(/_/g, ' ').replace(/\s+/g, '%').trim()
}

async function main() {
  const pool = getPool()
  const exportsDir = path.join(process.cwd(), 'public', 'exports')
  const filePath = path.join(exportsDir, filename)

  if (!fs.existsSync(filePath)) {
    throw new Error('Fichier introuvable: ' + filePath)
  }

  const { invoiceNumber, safeName, timestamp } = parseFilename(filename)
  const pdfUrl = `/api/exports/download?file=${encodeURIComponent(filename)}`
  const pattern = safeNameToPattern(safeName)

  console.log('\n=== Rattachement PDF orphelin ===')
  console.log('Fichier     :', filename)
  console.log('Facture n°  :', invoiceNumber)
  console.log('Fournisseur :', safeName.replace(/_/g, ' '))
  console.log('Timestamp   :', timestamp, new Date(timestamp).toISOString())
  console.log('Mode        :', dryRun ? 'DRY-RUN (aucune modification)' : 'APPLICATION')
  console.log('')

  // Déjà lié ?
  const existing = await pool.query(
    `SELECT id, user_id, invoice_number, pdf_url, status FROM prestations
     WHERE invoice_number = $1 OR pdf_url = $2`,
    [invoiceNumber, pdfUrl]
  )
  if (existing.rows.length > 0) {
    console.log('⚠️  Déjà lié en base:')
    existing.rows.forEach((r) => console.log(`  id=${r.id} inv=${r.invoice_number} status=${r.status}`))
    if (!forcedIds) process.exit(0)
  }

  let prestationIds = forcedIds

  if (!prestationIds) {
    // Utilisateurs correspondant au nom du fichier
    const users = await pool.query(
      `SELECT id, first_name, last_name, company, email
       FROM users
       WHERE company ILIKE $1
          OR REPLACE(LOWER(company), ' ', '_') ILIKE $2
          OR CONCAT(first_name, ' ', last_name) ILIKE $1`,
      [`%${pattern}%`, `%${safeName.toLowerCase()}%`]
    )
    console.log('Utilisateurs trouvés:', users.rows.length)
    users.rows.forEach((u) => console.log(`  user_id=${u.id} company="${u.company}" email=${u.email}`))

    if (users.rows.length === 0) {
      throw new Error('Aucun utilisateur trouvé pour: ' + safeName)
    }

    const userIds = users.rows.map((u) => u.id)

    // Prestations du même lot d'export (±2 min) pour ces utilisateurs
    const batch = await pool.query(
      `SELECT p.id, p.user_id, p.invoice_number, p.status, p.pdf_url, p.date,
              u.company
       FROM prestations p
       JOIN users u ON u.id = p.user_id
       WHERE p.user_id = ANY($1)
         AND p.status IN ('Facturé', 'Payé', 'Envoyé à la facturation')
         AND (
           p.pdf_url IS NULL OR p.pdf_url = ''
           OR (
             p.pdf_url IS NOT NULL
             AND SUBSTRING(p.pdf_url FROM '-([0-9]{10,13})\\.pdf') IS NOT NULL
             AND CAST(SUBSTRING(p.pdf_url FROM '-([0-9]{10,13})\\.pdf') AS BIGINT)
                 BETWEEN $2 AND $3
           )
         )
       ORDER BY p.id`,
      [userIds, timestamp - 120000, timestamp + 120000]
    )

    console.log('\nPrestations candidates dans le lot (±2 min):', batch.rows.length)
    batch.rows.forEach((r) => {
      console.log(
        `  id=${r.id} user=${r.user_id} inv=${r.invoice_number || '—'} status=${r.status} pdf=${r.pdf_url ? 'oui' : 'non'}`
      )
    })

    // Priorité: sans numéro de facture, puis sans pdf, dans le lot
    const orphans = batch.rows.filter(
      (r) => !r.invoice_number || r.invoice_number !== invoiceNumber
    )

    if (orphans.length === 0) {
      // Pas de fallback « toutes les prestations » — trop dangereux si consolidées sous un autre numéro.
      // Tentative : prestations dont la date est proche de la génération PDF (±7 jours).
      const pdfDate = new Date(timestamp).toISOString().slice(0, 10)
      const dateMatch = await pool.query(
        `SELECT p.id, p.invoice_number, p.pdf_url, p.status, p.date
         FROM prestations p
         WHERE p.user_id = ANY($1)
           AND p.status IN ('Facturé', 'Payé')
           AND p.date BETWEEN ($2::date - INTERVAL '7 days') AND ($2::date + INTERVAL '7 days')
           AND (p.invoice_number IS NULL OR p.invoice_number != $3)
         ORDER BY ABS(EXTRACT(EPOCH FROM (p.date::timestamp - $2::date))), p.id
         LIMIT 10`,
        [userIds, pdfDate, invoiceNumber]
      )
      console.log('\nMatch par date (±7j autour du PDF):', dateMatch.rows.length)
      dateMatch.rows.forEach((r) =>
        console.log(`  id=${r.id} inv=${r.invoice_number || '—'} date=${String(r.date).slice(0, 10)}`)
      )
      if (dateMatch.rows.length === 1) {
        prestationIds = [dateMatch.rows[0].id]
      } else {
        throw new Error(
          `Aucune correspondance sûre pour ${invoiceNumber}. ` +
            `Relancez avec --ids=ID en précisant la/les prestation(s) manuellement.`
        )
      }
    } else {
      // Prestations du lot qui n'ont pas déjà un autre numéro valide du batch voisin
      const withoutInv = orphans.filter((r) => !r.invoice_number)
      prestationIds = (withoutInv.length ? withoutInv : orphans).map((r) => r.id)
    }
  }

  if (!prestationIds || prestationIds.length === 0) {
    throw new Error(
      'Aucune prestation candidate. Relancez avec --ids=123,456 en précisant les IDs manuellement.'
    )
  }

  const preview = await pool.query(
    `SELECT p.id, p.user_id, p.invoice_number, p.status, p.date, u.company
     FROM prestations p
     LEFT JOIN users u ON u.id = p.user_id
     WHERE p.id = ANY($1)
     ORDER BY p.id`,
    [prestationIds]
  )

  console.log('\n>>> Prestations à mettre à jour (' + prestationIds.length + '):')
  preview.rows.forEach((r) => {
    console.log(`  id=${r.id} ${r.company || ''} inv=${r.invoice_number || '—'} status=${r.status} date=${r.date}`)
  })
  console.log(`>>> Nouveau lien: ${invoiceNumber} → ${pdfUrl}`)

  if (dryRun) {
    console.log('\n[DRY-RUN] Aucune modification effectuée.')
    process.exit(0)
  }

  const result = await pool.query(
    `UPDATE prestations
     SET invoice_number = $1,
         pdf_url = $2,
         status = 'Facturé',
         updated_at = NOW()
     WHERE id = ANY($3)
     RETURNING id, invoice_number, pdf_url, status`,
    [invoiceNumber, pdfUrl, prestationIds]
  )

  console.log('\n✅ Mis à jour:', result.rows.length, 'prestation(s)')
  result.rows.forEach((r) => console.log(`  id=${r.id} → ${r.invoice_number}`))
  console.log('\nLa facture devrait maintenant apparaître dans /admin/facturation')
  process.exit(0)
}

main().catch((e) => {
  console.error('❌', e.message)
  process.exit(1)
})
