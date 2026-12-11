import { getPool } from '../../../services/db'
import { rollbackPartialExport } from '../../../services/invoiceExportGuards'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { prestation_ids } = req.body || {}
    if (!Array.isArray(prestation_ids) || !prestation_ids.length) {
      return res.status(400).json({ error: 'prestation_ids requis' })
    }

    const pool = getPool()
    const result = await rollbackPartialExport(pool, prestation_ids)
    return res.status(200).json(result)
  } catch (err) {
    console.error('[rollback-export]', err.message)
    return res.status(500).json({ error: err.message || 'Erreur interne' })
  }
}
