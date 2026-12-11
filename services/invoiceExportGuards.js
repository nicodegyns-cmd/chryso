const BILLABLE_STATUSES = ['Envoyé à la facturation', 'sent_to_billing']

function validatePrestationsForExport(rows, { repairMode = false } = {}) {
  if (!rows?.length) {
    return { ok: false, status: 404, error: 'prestations_not_found' }
  }

  if (repairMode) return { ok: true }

  for (const p of rows) {
    const status = String(p.status || '')
    if (!BILLABLE_STATUSES.includes(status)) {
      return {
        ok: false,
        status: 409,
        error: 'prestation_not_billable',
        message: `Prestation #${p.id} — statut « ${status} » (attendu: Envoyé à la facturation)`,
        prestation_id: p.id,
        prestation_status: status,
      }
    }
    const inv = String(p.invoice_number || '').trim()
    if (inv) {
      return {
        ok: false,
        status: 409,
        error: 'prestation_already_invoiced',
        message: `Prestation #${p.id} — déjà facturée (${inv})`,
        prestation_id: p.id,
        invoice_number: inv,
      }
    }
  }

  return { ok: true }
}

async function rollbackPartialExport(pool, prestationIds) {
  const ids = (prestationIds || []).map(Number).filter(Number.isFinite)
  if (!ids.length) return { rolled_back: 0 }

  const result = await pool.query(`
    UPDATE prestations
    SET invoice_number = NULL, pdf_url = NULL, updated_at = NOW()
    WHERE id = ANY($1::bigint[])
      AND status IN ('Envoyé à la facturation', 'sent_to_billing')
    RETURNING id
  `, [ids])

  return { rolled_back: result.rows?.length || 0, ids: (result.rows || []).map(r => r.id) }
}

module.exports = {
  BILLABLE_STATUSES,
  validatePrestationsForExport,
  rollbackPartialExport,
}
