/**
 * Répare les factures orphelines (PDF sur disque, pas accessibles en base)
 * pour un prestataire donné.
 *
 * Usage:
 *   node scripts/repair_user_orphan_invoices.js --email=alonso.ludo@hotmail.com --dry-run
 *   node scripts/repair_user_orphan_invoices.js --user-id=245
 */
const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')
const { buildInvoiceListSql } = require('../services/invoiceListQuery')

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const emailArg = args.find((a) => a.startsWith('--email='))
const userIdArg = args.find((a) => a.startsWith('--user-id='))
const emailFilter = emailArg ? emailArg.replace('--email=', '').trim().toLowerCase() : null
const userIdFilter = userIdArg ? parseInt(userIdArg.replace('--user-id=', '').trim(), 10) : null

const exportsDir = path.join(process.cwd(), 'public', 'exports')

function parseFactureFilename(name) {
  const m = name.match(/^facture-(\d{4}-\d+)-(.+)-(\d{10,13})\.pdf$/)
  if (!m) return null
  return { filename: name, invoiceNumber: m[1], safeName: m[2], timestamp: parseInt(m[3], 10) }
}

function companyMatchesFile(user, safeName) {
  const company = String(user.company || '').toLowerCase().replace(/\s+/g, '_')
  const name = String(safeName || '').toLowerCase()
  const full = `${user.first_name || ''} ${user.last_name || ''}`.toLowerCase().trim()
  if (company && name && (company.includes(name.replace(/_+$/, '')) || name.includes(company))) return true
  if (full && name.replace(/_/g, ' ').includes(full.split(' ')[0])) return true
  return false
}

async function main() {
  const pool = getPool()

  let user
  if (userIdFilter) {
    const r = await pool.query(
      'SELECT id, email, first_name, last_name, company FROM users WHERE id = $1',
      [userIdFilter]
    )
    user = r.rows[0]
  } else if (emailFilter) {
    const r = await pool.query(
      'SELECT id, email, first_name, last_name, company FROM users WHERE LOWER(email) = $1',
      [emailFilter]
    )
    user = r.rows[0]
  } else {
    console.error('Usage: --email=... ou --user-id=...')
    process.exit(1)
  }

  if (!user) {
    console.error('Utilisateur introuvable')
    process.exit(1)
  }

  console.log('\n=== Réparation factures orphelines ===')
  console.log(`Utilisateur: #${user.id} ${user.first_name} ${user.last_name} (${user.email})`)
  console.log(`Société: ${user.company || '—'}`)
  console.log('Mode:', dryRun ? 'DRY-RUN' : 'APPLICATION')

  const { sql, params } = buildInvoiceListSql({ userId: user.id })
  const visible = await pool.query(sql, params)
  const visibleNums = new Set(visible.rows.map((r) => r.invoice_number))

  const allPrest = await pool.query(
    `SELECT id, date, status, invoice_number, pdf_url
     FROM prestations
     WHERE user_id = $1 AND COALESCE(status, '') != 'Annulé'
     ORDER BY date ASC, id ASC`,
    [user.id]
  )

  console.log('\nPrestations en base:', allPrest.rows.length)
  console.log('Factures visibles API:', visible.rows.length)

  if (!fs.existsSync(exportsDir)) {
    throw new Error('Dossier exports introuvable: ' + exportsDir)
  }

  const diskFiles = fs
    .readdirSync(exportsDir)
    .map(parseFactureFilename)
    .filter(Boolean)
    .filter((f) => companyMatchesFile(user, f.safeName))
    .sort((a, b) => a.timestamp - b.timestamp)

  const orphans = diskFiles.filter((f) => !visibleNums.has(f.invoiceNumber))

  console.log('\nPDF sur disque (société):', diskFiles.length)
  console.log('Orphelins (non visibles API):', orphans.length)

  if (orphans.length === 0) {
    console.log('\n✅ Aucun PDF orphelin à réparer.')
    return
  }

  for (const file of orphans) {
    console.log('\n' + '─'.repeat(60))
    console.log(`Facture ${file.invoiceNumber} — ${file.filename}`)
    console.log(`Généré: ${new Date(file.timestamp).toISOString()}`)

    const inDb = await pool.query(
      `SELECT id, date, status, invoice_number, pdf_url
       FROM prestations
       WHERE invoice_number = $1
       ORDER BY id`,
      [file.invoiceNumber]
    )

    if (inDb.rows.length > 0) {
      console.log(`→ ${inDb.rows.length} prestation(s) ont déjà ce numéro (autre user?)`)
      inDb.rows.forEach((r) =>
        console.log(`  #${r.id} user? status=${r.status} pdf=${r.pdf_url ? 'oui' : 'NON'}`)
      )
      continue
    }

    // Prestations du même lot d'export (±3 min)
    const batch = await pool.query(
      `SELECT p.id, p.date, p.status, p.invoice_number, p.pdf_url
       FROM prestations p
       WHERE p.user_id = $1
         AND COALESCE(p.status, '') != 'Annulé'
         AND (
           p.pdf_url IS NULL OR TRIM(p.pdf_url) = ''
           OR (
             p.pdf_url ~ '-[0-9]{10,13}\\.pdf'
             AND CAST(SUBSTRING(p.pdf_url FROM '-([0-9]{10,13})\\.pdf') AS BIGINT)
                 BETWEEN $2 AND $3
           )
         )
       ORDER BY p.date, p.id`,
      [user.id, file.timestamp - 180000, file.timestamp + 180000]
    )

    console.log(`Prestations lot export (±3 min): ${batch.rows.length}`)
    batch.rows.forEach((r) => {
      console.log(
        `  #${r.id} ${String(r.date).slice(0, 10)} inv=${r.invoice_number || '—'} status=${r.status}`
      )
    })

    if (batch.rows.length === 0) {
      // Prestations sans PDF du tout, proches de la date du fichier
      const fileDate = new Date(file.timestamp)
      const from = new Date(fileDate)
      from.setDate(from.getDate() - 45)
      const to = new Date(fileDate)
      to.setDate(to.getDate() + 7)

      const byDate = await pool.query(
        `SELECT id, date, status, invoice_number, pdf_url
         FROM prestations
         WHERE user_id = $1
           AND COALESCE(status, '') != 'Annulé'
           AND date BETWEEN $2 AND $3
           AND (pdf_url IS NULL OR pdf_url NOT LIKE $4)
         ORDER BY date, id`,
        [user.id, from.toISOString().slice(0, 10), to.toISOString().slice(0, 10), `%${file.invoiceNumber}%`]
      )

      console.log(`Prestations par date (±45j): ${byDate.rows.length}`)
      byDate.rows.slice(0, 10).forEach((r) => {
        console.log(
          `  #${r.id} ${String(r.date).slice(0, 10)} inv=${r.invoice_number || '—'} status=${r.status}`
        )
      })

      if (byDate.rows.length === 0) {
        console.log('⚠️  Aucune prestation candidate — PDF archive uniquement (pas de lien base possible)')
        continue
      }
      console.log('⚠️  Correspondance incertaine — ne pas lier automatiquement. Utilisez --ids= manuellement.')
      continue
    }

    console.log('⚠️  Réparation auto désactivée (risque de mélanger les prestations).')
    console.log('   Les PDF restent accessibles via l\'API disk_archive.')
    console.log(`   Lien manuel: node scripts/link_orphan_pdf.js ${file.filename} --ids=PRESTATION_ID`)
  }

  const after = await pool.query(buildInvoiceListSql({ userId: user.id }).sql, [user.id])
  console.log('\n' + '='.repeat(60))
  console.log('Factures visibles après réparation:', after.rows.length)
  after.rows.forEach((r) => console.log(`  ${r.invoice_number} | pdf=${r.pdf_url ? 'oui' : 'non'}`))
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
