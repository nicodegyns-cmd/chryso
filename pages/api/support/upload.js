import fs from 'fs'
import { getPool } from '../../../services/db'
import { resolveBackend, uploadAttachment } from '../../../services/supportBackend'
import formidable from 'formidable'

export const config = {
  api: { bodyParser: false },
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).end('Method Not Allowed')
  }

  const pool = getPool()
  let backend
  try {
    backend = await resolveBackend(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  try {
    const form = formidable({
      keepExtensions: true,
      maxFileSize: 5 * 1024 * 1024,
    })

    const [fields, files] = await form.parse(req)
    const email = fields.email?.[0]
    if (!email) return res.status(400).json({ error: 'email_required' })

    const uploadedFile = files.file?.[0]
    if (!uploadedFile) return res.status(400).json({ error: 'no_file' })

    const fileData = fs.readFileSync(uploadedFile.filepath)
    const mimeType = uploadedFile.mimetype || 'application/octet-stream'
    const fileName = uploadedFile.originalFilename || 'image'

    const result = await uploadAttachment(backend.pool, email, {
      fileName,
      mimeType,
      fileData,
    })

    if (result.error) return res.status(result.status).json({ error: result.error })
    return res.status(result.status).json(result.attachment)
  } catch (err) {
    console.error('[api/support/upload]', err)
    return res.status(500).json({ error: 'upload_failed', message: err.message })
  }
}
