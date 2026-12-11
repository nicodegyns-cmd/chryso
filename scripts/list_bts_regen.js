const { getPool } = require('../services/db')
const fs = require('fs')
const path = require('path')

function extractFile(pdfUrl) {
  if (!pdfUrl) return null
  const m = String(pdfUrl).match(/file=([^&]+)/)
  return m ? decodeURIComponent(m[1]) : null
}

;(async () => {
  const pool = getPool()
  const dir = '/home/ubuntu/chryso/public/exports'

  const prest = await pool.query(
    `SELECT p.id, u.email, u.first_name, u.last_name, u.role,
            p.date AS prest_date, p.status, p.invoice_number, p.pdf_url,
            p.created_at, p.updated_at, p.hours_actual,
            p.remuneration_infi, p.remuneration_med
     FROM prestations p
     LEFT JOIN users u ON u.id = p.user_id
     WHERE p.ebrigade_activity_name ILIKE '%BTS World Tour%'
     ORDER BY u.last_name NULLS LAST, u.first_name NULLS LAST, p.id`
  )

  const toRegen = []
  const ok = []
  const pending = []

  for (const r of prest.rows) {
    const name = `${r.first_name || ''} ${r.last_name || ''}`.trim()
    const base = {
      prestation_id: r.id,
      email: r.email,
      name,
      role: r.role,
      date: r.prest_date ? new Date(r.prest_date).toISOString().slice(0, 10) : null,
      status: r.status,
      invoice_number: r.invoice_number,
      hours: r.hours_actual,
      remu_infi: r.remuneration_infi,
      remu_med: r.remuneration_med,
      created_at: r.created_at ? new Date(r.created_at).toISOString() : null,
    }

    if (r.status === 'Envoyé à la facturation' || !r.invoice_number) {
      pending.push({ ...base, reason: 'Pas encore facturé (pas de n° / PDF)' })
      continue
    }

    const file = extractFile(r.pdf_url)
    const full = file ? path.join(dir, file) : null
    let pdfMtime = null
    let pdfNameTs = null
    if (full && fs.existsSync(full)) {
      pdfMtime = fs.statSync(full).mtime
      const tm = file.match(/-(\d{13})\.pdf$/)
      if (tm) pdfNameTs = new Date(Number(tm[1]))
    }

    const created = r.created_at ? new Date(r.created_at) : null
    const pdfRef = pdfNameTs || pdfMtime
    const reasons = []

    if (!full || !fs.existsSync(full)) {
      reasons.push('PDF manquant sur le disque')
    } else if (created && pdfRef && pdfRef < created) {
      reasons.push(`PDF antérieur à la création de la prestation (PDF ${pdfRef.toISOString().slice(0, 10)} < créé ${created.toISOString().slice(0, 10)})`)
    } else if (created && pdfRef) {
      // also flag if PDF is more than 1 day before prestation date (event day)
      const prestDay = r.prest_date ? new Date(r.prest_date) : null
      if (prestDay && pdfRef < prestDay) {
        reasons.push(`PDF antérieur à la date de prestation (PDF ${pdfRef.toISOString().slice(0, 10)} < presta ${prestDay.toISOString().slice(0, 10)})`)
      }
    }

    const row = {
      ...base,
      pdf_file: file,
      pdf_date: pdfRef ? pdfRef.toISOString().slice(0, 10) : null,
      reason: reasons.join(' ; ') || null,
    }

    if (reasons.length) toRegen.push(row)
    else ok.push(row)
  }

  // Dedupe by email for a clean user list (keep all prestation ids)
  const byEmail = new Map()
  for (const r of toRegen) {
    if (!byEmail.has(r.email)) {
      byEmail.set(r.email, {
        email: r.email,
        name: r.name,
        role: r.role,
        invoices: [],
        prestation_ids: [],
        reasons: new Set(),
      })
    }
    const u = byEmail.get(r.email)
    if (r.invoice_number && !u.invoices.includes(r.invoice_number)) u.invoices.push(r.invoice_number)
    u.prestation_ids.push(r.prestation_id)
    if (r.reason) u.reasons.add(r.reason)
  }

  console.log('========== À RÉGÉNÉRER (PDF incohérent) ==========')
  console.log(`Utilisateurs: ${byEmail.size} | Prestations: ${toRegen.length}\n`)
  let i = 1
  for (const u of byEmail.values()) {
    console.log(`${i}. ${u.name} <${u.email}>`)
    console.log(`   Rôle: ${u.role || '-'}`)
    console.log(`   Facture(s): ${u.invoices.join(', ') || '-'}`)
    console.log(`   Prestation(s): #${u.prestation_ids.join(', #')}`)
    console.log(`   Motif: ${[...u.reasons].join(' | ')}`)
    console.log('')
    i++
  }

  console.log('========== PAS ENCORE FACTURÉ (à exporter) ==========')
  for (const r of pending) {
    console.log(`- ${r.name} <${r.email}> | presta #${r.prestation_id} | ${r.date} | ${r.status}`)
  }

  console.log('\n========== OK (PDF cohérent en date — à vérifier si besoin) ==========')
  const okByEmail = new Map()
  for (const r of ok) {
    if (!okByEmail.has(r.email)) okByEmail.set(r.email, [])
    okByEmail.get(r.email).push(r)
  }
  for (const [email, rows] of okByEmail) {
    console.log(`- ${rows[0].name} <${email}> | ${rows.map(r => `${r.invoice_number} (#${r.prestation_id}, PDF ${r.pdf_date})`).join(' ; ')}`)
  }

  console.log('\n--- CSV À RÉGÉNÉRER ---')
  console.log('name;email;invoice_number;prestation_id;prestation_date;pdf_date;reason')
  for (const r of toRegen) {
    console.log([r.name, r.email, r.invoice_number, r.prestation_id, r.date, r.pdf_date, `"${r.reason}"`].join(';'))
  }

  process.exit(0)
})().catch((e) => { console.error(e); process.exit(1) })
