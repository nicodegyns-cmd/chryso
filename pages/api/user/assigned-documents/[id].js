import { getPool } from '../../../../services/db'
import { requireAuth } from '../../../../services/apiAuth'
import { getClientIp } from '../../../../lib/clientIp'
import {
  ensureTables,
  getAssignmentForUser,
  substituteVariables,
  signAssignment,
} from '../../../../services/documentTemplates'

export const config = {
  api: { bodyParser: { sizeLimit: '2mb' } },
}

export default async function handler(req, res) {
  const authUser = requireAuth(req, res)
  if (!authUser) return

  const id = Number(req.query.id)
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'invalid_id' })
  }

  const pool = getPool()
  try {
    await ensureTables(pool)
  } catch (err) {
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  const assignment = await getAssignmentForUser(pool, id, authUser.id)
  if (!assignment) return res.status(404).json({ error: 'not_found' })

  if (req.method === 'GET') {
    const filledHtml = substituteVariables(assignment.html_content, assignment)
    return res.status(200).json({
      item: {
        id: assignment.id,
        name: assignment.name,
        status: assignment.status,
        signature_mode: assignment.signature_mode,
        signature_when: assignment.signature_when || 'on_demand',
        signed_at: assignment.signed_at,
        signer_ip: assignment.signer_ip,
        html: filledHtml,
      },
    })
  }

  if (req.method === 'POST') {
    try {
      const result = await signAssignment(pool, assignment, {
        ip: getClientIp(req),
        signatureImage: req.body?.signature_image || null,
      })
      if (result.error) {
        return res.status(result.status).json({ error: result.error, message: result.message })
      }
      return res.status(200).json({ item: result.item })
    } catch (err) {
      console.error('[api/user/assigned-documents] POST sign', err)
      return res.status(500).json({ error: 'sign_failed', message: err.message })
    }
  }

  res.setHeader('Allow', 'GET, POST')
  return res.status(405).end('Method Not Allowed')
}
