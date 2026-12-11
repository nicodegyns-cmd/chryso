/**
 * Envoie l'annonce de migration vers le support in-app.
 *
 * Usage:
 *   node scripts/send_support_announcement.js --dry-run
 *   node scripts/send_support_announcement.js --to=email@test.com
 *   node scripts/send_support_announcement.js --apply
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') })

const { getPool } = require('../services/db')
const { sendSupportMigrationAnnouncementEmail } = require('../services/emailService')

function parseArgs() {
  const args = process.argv.slice(2)
  const out = { dryRun: false, apply: false, to: null }
  for (const arg of args) {
    if (arg === '--dry-run') out.dryRun = true
    if (arg === '--apply') out.apply = true
    if (arg.startsWith('--to=')) out.to = arg.slice(5).trim()
  }
  if (!out.dryRun && !out.apply && !out.to) out.dryRun = true
  return out
}

async function main() {
  const { dryRun, apply, to } = parseArgs()
  const pool = getPool()

  let users
  if (to) {
    users = [{ email: to, first_name: 'Test' }]
  } else {
    const res = await pool.query(`
      SELECT DISTINCT email, first_name
      FROM users
      WHERE email IS NOT NULL
        AND TRIM(email) != ''
        AND COALESCE(onboarding_status, '') NOT IN ('invited', 'deleted')
      ORDER BY email ASC
    `)
    users = res.rows || []
  }

  console.log(`Destinataires : ${users.length}`)
  if (dryRun && !to) {
    users.slice(0, 10).forEach(u => console.log(' -', u.email))
    if (users.length > 10) console.log(` ... et ${users.length - 10} autres`)
    console.log('\nDry-run — relancez avec --apply pour envoyer, ou --to=email pour un test.')
    return
  }

  let sent = 0
  let failed = 0
  for (const u of users) {
    const result = await sendSupportMigrationAnnouncementEmail({
      userEmail: u.email,
      firstName: u.first_name,
    })
    if (result.sent) {
      sent++
      console.log('✅', u.email)
    } else {
      failed++
      console.log('❌', u.email, result.error || 'échec')
    }
    await new Promise(r => setTimeout(r, 300))
  }

  console.log(`\nTerminé : ${sent} envoyé(s), ${failed} échec(s)`)
  if (apply) console.log('Mode --apply : envoi à tous les utilisateurs actifs.')
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
