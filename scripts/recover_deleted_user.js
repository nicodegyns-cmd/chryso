/**
 * Inventaire + récupération des données d'un utilisateur supprimé
 *
 * Usage:
 *   node scripts/recover_deleted_user.js --old-user=417 --email=baptisteduchatel@gmail.com
 *   node scripts/recover_deleted_user.js --old-user=417 --email=baptisteduchatel@gmail.com --apply
 *   node scripts/recover_deleted_user.js --old-user=256 --email=baptisteduchatel@gmail.com
 */
const fs = require('fs')
const path = require('path')
const { getPool } = require('../services/db')
const { getExportsDir } = require('../services/exportsPath')

const args = process.argv.slice(2)
const apply = args.includes('--apply')
const oldUserArg = args.find(a => a.startsWith('--old-user='))
const emailArg = args.find(a => a.startsWith('--email='))

const oldUserId = oldUserArg ? Number(oldUserArg.split('=')[1]) : null
const email = emailArg ? emailArg.split('=')[1].trim().toLowerCase() : null

if (!Number.isFinite(oldUserId) || !email) {
  console.error('Usage: node scripts/recover_deleted_user.js --old-user=417 --email=baptisteduchatel@gmail.com [--apply]')
  process.exit(1)
}

function slugify(v) {
  return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '')
}

function scanDiskPdfs(firstName, lastName) {
  const dir = getExportsDir()
  if (!fs.existsSync(dir)) return []
  const first = slugify(firstName || 'baptiste')
  const last = slugify(lastName || 'duchatel')
  const files = fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.pdf'))
  return files.filter(f => {
    const low = f.toLowerCase()
    return low.includes(last) || low.includes(first) || low.includes('duchatel') || low.includes('baptiste')
  })
}

async function countTable(pool, table, userId) {
  try {
    const q = await pool.query(`SELECT COUNT(*)::int AS n FROM ${table} WHERE user_id = $1`, [userId])
    return q.rows[0]?.n || 0
  } catch {
    return null
  }
}

async function main() {
  const pool = getPool()

  console.log('\n========================================')
  console.log(' RÉCUPÉRATION DONNÉES UTILISATEUR SUPPRIMÉ')
  console.log('========================================')
  console.log('Ancien user_id:', oldUserId)
  console.log('Email:', email)
  console.log('Mode:', apply ? 'APPLICATION' : 'INVENTAIRE SEUL')
  console.log('')

  const targetQ = await pool.query(
    'SELECT id, email, first_name, last_name, company, role FROM users WHERE LOWER(email) = LOWER($1)',
    [email]
  )
  const targetUser = targetQ.rows[0]

  if (apply && !targetUser) {
    console.error('❌ Compte actif introuvable pour', email)
    console.error('→ Recréez d\'abord le compte via Admin > Utilisateurs, puis relancez avec --apply')
    process.exit(1)
  }

  if (targetUser) {
    console.log('✅ Compte actif trouvé: #' + targetUser.id, targetUser.first_name, targetUser.last_name)
  } else {
    console.log('⚠️  Compte actif absent — recréez-le avant --apply')
  }

  const auditQ = await pool.query(`
    SELECT user_id, email, first_name, last_name, accepted_at
    FROM acceptance_audit_log
    WHERE LOWER(email) = LOWER($1)
    ORDER BY accepted_at ASC
  `, [email])
  console.log('\n--- Historique audit (profil conservé) ---')
  console.log(JSON.stringify(auditQ.rows, null, 2))

  const prestQ = await pool.query(`
    SELECT
      p.id, p.date, p.status, p.pay_type,
      p.garde_hours, p.sortie_hours, p.overtime_hours,
      p.remuneration_infi, p.remuneration_med,
      p.invoice_number, p.pdf_url,
      p.ebrigade_activity_name, p.comments,
      u.email AS linked_email
    FROM prestations p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.user_id = $1
    ORDER BY p.date ASC, p.id ASC
  `, [oldUserId])

  console.log('\n--- PRESTATIONS (facturation principale) ---')
  console.log('Total:', prestQ.rows.length)
  let totalInfi = 0
  let totalMed = 0
  let facturees = 0
  for (const p of prestQ.rows) {
    totalInfi += Number(p.remuneration_infi) || 0
    totalMed += Number(p.remuneration_med) || 0
    if (['Facturé', 'Payé', 'Envoyé à la facturation'].includes(p.status)) facturees++
    console.log(
      `  #${p.id} | ${String(p.date).slice(0, 10)} | ${p.status} | ${p.ebrigade_activity_name || p.pay_type || ''}` +
      (p.invoice_number ? ` | facture ${p.invoice_number}` : '') +
      (p.linked_email ? '' : ' | ⚠️ orpheline')
    )
  }
  console.log(`Montants cumulés: INFI ${totalInfi.toFixed(2)} € | MED ${totalMed.toFixed(2)} € | ${facturees} facturée(s)`)

  const tables = ['invoices', 'documents', 'login_history', 'reminder_logs', 'support_threads']
  console.log('\n--- AUTRES TABLES ---')
  for (const t of tables) {
    const n = await countTable(pool, t, oldUserId)
    if (n === null) continue
    const note = t === 'documents' ? ' (supprimés avec le compte — CASCADE)' : ''
    console.log(`  ${t}: ${n} enregistrement(s)${note}`)
  }

  const docsOrphan = await pool.query(`
    SELECT COUNT(*)::int AS n FROM documents d
    LEFT JOIN users u ON u.id = d.user_id WHERE d.user_id = $1 AND u.id IS NULL
  `, [oldUserId]).catch(() => ({ rows: [{ n: 0 }] }))
  console.log('  documents orphelins:', docsOrphan.rows[0]?.n || 0)

  const pdfs = scanDiskPdfs('Baptiste', 'Duchatel')
  console.log('\n--- PDF SUR DISQUE (public/exports) ---')
  if (!pdfs.length) {
    console.log('  Aucun PDF trouvé avec baptiste/duchatel dans le nom')
  } else {
    pdfs.forEach(f => console.log('  ', f))
  }

  const old256 = await pool.query(`
    SELECT COUNT(*)::int AS n FROM prestations WHERE user_id = 256
  `)
  if (old256.rows[0]?.n > 0) {
    console.log('\n⚠️  Prestations aussi sur ancien compte id 256:', old256.rows[0].n)
    console.log('   Relancez: --old-user=256 --email=' + email + (apply ? ' --apply' : ''))
  }

  console.log('\n--- DONNÉES PERDUES À LA SUPPRESSION ---')
  console.log('  • Profil (téléphone, adresse, RIB, NISS…) — supprimé')
  console.log('  • Documents / RIB en base — supprimés (CASCADE)')
  console.log('  • Rôles, disponibilités, messages support — supprimés')
  console.log('\n--- DONNÉES RÉCUPÉRABLES ---')
  console.log('  • Prestations + montants + numéros de facture + PDF liés')
  console.log('  • PDF orphelins sur disque (si présents)')

  if (!apply) {
    console.log('\n→ Pour rattacher les prestations au compte recréé:')
    console.log(`  node scripts/recover_deleted_user.js --old-user=${oldUserId} --email=${email} --apply`)
    process.exit(0)
  }

  const newId = targetUser.id
  console.log('\n--- APPLICATION ---')

  const updPrest = await pool.query(`
    UPDATE prestations SET user_id = $1, updated_at = CURRENT_TIMESTAMP
    WHERE user_id = $2
    RETURNING id
  `, [newId, oldUserId])
  console.log('✅ Prestations rattachées:', updPrest.rows.map(r => r.id).join(', ') || '(aucune)')

  for (const table of ['invoices', 'login_history', 'reminder_logs']) {
    try {
      const upd = await pool.query(
        `UPDATE ${table} SET user_id = $1 WHERE user_id = $2 RETURNING id`,
        [newId, oldUserId]
      )
      if (upd.rows.length) console.log(`✅ ${table}:`, upd.rows.length, 'enregistrement(s)')
    } catch { /* table may not exist or no rows */ }
  }

  console.log('\n✅ Récupération terminée pour user #' + newId)
  console.log('   L\'utilisateur doit se reconnecter et vérifier Mes factures / Mes prestations.')
  process.exit(0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
