const { getPool } = require('../../../services/db')
const { requireAuth, hasAdminRole } = require('../../../services/apiAuth')

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end()

  const authUser = requireAuth(req, res)
  if (!authUser) return

  const { id } = req.query || {}
  if (!id) return res.status(400).json({ error: 'missing id' })

  const pool = getPool()
  try {
    const q = await pool.query(
      `SELECT p.*, u.email AS user_email, an.code AS analytic_code, an.name AS analytic_name
       FROM prestations p
       LEFT JOIN users u ON p.user_id = u.id
       LEFT JOIN analytics an ON p.analytic_id = an.id
       WHERE p.id = $1
       LIMIT 1`,
      [id]
    )
    const row = (q.rows || q[0] || [])[0]
    if (!row) return res.status(404).json({ error: 'not found' })

    const isAdmin = hasAdminRole(authUser.roles)
    if (!isAdmin && String(row.user_id) !== String(authUser.id)) {
      return res.status(403).json({ error: 'forbidden' })
    }

    return res.status(200).json(row)
  } catch (err) {
    console.error('[prestations/id GET]', err.message)
    return res.status(500).json({ error: err.message })
  }
}
