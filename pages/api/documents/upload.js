// pages/api/documents/upload.js
// Upload user documents - store file content directly in database

import fs from 'fs'
import { getPool } from '../../../services/db'
import formidable from 'formidable'

export const config = {
  api: {
    bodyParser: false
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  console.log('[UPLOAD] Start')

  try {
    const form = formidable({
      keepExtensions: true,
      maxFileSize: 5 * 1024 * 1024 // 5MB
    })

    const [fields, files] = await form.parse(req)
    
    console.log('[UPLOAD] Parsed - fields:', Object.keys(fields), 'files:', Object.keys(files))

    const email = String(fields.email?.[0] || '').trim()
    if (!email) {
      return res.status(400).json({ error: 'Missing email' })
    }

    const uploadedFile = files.file?.[0]
    if (!uploadedFile) {
      return res.status(400).json({ error: 'No file uploaded' })
    }

    console.log('[UPLOAD] File:', uploadedFile.originalFilename, uploadedFile.size)

    // Validate PDF magic bytes
    const fileData = fs.readFileSync(uploadedFile.filepath)
    if (fileData.slice(0, 4).toString('hex') !== '25504446') {
      return res.status(400).json({ error: 'Invalid PDF file' })
    }

    try {
      const pool = getPool()
      // Même recherche que /api/prestations : la session peut contenir
      // l'email tel que saisi (casse, espaces), alors que users.email est normalisé.
      const usersResult = await pool.query(
        'SELECT id FROM users WHERE LOWER(TRIM(email)) = LOWER($1)',
        [email]
      )
      const users = usersResult.rows || []

      if (!users[0]) {
        return res.status(404).json({ error: 'User not found' })
      }

      const userId = users[0].id
      const ts = Date.now()
      const rand = Math.random().toString(36).substring(2, 8)
      const fileName = `doc_${userId}_${ts}_${rand}.pdf`
      
      // No need to save to disk - storing file_data in database instead
      console.log('[UPLOAD] Storing in database with file content')

      console.log('[UPLOAD] Inserting document into DB, fileData length:', fileData.length)
      const docsResult = await pool.query(
        `INSERT INTO documents (user_id, name, type, file_path, file_data, file_size, validation_status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW()) RETURNING id`,
        [userId, uploadedFile.originalFilename, 'RIB', fileName, fileData, fileData.length, 'pending']
      )
      const docs = docsResult.rows || []

      if (!docs || !docs[0]) {
        console.error('[UPLOAD] DB insert returned no rows!')
        return res.status(500).json({ error: 'DB insert failed - no id returned' })
      }

      // Remplacer les RIB précédents encore en attente (un seul pending actif)
      try {
        await pool.query(
          `UPDATE documents
           SET validation_status = 'replaced',
               rejection_reason = COALESCE(rejection_reason, 'Remplacé par un nouveau RIB soumis'),
               validated_at = COALESCE(validated_at, NOW())
           WHERE user_id = $1
             AND id <> $2
             AND UPPER(COALESCE(type, 'RIB')) = 'RIB'
             AND validation_status = 'pending'`,
          [userId, docs[0].id]
        )
      } catch (replaceErr) {
        console.warn('[UPLOAD] Could not supersede pending RIBs:', replaceErr.message)
      }

      console.log('[UPLOAD] Success, document id:', docs[0].id)
      return res.status(200).json({
        success: true,
        document: {
          id: docs[0].id,
          name: uploadedFile.originalFilename,
          size: fileData.length,
          url: `/api/documents/serve?id=${docs[0].id}`,
          validation_status: 'pending'
        }
      })
    } catch (e) {
      console.error('[UPLOAD] DB error:', e.message)
      return res.status(500).json({ error: e.message })
    }
  } catch (err) {
    console.error('[UPLOAD] Parse error:', err.message)
    return res.status(400).json({ error: err.message })
  }
}
