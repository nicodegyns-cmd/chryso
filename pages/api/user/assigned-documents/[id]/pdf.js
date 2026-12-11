import { getPool } from '../../../../../services/db'
import { requireAuth, hasAdminRole } from '../../../../../services/apiAuth'
import { ensureTables, rowsOf } from '../../../../../services/documentTemplates'

export default async function handler(req, res) {
  const authUser = requireAuth(req, res)
  if (!authUser) return

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end('Method Not Allowed')
  }

  const id = Number(req.query.id)
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'invalid_id' })
  }

  const pool = getPool()
  try {
    await ensureTables(pool)
    const q = await pool.query(
      `SELECT a.id, a.user_id, a.status, a.signed_pdf, t.name
       FROM document_assignments a
       JOIN document_templates t ON t.id = a.template_id
       WHERE a.id = $1`,
      [id]
    )
    const row = rowsOf(q)[0]
    if (!row) return res.status(404).json({ error: 'not_found' })

    const isOwner = String(row.user_id) === String(authUser.id)
    const isAdmin = hasAdminRole(authUser.roles)
    if (!isOwner && !isAdmin) return res.status(403).json({ error: 'forbidden' })
    if (row.status !== 'signed' || !row.signed_pdf) {
      return res.status(404).json({ error: 'pdf_not_ready' })
    }

    let fileContent
    if (Buffer.isBuffer(row.signed_pdf)) {
      fileContent = row.signed_pdf
    } else if (typeof row.signed_pdf === 'string') {
      const hex = row.signed_pdf.startsWith('\\x') ? row.signed_pdf.slice(2) : row.signed_pdf
      fileContent = Buffer.from(hex, 'hex')
    } else {
      fileContent = Buffer.from(row.signed_pdf)
    }

    const name = `${row.name || 'document'}-signe.pdf`
    const safeName = name.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '\\"')
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(name)}`)
    res.setHeader('Content-Length', fileContent.length)
    res.write(fileContent)
    return res.end()
  } catch (err) {
    console.error('[api/user/assigned-documents/pdf]', err)
    return res.status(500).json({ error: 'serve_failed', message: err.message })
  }
}
