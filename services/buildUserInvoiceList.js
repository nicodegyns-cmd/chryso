/**
 * Liste complète des factures d'un prestataire :
 * - requête SQL groupée (factures récentes)
 * - prestations legacy (pdf_url individuels, ex. prestation-*.pdf)
 * - archives PDF sur disque (facture-*.pdf orphelins)
 */
const { buildInvoiceListSql } = require('./invoiceListQuery')
const { findDiskOrphanInvoices } = require('./userInvoiceDiskFallback')

function extractPdfFilename(url) {
  if (!url) return null
  const q = String(url).match(/[?&]file=([^&]+)/i)
  if (q) return decodeURIComponent(q[1])
  const p = String(url).match(/\/([^/?#]+\.pdf)$/i)
  return p ? p[1] : null
}

function invoiceKey(inv) {
  if (inv.invoice_number) return `num:${String(inv.invoice_number).trim()}`
  const file = extractPdfFilename(inv.pdf_url)
  if (file) return `pdf:${file.toLowerCase()}`
  return `id:${inv.id}`
}

function toSortableDate(value) {
  if (!value) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

function mergeInvoiceRow(existing, incoming) {
  if (!existing) return { ...incoming }
  const out = { ...existing }
  if (!out.pdf_url && incoming.pdf_url) out.pdf_url = incoming.pdf_url
  if (!out.invoice_number && incoming.invoice_number) out.invoice_number = incoming.invoice_number
  if (!out.analytic_name && incoming.analytic_name) out.analytic_name = incoming.analytic_name
  if (!out.analytic_code && incoming.analytic_code) out.analytic_code = incoming.analytic_code
  if (out.analytic_id == null && incoming.analytic_id != null) out.analytic_id = incoming.analytic_id
  if (!out.date_min && incoming.date_min) out.date_min = incoming.date_min
  if (incoming.amount != null && Number(incoming.amount) > 0) {
    out.amount = Number(incoming.amount)
  }
  if (incoming.expense_amount != null) {
    out.expense_amount = Number(incoming.expense_amount) || 0
  }
  if (Array.isArray(incoming.prestation_ids) && incoming.prestation_ids.length) {
    const ids = new Set([...(out.prestation_ids || []), ...incoming.prestation_ids])
    out.prestation_ids = [...ids]
  }
  // Préférer la source DB pour les montants ; garder disk pour le PDF manquant
  if (existing.source === 'db' && incoming.source === 'disk_archive' && !existing.pdf_url) {
    out.pdf_url = incoming.pdf_url
    out.source = 'db+disk'
  }
  return out
}

/**
 * Prestations avec pdf_url — une entrée par fichier PDF distinct.
 * Couvre les anciennes factures prestation-{id}.pdf non regroupées par invoice_number.
 */
async function fetchLegacyPrestationInvoices(pool, userId) {
  const res = await pool.query(
    `SELECT
       p.id,
       p.date,
       p.pdf_url,
       p.invoice_number,
       p.status,
       p.remuneration_infi,
       p.remuneration_med,
       p.expense_amount
     FROM prestations p
     WHERE p.user_id = $1
       AND COALESCE(p.status, '') != 'Annulé'
       AND p.pdf_url IS NOT NULL
       AND TRIM(p.pdf_url) != ''
     ORDER BY p.date DESC NULLS LAST, p.id DESC`,
    [userId]
  )

  const byKey = new Map()
  for (const p of res.rows || []) {
    const invNum = p.invoice_number && String(p.invoice_number).trim()
    const file = extractPdfFilename(p.pdf_url)
    const key = invNum ? `num:${invNum}` : file ? `pdf:${file.toLowerCase()}` : `id:${p.id}`
    const remu = Number(p.remuneration_infi || 0) + Number(p.remuneration_med || 0)
    const expense = Number(p.expense_amount || 0)
    const row = {
      id: p.id,
      prestation_ids: [p.id],
      invoice_number: invNum || (file ? extractInvoiceNumberFromPdf(file) : null),
      pdf_url: p.pdf_url,
      user_id: userId,
      amount: remu > 0 ? remu : null,
      expense_amount: expense,
      status: p.status || 'Facturé',
      date: toSortableDate(p.date),
      created_at: p.date,
      source: 'legacy_prestation',
    }
    if (!byKey.has(key)) {
      byKey.set(key, row)
    } else {
      const prev = byKey.get(key)
      prev.prestation_ids = [...new Set([...(prev.prestation_ids || []), p.id])]
      prev.amount = (Number(prev.amount) || 0) + remu
      prev.expense_amount = (Number(prev.expense_amount) || 0) + expense
      if ((p.id || 0) > (prev.id || 0)) {
        prev.id = p.id
        prev.pdf_url = p.pdf_url
        prev.date = toSortableDate(p.date)
      }
    }
  }
  return [...byKey.values()]
}

function extractInvoiceNumberFromPdf(filename) {
  const m = String(filename).match(/facture-(\d{4}-\d+)-/i)
  return m ? m[1] : null
}

/**
 * Construit la liste complète des factures visibles pour un prestataire.
 */
async function buildUserInvoiceList(pool, user) {
  const { sql, params } = buildInvoiceListSql({ userId: user.id })
  const dbRows = (await pool.query(sql, params)).rows || []

  const merged = new Map()
  const pdfFilesSeen = new Set()
  const numbersSeen = new Set()

  const addRow = (row, source) => {
    const entry = { ...row, source: row.source || source }
    const key = invoiceKey(entry)
    const file = extractPdfFilename(entry.pdf_url)
    if (file) pdfFilesSeen.add(file.toLowerCase())
    if (entry.invoice_number) numbersSeen.add(String(entry.invoice_number).trim())

    if (merged.has(key)) {
      merged.set(key, mergeInvoiceRow(merged.get(key), entry))
    } else {
      merged.set(key, entry)
    }
  }

  for (const row of dbRows) addRow(row, 'db')

  const legacyRows = await fetchLegacyPrestationInvoices(pool, user.id)
  for (const row of legacyRows) {
    const key = invoiceKey(row)
    const file = extractPdfFilename(row.pdf_url)
    if (file && pdfFilesSeen.has(file.toLowerCase()) && merged.has(key)) continue
    if (row.invoice_number && numbersSeen.has(String(row.invoice_number)) && merged.has(key)) {
      const existing = merged.get(key)
      if (!existing.pdf_url && row.pdf_url) {
        merged.set(key, mergeInvoiceRow(existing, row))
      }
      continue
    }
    addRow(row, 'legacy_prestation')
  }

  const diskRows = findDiskOrphanInvoices(user, numbersSeen)
  const candidateNums = [...new Set(
    diskRows.map((row) => String(row.invoice_number || '').trim()).filter(Boolean)
  )]
  let ownedNumbers = new Set()
  if (candidateNums.length) {
    const owned = await pool.query(
      `SELECT DISTINCT BTRIM(invoice_number) AS invoice_number
       FROM prestations
       WHERE BTRIM(invoice_number) = ANY($1::text[])
         AND COALESCE(status, '') != 'Annulé'`,
      [candidateNums]
    )
    ownedNumbers = new Set((owned.rows || []).map((row) => String(row.invoice_number || '').trim()))
  }
  for (const row of diskRows) {
    const num = String(row.invoice_number || '').trim()
    // Un PDF dont le numéro est déjà porté par une prestation n'est pas une archive orpheline.
    // Sinon il réapparaît chez le prestataire cité dans le nom de fichier.
    if (num && ownedNumbers.has(num)) continue
    const key = invoiceKey(row)
    const file = extractPdfFilename(row.pdf_url)
    if (file && pdfFilesSeen.has(file.toLowerCase())) continue
    if (merged.has(key)) {
      const existing = merged.get(key)
      if (!existing.pdf_url) merged.set(key, mergeInvoiceRow(existing, row))
      continue
    }
    addRow(row, 'disk_archive')
  }

  return [...merged.values()].sort((a, b) => {
    const da = toSortableDate(a.date || a.created_at)
    const db = toSortableDate(b.date || b.created_at)
    return db.localeCompare(da)
  })
}

module.exports = {
  buildUserInvoiceList,
  extractPdfFilename,
  invoiceKey,
}
