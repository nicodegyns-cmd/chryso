import { getPool } from '../../../services/db'
import { resolveBackend, serveAttachment } from '../../../services/supportBackend'

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end('Method Not Allowed')
  }

  const attachmentId = Number(req.query.id)
  if (!Number.isFinite(attachmentId)) return res.status(400).json({ error: 'invalid_id' })

  const pool = getPool()
  try {
    await resolveBackend(pool)
    const row = await serveAttachment(pool, attachmentId)
    if (!row) return res.status(404).json({ error: 'not_found' })

    let fileContent
    if (Buffer.isBuffer(row.file_data)) {
      fileContent = row.file_data
    } else if (typeof row.file_data === 'string') {
      const hex = row.file_data.startsWith('\\x') ? row.file_data.slice(2) : row.file_data
      fileContent = Buffer.from(hex, 'hex')
    } else {
      fileContent = Buffer.from(row.file_data)
    }

    const safeName = String(row.file_name || 'image').replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '\\"')
    res.setHeader('Content-Type', row.mime_type || 'image/jpeg')
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`)
    res.setHeader('Content-Length', fileContent.length)
    res.setHeader('Cache-Control', 'private, max-age=3600')
    return res.end(fileContent)
  } catch (err) {
    console.error('[api/support/serve]', err)
    return res.status(500).json({ error: 'serve_failed', message: err.message })
  }
}
