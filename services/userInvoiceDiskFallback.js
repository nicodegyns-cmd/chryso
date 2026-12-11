/**
 * Factures présentes sur disque mais plus reliées en base (PDF orphelins).
 */
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')
const { getExportsDir } = require('./exportsPath')

function metaPathForPdf(pdfAbsolutePath) {
  return pdfAbsolutePath.replace(/\.pdf$/i, '.meta.json')
}

/** Lit / écrit un sidecar .meta.json pour éviter de relancer pdftotext. */
function readPdfMeta(pdfAbsolutePath) {
  const metaPath = metaPathForPdf(pdfAbsolutePath)
  if (!fs.existsSync(metaPath)) return null
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8'))
  } catch (_) {
    return null
  }
}

function writePdfMeta(pdfAbsolutePath, meta) {
  try {
    fs.writeFileSync(metaPathForPdf(pdfAbsolutePath), JSON.stringify(meta))
  } catch (_) {
    /* ignore */
  }
}

/**
 * Extrait le nom d'analytique depuis le PDF (encadré bleu / « Sous-total X »).
 * Nécessite pdftotext (poppler-utils). Résultat mis en cache dans .meta.json.
 */
function extractAnalyticNameFromPdf(pdfAbsolutePath) {
  if (!pdfAbsolutePath || !fs.existsSync(pdfAbsolutePath)) return null

  const cached = readPdfMeta(pdfAbsolutePath)
  if (cached && Object.prototype.hasOwnProperty.call(cached, 'analytic_name')) {
    return cached.analytic_name || null
  }

  let text = ''
  try {
    text = execFileSync('pdftotext', ['-layout', pdfAbsolutePath, '-'], {
      encoding: 'utf8',
      maxBuffer: 2 * 1024 * 1024,
      timeout: 8000,
    })
  } catch (_) {
    writePdfMeta(pdfAbsolutePath, { ...(cached || {}), analytic_name: null })
    return null
  }

  let analyticName = null
  const sousTotal = text.match(/Sous-total\s+([^\s\d][^\n]*?)\s{2,}/i)
    || text.match(/Sous-total\s+([A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 _\-/.]*?)(?:\s+\d|\s*$)/im)
  if (sousTotal) {
    analyticName = sousTotal[1].trim()
  }
  if (!analyticName) {
    const ref = text.match(/R[ée]f[ée]rence\s*:\s*([A-Za-zÀ-ÿ0-9]+)/i)
    if (ref) analyticName = ref[1].trim()
  }

  writePdfMeta(pdfAbsolutePath, { ...(cached || {}), analytic_name: analyticName })
  return analyticName
}

function safeCompanyPattern(user) {
  const company = String(user.company || '').trim()
  if (company) {
    return company.replace(/[^a-zA-Z0-9]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '')
  }
  const name = `${user.first_name || ''}_${user.last_name || ''}`
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_]/g, '')
  return name
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '')
}

function parseFactureFilename(name) {
  const m = name.match(/^facture-(\d{4}-\d+)-(.+)-(\d{10,13})\.pdf$/i)
  if (!m) return null
  return {
    filename: name,
    invoiceNumber: m[1],
    safeName: m[2],
    timestamp: parseInt(m[3], 10),
  }
}

function fileMatchesUser(parsed, user) {
  const pattern = safeCompanyPattern(user).toLowerCase()
  const fileSafe = String(parsed.safeName || '').toLowerCase().replace(/_+$/, '')
  const fileSlug = slugify(parsed.safeName)
  const companySlug = slugify(user.company)

  if (pattern && fileSafe) {
    if (fileSafe === pattern || fileSafe.startsWith(pattern) || pattern.startsWith(fileSafe)) return true
    const patternCompact = pattern.replace(/_/g, '')
    const fileCompact = fileSafe.replace(/_/g, '')
    if (patternCompact && fileCompact && (fileCompact.includes(patternCompact) || patternCompact.includes(fileCompact))) {
      return true
    }
  }
  if (companySlug && fileSlug && (fileSlug.includes(companySlug) || companySlug.includes(fileSlug))) {
    return true
  }

  const first = slugify(user.first_name)
  const last = slugify(user.last_name)
  const fullSlug = slugify(`${user.first_name || ''} ${user.last_name || ''}`)

  if (first && fileSlug.includes(first)) {
    if (last && fileSlug.includes(last)) return true
    const lastParts = String(user.last_name || '')
      .toLowerCase()
      .split(/[\s'’-]+/)
      .map((p) => slugify(p))
      .filter((p) => p.length > 2)
    if (lastParts.some((p) => fileSlug.includes(p))) return true
    if (fullSlug && fileSlug.includes(fullSlug)) return true
  }

  const fileNorm = fileSafe.replace(/_/g, ' ')
  const firstRaw = String(user.first_name || '').toLowerCase()
  const lastRaw = String(user.last_name || '').toLowerCase()
  if (firstRaw && lastRaw && fileNorm.includes(firstRaw) && fileNorm.includes(lastRaw.replace(/'/g, ''))) {
    return true
  }

  return false
}

function fileToPdfUrl(filename) {
  return `/api/exports/download?file=${encodeURIComponent(filename)}`
}

function findDiskOrphanInvoices(user, existingNumbers = new Set()) {
  const exportsDir = getExportsDir()
  if (!fs.existsSync(exportsDir)) {
    console.warn('[disk-fallback] dossier exports introuvable:', exportsDir, 'cwd=', process.cwd())
    return []
  }

  let allPdf = []
  try {
    allPdf = fs.readdirSync(exportsDir).filter((f) => f.toLowerCase().endsWith('.pdf'))
  } catch (e) {
    console.warn('[disk-fallback] lecture impossible:', exportsDir, e.message)
    return []
  }

  const factureFiles = allPdf.filter((f) => f.toLowerCase().startsWith('facture-'))
  const matched = factureFiles.filter((name) => {
    const parsed = parseFactureFilename(name)
    return parsed && fileMatchesUser(parsed, user)
  })

  if (matched.length === 0 && factureFiles.length > 0) {
    console.warn(
      '[disk-fallback] 0 match pour user',
      user.id,
      user.company,
      '| exportsDir=',
      exportsDir,
      '| facture PDFs=',
      factureFiles.length
    )
  }

  const byNumber = new Map()

  for (const name of matched) {
    const parsed = parseFactureFilename(name)
    if (!parsed || existingNumbers.has(parsed.invoiceNumber)) continue

    const prev = byNumber.get(parsed.invoiceNumber)
    if (!prev || parsed.timestamp > prev.timestamp) {
      byNumber.set(parsed.invoiceNumber, parsed)
    }
  }

  return [...byNumber.values()]
    .sort((a, b) => b.timestamp - a.timestamp)
    .map((parsed) => toInvoiceRowFromParsed(parsed, user))
}

function toInvoiceRowFromParsed(parsed, user) {
  const exportsDir = getExportsDir()
  const abs = path.join(exportsDir, parsed.filename)
  const analyticName = extractAnalyticNameFromPdf(abs)

  return {
    id: `disk-${parsed.invoiceNumber}`,
    prestation_ids: [],
    invoice_number: parsed.invoiceNumber,
    pdf_url: fileToPdfUrl(parsed.filename),
    user_id: user?.id || null,
    analytic_id: null,
    amount: null,
    expense_amount: 0,
    status: 'Facturé',
    created_at: new Date(parsed.timestamp).toISOString(),
    date: new Date(parsed.timestamp).toISOString().slice(0, 10),
    analytic_name: analyticName,
    analytic_code: null,
    first_name: user?.first_name || null,
    last_name: user?.last_name || null,
    email: user?.email || null,
    company_name: user?.company || null,
    user_name: user
      ? `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.company || ''
      : parsed.safeName.replace(/_/g, ' '),
    source: 'disk_archive',
  }
}

/**
 * Archives PDF sur disque non présentes en base (vue admin — tous prestataires).
 * @param {Set<string>} existingNumbers — numéros déjà retournés par la requête SQL
 * @param {Array} users — liste users { id, email, first_name, last_name, company }
 */
function findAllDiskArchiveInvoices(existingNumbers = new Set(), users = []) {
  const exportsDir = getExportsDir()
  if (!fs.existsSync(exportsDir)) return []

  let factureFiles = []
  try {
    factureFiles = fs
      .readdirSync(exportsDir)
      .filter((f) => f.toLowerCase().startsWith('facture-') && f.toLowerCase().endsWith('.pdf'))
  } catch (_) {
    return []
  }

  const byNumber = new Map()
  for (const name of factureFiles) {
    const parsed = parseFactureFilename(name)
    if (!parsed || existingNumbers.has(parsed.invoiceNumber)) continue
    const prev = byNumber.get(parsed.invoiceNumber)
    if (!prev || parsed.timestamp > prev.timestamp) {
      byNumber.set(parsed.invoiceNumber, parsed)
    }
  }

  const rows = []
  for (const parsed of byNumber.values()) {
    const user = users.find((u) => fileMatchesUser(parsed, u))
    rows.push(toInvoiceRowFromParsed(parsed, user || null))
  }

  return rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
}

module.exports = {
  findDiskOrphanInvoices,
  findAllDiskArchiveInvoices,
  safeCompanyPattern,
  parseFactureFilename,
  fileMatchesUser,
  getExportsDir,
  toInvoiceRowFromParsed,
  extractAnalyticNameFromPdf,
  writePdfMeta,
  readPdfMeta,
}
