import { getPool } from '../../../../services/db'
import { requireAdmin } from '../../../../services/apiAuth'
import {
  ensureTables,
  listTemplates,
  listAllAssignments,
  createTemplate,
  DOCUMENT_VARIABLES,
} from '../../../../services/documentTemplates'

export const config = {
  api: { bodyParser: { sizeLimit: '8mb' } },
}

export default async function handler(req, res) {
  const admin = requireAdmin(req, res, { allowComptabilite: false })
  if (!admin) return

  const pool = getPool()
  try {
    await ensureTables(pool)
  } catch (err) {
    console.error('[api/admin/document-templates] tables', err)
    return res.status(503).json({ error: 'tables_missing', message: err.message })
  }

  if (req.method === 'GET') {
    try {
      if (String(req.query.assignments || '') === '1') {
        const items = await listAllAssignments(pool)
        const pending = items.filter((it) => it.status !== 'signed').length
        const signed = items.length - pending
        return res.status(200).json({ items, counts: { total: items.length, pending, signed } })
      }
      const items = await listTemplates(pool)
      return res.status(200).json({ items, variables: DOCUMENT_VARIABLES })
    } catch (err) {
      console.error('[api/admin/document-templates] GET', err)
      return res.status(500).json({ error: 'db_error', message: err.message })
    }
  }

  if (req.method === 'POST') {
    try {
      const result = await createTemplate(pool, {
        name: req.body?.name,
        html_content: req.body?.html_content,
        signature_mode: req.body?.signature_mode,
        signature_when: req.body?.signature_when,
        signature_display: req.body?.signature_display,
        service_signature_image: req.body?.service_signature_image,
        service_signature_label: req.body?.service_signature_label,
        is_template: req.body?.is_template,
        in_shop: req.body?.in_shop,
        created_by: admin.id,
      })
      if (result.error) return res.status(result.status).json({ error: result.error })
      return res.status(201).json({ item: result.item })
    } catch (err) {
      console.error('[api/admin/document-templates] POST', err)
      return res.status(500).json({ error: 'create_failed', message: err.message })
    }
  }

  res.setHeader('Allow', 'GET, POST')
  return res.status(405).end('Method Not Allowed')
}
