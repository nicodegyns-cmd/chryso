import fs from 'fs'
import path from 'path'

export default function handler(req, res) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return res.status(405).json({ error: 'Method Not Allowed' })
    }

    const { file } = req.query
    
    if (!file || typeof file !== 'string') {
      return res.status(400).json({ error: 'missing file parameter' })
    }

    // Security: only allow safe PDF filenames (no path separators or dangerous chars)
    if (!file.match(/^[\w.-]+\.pdf$/)) {
      return res.status(403).json({ error: 'invalid file' })
    }

    const filePath = path.join(process.cwd(), 'public', 'exports', file)
    
    // Prevent directory traversal
    const realPath = path.resolve(filePath)
    const exportsDir = path.resolve(path.join(process.cwd(), 'public', 'exports'))
    
    if (!realPath.startsWith(exportsDir)) {
      return res.status(403).json({ error: 'forbidden' })
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'file not found' })
    }

    const fileBuffer = fs.readFileSync(filePath)
    const inline = req.query.inline === '1' || req.query.inline === 'true'

    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${file}"`)
    res.setHeader('Content-Length', fileBuffer.length)
    
    return res.status(200).send(fileBuffer)
  } catch (err) {
    console.error('exports download error', err)
    return res.status(500).json({ error: 'internal server error' })
  }
}
