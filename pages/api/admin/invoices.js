// pages/api/admin/invoices.js — ADMIN facturation (pas de param email requis)
const { getPool } = require('../../../services/db')
const { buildInvoiceListSql } = require('../../../services/invoiceListQuery')
const { findAllDiskArchiveInvoices } = require('../../../services/userInvoiceDiskFallback')
const { enrichInvoicesWithAmounts } = require('../../../services/invoiceAmountEnricher')

function toSortableDate(value) {
  if (!value) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const pool = getPool()
    const { status, period } = req.query

    const { sql: baseSql, params } = buildInvoiceListSql()

    let sql = `SELECT * FROM (${baseSql}) inv WHERE 1=1`
    const filterParams = [...params]

    if (status && status !== 'tous') {
      filterParams.push(status)
      sql += ` AND inv.status = $${filterParams.length}`
    }

    if (period && period !== 'all') {
      const now = new Date()
      let startDate
      if (period === 'month') {
        startDate = new Date(now.getFullYear(), now.getMonth(), 1)
      } else if (period === 'quarter') {
        const quarter = Math.floor(now.getMonth() / 3)
        startDate = new Date(now.getFullYear(), quarter * 3, 1)
      } else if (period === 'year') {
        startDate = new Date(now.getFullYear(), 0, 1)
      }
      if (startDate) {
        filterParams.push(startDate.toISOString())
        sql += ` AND inv.created_at >= $${filterParams.length}`
      }
    }

    sql += ` ORDER BY inv.date DESC NULLS LAST, inv.id DESC`

    const q = await pool.query(sql, filterParams)
    const dbRows = q.rows || []

    const existingNumbers = new Set(dbRows.map((r) => r.invoice_number).filter(Boolean))

    const usersRes = await pool.query(
      'SELECT id, email, first_name, last_name, company FROM users'
    )
    let diskRows = []
    try {
      diskRows = findAllDiskArchiveInvoices(existingNumbers, usersRes.rows || [])
    } catch (diskErr) {
      console.error('[api/admin/invoices] disk fallback error:', diskErr)
    }

    // Filtres status/period sur archives disque (côté JS)
    let filteredDisk = diskRows
    if (status && status !== 'tous') {
      filteredDisk = filteredDisk.filter((r) => r.status === status)
    }
    if (period && period !== 'all') {
      const now = new Date()
      let startDate
      if (period === 'month') startDate = new Date(now.getFullYear(), now.getMonth(), 1)
      else if (period === 'quarter') {
        const quarter = Math.floor(now.getMonth() / 3)
        startDate = new Date(now.getFullYear(), quarter * 3, 1)
      } else if (period === 'year') startDate = new Date(now.getFullYear(), 0, 1)
      if (startDate) {
        filteredDisk = filteredDisk.filter((r) => {
          const d = toSortableDate(r.created_at || r.date)
          return d >= toSortableDate(startDate)
        })
      }
    }

    const invoices = [...dbRows, ...filteredDisk].sort((a, b) => {
      const da = toSortableDate(a.date || a.created_at)
      const db = toSortableDate(b.date || b.created_at)
      return db.localeCompare(da)
    })

    const enriched = await enrichInvoicesWithAmounts(pool, invoices)

    return res.status(200).json(enriched)
  } catch (err) {
    console.error('[api/admin/invoices]', err)
    return res.status(500).json({ error: err.message })
  }
}

export default handler
