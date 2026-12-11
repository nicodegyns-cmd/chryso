// GET /api/user/birthday — indique si c'est l'anniversaire de l'utilisateur connecté
const { getPool } = require('../../../services/db')
const { requireAuth } = require('../../../services/apiAuth')
const { ensureUserBirthDate, isBirthdayToday } = require('../../../services/ebrigadeBirthdate')

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end('Method Not Allowed')
  }

  const authUser = requireAuth(req, res)
  if (!authUser) return

  try {
    const pool = getPool()
    try {
      await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE DEFAULT NULL')
    } catch (_) { /* ignore */ }

    const q = await pool.query(
      `SELECT id, email, first_name, last_name, niss, liaison_ebrigade_id, birth_date
       FROM users WHERE id = $1 LIMIT 1`,
      [authUser.id]
    )
    const user = (q.rows || [])[0]
    if (!user) return res.status(404).json({ error: 'not_found' })

    const birthDate = await ensureUserBirthDate(pool, user)
    const birthdayToday = isBirthdayToday(birthDate)

    return res.status(200).json({
      birthdayToday,
      firstName: user.first_name || null,
      birthDate: birthDate || null,
    })
  } catch (err) {
    console.error('[api/user/birthday]', err)
    return res.status(500).json({ error: 'internal' })
  }
}
