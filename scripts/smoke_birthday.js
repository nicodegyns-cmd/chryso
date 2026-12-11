/** Smoke-test birthday resolution for users born today (Europe/Brussels) */
const { getPool } = require('../services/db')
const { todayMonthDayBrussels, ensureUserBirthDate, isBirthdayToday } = require('../services/ebrigadeBirthdate')

async function main() {
  const { month, day } = todayMonthDayBrussels()
  console.log('Today Brussels month/day', month, day)

  const pool = getPool()
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE DEFAULT NULL')

  // Find eBrigade users with birthday today via search
  const base = (process.env.EBRIGADE_URL || '').replace(/\/$/, '')
  const token = process.env.EBRIGADE_TOKEN
  const r = await fetch(`${base}/api/export/search.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, lastname: '%', qstrict: '0' }),
  })
  const data = await r.json()
  const arr = Array.isArray(data) ? data : data.remote || []
  const mm = String(month).padStart(2, '0')
  const dd = String(day).padStart(2, '0')
  const todayBirths = arr.filter((u) => String(u.birthdate || '').slice(5, 10) === `${mm}-${dd}`)
  console.log('eBrigade birthdays today:', todayBirths.length)
  console.log(todayBirths.slice(0, 5).map((u) => ({ id: u.id, name: `${u.firstname} ${u.lastname}`, birthdate: u.birthdate, email: u.email })))

  if (todayBirths[0]) {
    const eb = todayBirths[0]
    const uq = await pool.query(
      `SELECT id, email, first_name, last_name, niss, liaison_ebrigade_id, birth_date
       FROM users WHERE liaison_ebrigade_id::text = $1 OR LOWER(email) = LOWER($2) LIMIT 1`,
      [String(eb.id), eb.email || '']
    )
    const user = uq.rows[0]
    console.log('matched fenix user', user || null)
    if (user) {
      const bd = await ensureUserBirthDate(pool, user)
      console.log('resolved birth_date', bd, 'isBirthdayToday', isBirthdayToday(bd))
    }
  }

  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
