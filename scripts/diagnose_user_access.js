/**
 * Diagnostic accès factures + cartes prestations pour un utilisateur.
 *
 * Usage:
 *   node scripts/diagnose_user_access.js --email=adrienmatteodaltilia@hotmail.fr
 */
const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')
const { buildUserInvoiceList } = require('../services/buildUserInvoiceList')
const { getExportsDir } = require('../services/exportsPath')

const emailArg = process.argv.find((a) => a.startsWith('--email='))
const email = emailArg ? emailArg.replace('--email=', '').trim().toLowerCase() : null

if (!email) {
  console.error('Usage: node scripts/diagnose_user_access.js --email=user@example.com')
  process.exit(1)
}

async function main() {
  const pool = getPool()
  const userRes = await pool.query(
    `SELECT id, email, first_name, last_name, company, role FROM users WHERE LOWER(email) = $1`,
    [email]
  )
  if (!userRes.rows.length) {
    console.log('Utilisateur introuvable:', email)
    process.exit(1)
  }
  const user = userRes.rows[0]
  console.log(`\n=== ${user.first_name} ${user.last_name} (#${user.id}) ===`)
  console.log(`Email: ${user.email} | Société: ${user.company || '—'}`)

  const prest = await pool.query(
    `SELECT id, date, status, invoice_number, pdf_url, ebrigade_activity_code, analytic_id, ebrigade_activity_name
     FROM prestations
     WHERE user_id = $1 AND COALESCE(status, '') != 'Annulé'
     ORDER BY date DESC NULLS LAST, id DESC`,
    [user.id]
  )

  const withPdf = prest.rows.filter((p) => p.pdf_url && String(p.pdf_url).trim())
  const facture = prest.rows.filter((p) => {
    const s = String(p.status || '').toLowerCase()
    return s.startsWith('factur') || s.startsWith('pay')
  })
  const envoy = prest.rows.filter((p) => String(p.status || '').includes('Envoyé'))
  const aSaisir = prest.rows.filter((p) => String(p.status || '').includes('saisir'))

  console.log('\n--- Prestations ---')
  console.log('Total:', prest.rows.length)
  console.log('Avec pdf_url:', withPdf.length)
  console.log('Facturé/Payé:', facture.length)
  console.log('Envoyé à la facturation:', envoy.length)
  console.log('Statut À saisir (en base):', aSaisir.length)

  const apiInvoices = await buildUserInvoiceList(pool, user)
  console.log('\n--- API buildUserInvoiceList (db + legacy + disque) ---')
  console.log('Lignes:', apiInvoices.length)
  const bySource = apiInvoices.reduce((acc, inv) => {
    const s = inv.source || '?'
    acc[s] = (acc[s] || 0) + 1
    return acc
  }, {})
  console.log('Par source:', bySource)
  apiInvoices.slice(0, 15).forEach((inv) => {
    console.log(`  ${inv.invoice_number || '—'} | ${inv.source} | pdf=${inv.pdf_url ? 'oui' : 'NON'}`)
  })

  const legacyPdf = withPdf.length
  const missingFromApi = withPdf.filter((p) => {
    const num = p.invoice_number
    if (num && apiInvoices.some((r) => r.invoice_number === num)) return false
    const file = String(p.pdf_url).match(/([^/]+\.pdf)/i)
    const fname = file ? file[1] : null
    if (fname && apiInvoices.some((r) => String(r.pdf_url || '').includes(fname))) return false
    return true
  })

  console.log('\n--- Legacy pdf_url non couverts par API ---')
  console.log('Count:', missingFromApi.length)
  missingFromApi.slice(0, 15).forEach((p) => {
    console.log(`  #${p.id} ${String(p.date).slice(0, 10)} | ${p.status} | inv=${p.invoice_number || '—'} | pdf=${p.pdf_url ? 'oui' : 'non'}`)
  })

  const exportsDir = getExportsDir()
  if (fs.existsSync(exportsDir)) {
    const slug = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '')
    const needles = [slug(user.first_name), slug(user.last_name), slug(user.company)].filter((n) => n.length > 2)
    const disk = fs.readdirSync(exportsDir).filter((f) => {
      if (!f.toLowerCase().endsWith('.pdf')) return false
      const fl = f.toLowerCase()
      return needles.some((n) => fl.includes(n))
    })
    const linkedNums = new Set(apiInvoices.map((r) => r.invoice_number).filter(Boolean))
    const orphanDisk = disk.filter((f) => {
      const m = f.match(/^facture-(\d{4}-\d+)-/)
      return !m || !linkedNums.has(m[1])
    })
    console.log('\n--- PDF sur disque (nom utilisateur) ---')
    console.log('Fichiers:', disk.length, '| Orphelins vs API:', orphanDisk.length)
    orphanDisk.slice(0, 10).forEach((f) => console.log('  ', f))
  }

  const suspectCards = prest.rows.filter((p) => {
    const s = String(p.status || '').toLowerCase()
    const billed = s.startsWith('factur') || s.startsWith('pay') || s.includes('envoy')
    const hasInv = p.invoice_number && String(p.invoice_number).trim()
    return billed || hasInv
  }).filter((p) => !p.ebrigade_activity_code)

  if (suspectCards.length) {
    console.log('\n--- Prestations facturées SANS ebrigade_activity_code (risque carte À saisir) ---')
    suspectCards.slice(0, 10).forEach((p) => {
      console.log(`  #${p.id} ${String(p.date).slice(0, 10)} | ${p.status} | an=${p.analytic_id} | name=${(p.ebrigade_activity_name || '').slice(0, 40)}`)
    })
  }

  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
