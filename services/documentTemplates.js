const fs = require('fs')
const path = require('path')
const { sanitizeBandHtml } = require('../lib/sanitizeDocumentHtml')
const { DOCUMENT_PAGE_CSS } = require('../lib/documentPageCss')
const { getExportsDir } = require('./exportsPath')

const DOCUMENT_VARIABLES = [
  { key: 'prenom', label: 'Prénom' },
  { key: 'nom', label: 'Nom' },
  { key: 'nom_complet', label: 'Nom complet' },
  { key: 'email', label: 'Email' },
  { key: 'telephone', label: 'Téléphone' },
  { key: 'adresse', label: 'Adresse' },
  { key: 'ninami', label: "N° INAMI" },
  { key: 'niss', label: 'NISS' },
  { key: 'bce', label: 'BCE' },
  { key: 'societe', label: 'Société' },
  { key: 'compte', label: 'Compte bancaire' },
  { key: 'fonction', label: 'Fonction' },
  { key: 'role', label: 'Rôle' },
  { key: 'date_du_jour', label: 'Date du jour' },
  { key: 'date_inscription', label: 'Date d’inscription' },
]

const DEFAULT_SIGNATURE_DISPLAY = {
  title: true,
  drawing: true,
  name: true,
  datetime: true,
  ip: true,
}

const SIGNATURE_MODES = new Set(['validate', 'drawn'])
const SIGNATURE_WHEN = new Set(['login', 'on_demand'])

function rowsOf(q) {
  if (!q) return []
  if (Array.isArray(q.rows)) return q.rows
  if (Array.isArray(q) && Array.isArray(q[0])) return q[0]
  if (Array.isArray(q)) return q
  return []
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function stripScripts(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
}

function formatDateFr(date = new Date()) {
  return new Date(date).toLocaleString('fr-BE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDateOnlyFr(date = new Date()) {
  return new Date(date).toLocaleDateString('fr-BE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

function buildVariableMap(user) {
  const first = String(user?.first_name || '').trim()
  const last = String(user?.last_name || '').trim()
  const role = Array.isArray(user?.role) ? user.role.join(', ') : String(user?.role || '')
  return {
    prenom: first,
    nom: last,
    nom_complet: [first, last].filter(Boolean).join(' '),
    email: user?.email || '',
    telephone: user?.telephone || '',
    adresse: user?.address || '',
    ninami: user?.ninami || '',
    niss: user?.niss || '',
    bce: user?.bce || '',
    societe: user?.company || '',
    compte: user?.account || '',
    fonction: user?.fonction || '',
    role,
    date_du_jour: formatDateOnlyFr(),
    date_inscription: user?.created_at ? formatDateOnlyFr(user.created_at) : '',
  }
}

function substituteVariables(html, user) {
  const values = buildVariableMap(user)
  let out = String(html || '')
  out = out.replace(
    /<span([^>]*?)data-var=["']([^"']+)["']([^>]*)>[\s\S]*?<\/span>/gi,
    (full, pre, key, post) => {
      const value = escapeHtml(values[String(key).toLowerCase()] || '')
      const attrs = `${pre || ''} ${post || ''}`
      const size = attrs.match(/font-size\s*:\s*([^;"']+)/i)
      if (size) return `<span style="font-size:${size[1].trim()}">${value}</span>`
      return value
    }
  )
  out = out.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_, key) => {
    const value = values[String(key).toLowerCase()]
    return value == null ? '' : escapeHtml(value)
  })
  out = out.replace(/&nbsp;/gi, ' ')
  for (let i = 0; i < 4; i += 1) {
    const next = out.replace(/<(span|font|b|i|u|strong|em)(?:\s[^>]*)?>\s*<\/\1>/gi, '')
    if (next === out) break
    out = next
  }
  out = out.replace(/\s+([,.;:!?])/g, '$1')
  out = out.replace(/[ \t\u00a0]{2,}/g, ' ')
  out = out.replace(/\s+<\/p>/gi, '</p>')
  return out
}

async function ensureTables(pool) {
  const sqlPath = path.join(process.cwd(), 'sql', '044_create_document_templates.sql')
  const sql = fs.readFileSync(sqlPath, 'utf8')
  const statements = sql
    .split(';')
    .map((s) => s.replace(/^--[^\n]*\n?/gm, '').trim())
    .filter((s) => s.length > 0)
  for (const statement of statements) {
    await pool.query(statement)
  }
  await pool.query('ALTER TABLE document_assignments ADD COLUMN IF NOT EXISTS signed_pdf BYTEA')
  await pool.query(`ALTER TABLE document_templates ADD COLUMN IF NOT EXISTS signature_when VARCHAR(20) NOT NULL DEFAULT 'on_demand'`)
  await pool.query('ALTER TABLE document_templates ADD COLUMN IF NOT EXISTS is_template BOOLEAN NOT NULL DEFAULT TRUE')
  await pool.query(`ALTER TABLE document_templates ADD COLUMN IF NOT EXISTS signature_display JSONB NOT NULL DEFAULT '{"title":true,"drawing":true,"name":true,"datetime":true,"ip":true}'::jsonb`)
  await pool.query('ALTER TABLE document_templates ADD COLUMN IF NOT EXISTS service_signature_image TEXT')
  await pool.query(`ALTER TABLE document_templates ADD COLUMN IF NOT EXISTS service_signature_label VARCHAR(120) NOT NULL DEFAULT ''`)
  await pool.query('ALTER TABLE document_templates ADD COLUMN IF NOT EXISTS in_shop BOOLEAN')
  await pool.query(`
    UPDATE document_templates
    SET in_shop = TRUE
    WHERE in_shop IS NULL
      AND is_template = FALSE
      AND signature_when = 'on_demand'
  `)
  await pool.query(`UPDATE document_templates SET in_shop = FALSE WHERE in_shop IS NULL`)
  await pool.query('ALTER TABLE document_templates ALTER COLUMN in_shop SET DEFAULT FALSE')
  await pool.query('ALTER TABLE document_templates ALTER COLUMN in_shop SET NOT NULL')
  await pool.query('ALTER TABLE document_assignments DROP CONSTRAINT IF EXISTS document_assignments_unique_user')
  await pool.query('DROP INDEX IF EXISTS document_requests_pending_unique')
  await pool.query('ALTER TABLE document_assignments ADD COLUMN IF NOT EXISTS blocking BOOLEAN')
  await pool.query(`
    UPDATE document_assignments a
    SET blocking = COALESCE(t.signature_when = 'login', FALSE)
    FROM document_templates t
    WHERE a.template_id = t.id AND a.blocking IS NULL
  `)
  await pool.query(`UPDATE document_assignments SET blocking = TRUE WHERE blocking IS NULL`)
  await pool.query('ALTER TABLE document_assignments ALTER COLUMN blocking SET DEFAULT TRUE')
  await pool.query('ALTER TABLE document_assignments ALTER COLUMN blocking SET NOT NULL')
}

function normalizeSignatureMode(mode) {
  const value = String(mode || 'validate').toLowerCase()
  return SIGNATURE_MODES.has(value) ? value : 'validate'
}

function normalizeSignatureWhen(value) {
  const v = String(value || 'on_demand').toLowerCase()
  return SIGNATURE_WHEN.has(v) ? v : 'on_demand'
}

function normalizeIsTemplate(value, fallback = true) {
  if (value === false || value === 0 || value === '0' || value === 'false') return false
  if (value === true || value === 1 || value === '1' || value === 'true') return true
  return fallback
}

function normalizeInShop(value, fallback = false) {
  return asBool(value, fallback)
}

function asBool(value, fallback) {
  if (value === false || value === 0 || value === '0' || value === 'false') return false
  if (value === true || value === 1 || value === '1' || value === 'true') return true
  return fallback
}

function normalizeSignatureDisplay(value) {
  let src = value
  if (typeof src === 'string') {
    try { src = JSON.parse(src) } catch { src = {} }
  }
  if (!src || typeof src !== 'object') src = {}
  return {
    title: asBool(src.title, DEFAULT_SIGNATURE_DISPLAY.title),
    drawing: asBool(src.drawing, DEFAULT_SIGNATURE_DISPLAY.drawing),
    name: asBool(src.name, DEFAULT_SIGNATURE_DISPLAY.name),
    datetime: asBool(src.datetime, DEFAULT_SIGNATURE_DISPLAY.datetime),
    ip: asBool(src.ip, DEFAULT_SIGNATURE_DISPLAY.ip),
  }
}

async function listTemplates(pool) {
  const q = await pool.query(`
    SELECT
      t.id, t.name, t.signature_mode, t.signature_when, t.is_template, t.in_shop, t.created_at, t.updated_at,
      (SELECT COUNT(*)::int FROM document_assignments a WHERE a.template_id = t.id) AS sent_count,
      (SELECT COUNT(*)::int FROM document_assignments a WHERE a.template_id = t.id AND a.status = 'signed') AS signed_count
    FROM document_templates t
    ORDER BY t.updated_at DESC
  `)
  return rowsOf(q)
}

async function getTemplate(pool, id) {
  const q = await pool.query(
    `SELECT id, name, html_content, signature_mode, signature_when, signature_display,
            service_signature_image, service_signature_label,
            is_template, in_shop, created_by, created_at, updated_at
     FROM document_templates WHERE id = $1`,
    [id]
  )
  return rowsOf(q)[0] || null
}

async function getTemplateAssignments(pool, templateId) {
  const q = await pool.query(
    `SELECT
       a.id, a.user_id, a.status, a.signed_at, a.signer_ip, a.created_at, a.blocking,
       (a.signed_pdf IS NOT NULL) AS has_pdf,
       u.email, u.first_name, u.last_name
     FROM document_assignments a
     JOIN users u ON u.id = a.user_id
     WHERE a.template_id = $1
     ORDER BY a.created_at DESC`,
    [templateId]
  )
  return rowsOf(q)
}

async function listAllAssignments(pool) {
  const q = await pool.query(
    `SELECT
       a.id, a.template_id, a.user_id, a.status, a.signed_at, a.signer_ip, a.created_at, a.blocking,
       (a.signed_pdf IS NOT NULL) AS has_pdf,
       t.name AS document_name, t.signature_mode, t.signature_when,
       u.email, u.first_name, u.last_name
     FROM document_assignments a
     JOIN document_templates t ON t.id = a.template_id
     JOIN users u ON u.id = a.user_id
     ORDER BY
       CASE WHEN a.status = 'signed' THEN 1 ELSE 0 END,
       COALESCE(a.signed_at, a.created_at) DESC`
  )
  return rowsOf(q)
}

function normalizeServiceSignatureLabel(value, fallback = '') {
  const text = value == null ? fallback : String(value)
  return text.replace(/\s+/g, ' ').trim().slice(0, 120)
}

function normalizeServiceSignatureImage(value, fallback = null) {
  if (value === null) return null
  if (value === undefined) return fallback
  const raw = String(value || '').trim()
  if (!raw) return null
  if (!/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(raw)) return fallback
  if (raw.length > 2800000) return fallback
  return raw
}

async function createTemplate(pool, { name, html_content, signature_mode, signature_when, signature_display, service_signature_image, service_signature_label, is_template, in_shop, created_by }) {
  const title = String(name || '').trim()
  if (!title) return { error: 'name_required', status: 400 }
  const display = normalizeSignatureDisplay(signature_display)
  const serviceImage = normalizeServiceSignatureImage(service_signature_image, null)
  const serviceLabel = normalizeServiceSignatureLabel(service_signature_label, '')
  const asTemplate = normalizeIsTemplate(is_template, true)
  const when = normalizeSignatureWhen(signature_when)
  const shop = !asTemplate && when !== 'login' && normalizeInShop(in_shop, false)
  const q = await pool.query(
    `INSERT INTO document_templates (
       name, html_content, signature_mode, signature_when, signature_display,
       service_signature_image, service_signature_label, is_template, in_shop, created_by
     )
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)
     RETURNING id, name, html_content, signature_mode, signature_when, signature_display,
               service_signature_image, service_signature_label, is_template, in_shop, created_by, created_at, updated_at`,
    [
      title,
      stripScripts(html_content),
      normalizeSignatureMode(signature_mode),
      when,
      JSON.stringify(display),
      serviceImage,
      serviceLabel,
      asTemplate,
      shop,
      created_by || null,
    ]
  )
  return { item: rowsOf(q)[0] }
}

async function updateTemplate(pool, id, { name, html_content, signature_mode, signature_when, signature_display, service_signature_image, service_signature_label, is_template, in_shop }) {
  const current = await getTemplate(pool, id)
  if (!current) return { error: 'not_found', status: 404 }
  const title = name != null ? String(name).trim() : current.name
  if (!title) return { error: 'name_required', status: 400 }
  const html = html_content != null ? stripScripts(html_content) : current.html_content
  const mode = signature_mode != null ? normalizeSignatureMode(signature_mode) : current.signature_mode
  const when = signature_when != null ? normalizeSignatureWhen(signature_when) : current.signature_when
  const display = signature_display != null
    ? normalizeSignatureDisplay(signature_display)
    : normalizeSignatureDisplay(current.signature_display)
  const serviceImage = service_signature_image !== undefined
    ? normalizeServiceSignatureImage(service_signature_image, current.service_signature_image || null)
    : (current.service_signature_image || null)
  const serviceLabel = service_signature_label !== undefined
    ? normalizeServiceSignatureLabel(service_signature_label, current.service_signature_label || '')
    : normalizeServiceSignatureLabel(current.service_signature_label, '')
  const asTemplate = is_template != null ? normalizeIsTemplate(is_template, current.is_template !== false) : current.is_template !== false
  const shop = !asTemplate && when !== 'login' && normalizeInShop(
    in_shop !== undefined ? in_shop : current.in_shop,
    false
  )
  const q = await pool.query(
    `UPDATE document_templates
     SET name = $1, html_content = $2, signature_mode = $3, signature_when = $4, signature_display = $5::jsonb,
         service_signature_image = $6, service_signature_label = $7, is_template = $8, in_shop = $9, updated_at = NOW()
     WHERE id = $10
     RETURNING id, name, html_content, signature_mode, signature_when, signature_display,
               service_signature_image, service_signature_label, is_template, in_shop, created_by, created_at, updated_at`,
    [title, html, mode, when, JSON.stringify(display), serviceImage, serviceLabel, asTemplate, shop, id]
  )
  return { item: rowsOf(q)[0] }
}

async function deleteTemplate(pool, id) {
  const q = await pool.query('DELETE FROM document_templates WHERE id = $1 RETURNING id', [id])
  if (!rowsOf(q)[0]) return { error: 'not_found', status: 404 }
  return { ok: true }
}

function normalizeIdList(value) {
  const arr = Array.isArray(value) ? value : []
  return [...new Set(arr.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0))]
}

function normalizeRoleList(role, roles) {
  const raw = []
  if (Array.isArray(roles)) raw.push(...roles)
  if (role != null && role !== '') raw.push(role)
  return [...new Set(raw.map((r) => String(r).trim()).filter(Boolean))]
}

async function sendTemplate(pool, templateId, { recipientType, userId, role, roles, exemptUserIds }) {
  const template = await getTemplate(pool, templateId)
  if (!template) return { error: 'not_found', status: 404 }
  if (!String(template.html_content || '').trim()) {
    return { error: 'empty_document', status: 400, message: 'Le document est vide.' }
  }

  const blockingDefault = normalizeSignatureWhen(template.signature_when) === 'login'
  const exempt = blockingDefault ? normalizeIdList(exemptUserIds) : []

  let where = `
    email IS NOT NULL AND TRIM(email) != ''
    AND COALESCE(onboarding_status, '') NOT IN ('invited', 'deleted')
  `
  const params = [templateId]
  if (recipientType === 'individual') {
    if (!userId) return { error: 'user_required', status: 400 }
    params.push(userId)
    where += ` AND id = $${params.length}`
  } else if (recipientType === 'role') {
    const roleList = normalizeRoleList(role, roles)
    if (!roleList.length) return { error: 'role_required', status: 400 }
    const likes = roleList.map((name) => {
      params.push(`%${name}%`)
      return `role ILIKE $${params.length}`
    })
    where += ` AND (${likes.join(' OR ')})`
  } else if (recipientType !== 'all') {
    return { error: 'invalid_recipient', status: 400 }
  }

  params.push(blockingDefault)
  const blockingIdx = params.length
  params.push(exempt)
  const exemptIdx = params.length

  const q = await pool.query(
    `INSERT INTO document_assignments (template_id, user_id, blocking)
     SELECT $1, id, CASE
       WHEN $${blockingIdx}::boolean = FALSE THEN FALSE
       WHEN id = ANY($${exemptIdx}::bigint[]) THEN FALSE
       ELSE TRUE
     END
     FROM users
     WHERE ${where}
       AND NOT EXISTS (
         SELECT 1 FROM document_assignments a
         WHERE a.template_id = $1 AND a.user_id = users.id
       )
     RETURNING id, user_id`,
    params
  )
  const inserted = rowsOf(q)
  if (exempt.length && blockingDefault) {
    await pool.query(
      `UPDATE document_assignments
       SET blocking = FALSE
       WHERE template_id = $1
         AND status = 'pending'
         AND user_id = ANY($2::bigint[])`,
      [templateId, exempt]
    )
  }
  let recipients = []
  if (inserted.length > 0) {
    const usersQ = await pool.query(
      `SELECT id, email, first_name
       FROM users
       WHERE id = ANY($1::bigint[])`,
      [inserted.map((row) => row.user_id)]
    )
    recipients = rowsOf(usersQ)
  }
  return { sent: inserted.length, template, recipients }
}

async function setAssignmentBlocking(pool, assignmentId, blocking) {
  const q = await pool.query(
    `UPDATE document_assignments
     SET blocking = $2
     WHERE id = $1 AND status = 'pending'
     RETURNING id, blocking, status, user_id, template_id`,
    [assignmentId, blocking === false ? false : true]
  )
  const item = rowsOf(q)[0]
  if (!item) return { error: 'not_found', status: 404, message: 'Envoi introuvable ou déjà signé.' }
  return { item }
}

async function listCatalogForUser(pool, userId) {
  const q = await pool.query(
    `SELECT
       t.id, t.name, t.signature_mode, t.signature_when, t.updated_at,
       a.id AS assignment_id,
       a.status AS assignment_status,
       a.signed_at,
       r.status AS request_status,
       r.created_at AS requested_at
     FROM document_templates t
     LEFT JOIN LATERAL (
       SELECT id, status, signed_at
       FROM document_assignments
       WHERE template_id = t.id AND user_id = $1
       ORDER BY created_at DESC
       LIMIT 1
     ) a ON TRUE
     LEFT JOIN LATERAL (
       SELECT status, created_at
       FROM document_requests
       WHERE template_id = t.id AND user_id = $1
       ORDER BY created_at DESC
       LIMIT 1
     ) r ON TRUE
     WHERE t.is_template = FALSE
       AND t.in_shop = TRUE
       AND TRIM(COALESCE(t.html_content, '')) <> ''
     ORDER BY t.name ASC`,
    [userId]
  )
  return rowsOf(q)
}

function pendingRequestItem(row, template) {
  return {
    kind: 'request',
    id: row.id,
    status: 'pending',
    created_at: row.created_at,
    template_id: template.id,
    name: template.name,
  }
}

async function requestCatalogDocument(pool, templateId, userId) {
  const template = await getTemplate(pool, templateId)
  if (!template) return { error: 'not_found', status: 404, message: 'Document introuvable.' }
  if (normalizeIsTemplate(template.is_template, true) || !normalizeInShop(template.in_shop, false)) {
    return { error: 'not_in_catalog', status: 400, message: 'Ce document n’est pas disponible dans la boutique.' }
  }
  if (!String(template.html_content || '').trim()) {
    return { error: 'empty_document', status: 400, message: 'Le document est vide.' }
  }

  const inserted = await pool.query(
    `INSERT INTO document_requests (template_id, user_id, status)
     VALUES ($1, $2, 'pending')
     RETURNING id, status, created_at`,
    [templateId, userId]
  )
  return { item: pendingRequestItem(rowsOf(inserted)[0], template) }
}

async function listUserPendingRequests(pool, userId) {
  const q = await pool.query(
    `SELECT
       r.id, r.status, r.created_at, r.note,
       t.id AS template_id, t.name, t.signature_mode, t.signature_when
     FROM document_requests r
     JOIN document_templates t ON t.id = r.template_id
     WHERE r.user_id = $1 AND r.status = 'pending'
     ORDER BY r.created_at DESC`,
    [userId]
  )
  return rowsOf(q)
}

async function countPendingDocumentRequests(pool) {
  const q = await pool.query(
    `SELECT COUNT(*)::int AS count FROM document_requests WHERE status = 'pending'`
  )
  return rowsOf(q)[0]?.count || 0
}

async function listAdminDocumentRequests(pool) {
  const q = await pool.query(
    `SELECT
       r.id, r.status, r.created_at, r.note, r.reviewed_at,
       t.id AS template_id, t.name, t.signature_mode, t.signature_when,
       u.id AS user_id, u.email, u.first_name, u.last_name
     FROM document_requests r
     JOIN document_templates t ON t.id = r.template_id
     JOIN users u ON u.id = r.user_id
     WHERE r.status = 'pending'
     ORDER BY r.created_at ASC`
  )
  return rowsOf(q)
}

async function reviewDocumentRequest(pool, requestId, { action, note, adminId }) {
  const q = await pool.query(
    `SELECT id, template_id, user_id, status FROM document_requests WHERE id = $1`,
    [requestId]
  )
  const request = rowsOf(q)[0]
  if (!request) return { error: 'not_found', status: 404, message: 'Demande introuvable.' }
  if (request.status !== 'pending') {
    return { error: 'already_reviewed', status: 409, message: 'Cette demande a déjà été traitée.' }
  }

  if (action === 'reject') {
    await pool.query(
      `UPDATE document_requests
       SET status = 'rejected', reviewed_at = NOW(), reviewed_by = $2, note = $3
       WHERE id = $1`,
      [requestId, adminId || null, note || null]
    )
    return { ok: true, status: 'rejected' }
  }

  if (action !== 'approve') {
    return { error: 'invalid_action', status: 400, message: 'Action invalide.' }
  }

  const template = await getTemplate(pool, request.template_id)
  if (!template || !String(template.html_content || '').trim()) {
    return { error: 'empty_document', status: 400, message: 'Le document est vide, impossible de le générer.' }
  }

  await pool.query(
    `INSERT INTO document_assignments (template_id, user_id)
     VALUES ($1, $2)`,
    [request.template_id, request.user_id]
  )
  await pool.query(
    `UPDATE document_requests
     SET status = 'approved', reviewed_at = NOW(), reviewed_by = $2, note = $3
     WHERE id = $1`,
    [requestId, adminId || null, note || null]
  )
  return { ok: true, status: 'approved' }
}

async function listAssignmentsForUser(pool, userId) {
  const q = await pool.query(
    `SELECT
       a.id, a.status, a.signed_at, a.signer_ip, a.created_at, a.blocking,
       t.id AS template_id, t.name, t.signature_mode, t.signature_when
     FROM document_assignments a
     JOIN document_templates t ON t.id = a.template_id
     WHERE a.user_id = $1
     ORDER BY
       CASE WHEN a.status = 'pending' THEN 0 ELSE 1 END,
       a.created_at DESC`,
    [userId]
  )
  return rowsOf(q)
}

async function getAssignmentById(pool, assignmentId) {
  const q = await pool.query(
    `SELECT
       a.id, a.template_id, a.user_id, a.status, a.signed_at, a.signer_ip,
       a.signature_image, a.signed_pdf, a.created_at,
       t.name, t.html_content, t.signature_mode, t.signature_when, t.signature_display,
       t.service_signature_image, t.service_signature_label,
       u.email, u.first_name, u.last_name, u.telephone, u.address,
       u.ninami, u.niss, u.bce, u.company, u.account, u.fonction, u.role, u.created_at
     FROM document_assignments a
     JOIN document_templates t ON t.id = a.template_id
     JOIN users u ON u.id = a.user_id
     WHERE a.id = $1`,
    [assignmentId]
  )
  return rowsOf(q)[0] || null
}

function signatureImageFromRow(value) {
  if (!value) return null
  if (typeof value === 'string') return value
  if (Buffer.isBuffer(value)) {
    const text = value.toString('utf8')
    if (text.startsWith('data:image/')) return text
  }
  return null
}

async function getAssignmentForUser(pool, assignmentId, userId) {
  const q = await pool.query(
    `SELECT
       a.id, a.template_id, a.user_id, a.status, a.signed_at, a.signer_ip,
       a.signature_image, a.created_at,
       t.name, t.html_content, t.signature_mode, t.signature_when, t.signature_display,
       t.service_signature_image, t.service_signature_label,
       u.email, u.first_name, u.last_name, u.telephone, u.address,
       u.ninami, u.niss, u.bce, u.company, u.account, u.fonction, u.role, u.created_at
     FROM document_assignments a
     JOIN document_templates t ON t.id = a.template_id
     JOIN users u ON u.id = a.user_id
     WHERE a.id = $1 AND a.user_id = $2`,
    [assignmentId, userId]
  )
  return rowsOf(q)[0] || null
}

function buildSignatureBlock({ user, mode, signedAt, ip, signatureImage, display }) {
  const flags = normalizeSignatureDisplay(display)
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.email
  const when = formatDateFr(signedAt)
  const parts = []
  if (flags.title) {
    parts.push('<div style="font-weight:700;font-size:12pt;margin-bottom:6px">Lu et approuvé</div>')
  }
  if (flags.drawing && mode === 'drawn' && signatureImage) {
    parts.push(`<div style="margin:8px 0 10px"><img src="${signatureImage}" alt="Signature" style="max-width:240px;height:auto;display:block" /></div>`)
  }
  const meta = []
  if (flags.name) meta.push(`<div><strong>${escapeHtml(name)}</strong></div>`)
  if (flags.datetime) meta.push(`<div>Signé le ${escapeHtml(when)}</div>`)
  if (flags.ip) meta.push(`<div>Adresse IP : ${escapeHtml(ip || '—')}</div>`)
  if (meta.length) {
    parts.push(`<div style="font-size:11pt;line-height:1.5">${meta.join('')}</div>`)
  }
  if (!parts.length) return ''
  return `
    <div class="signature-block" style="margin-top:16px;margin-bottom:8px;padding-top:6px">
      ${parts.join('')}
    </div>
  `
}

function stripSignaturePlaceholders(html) {
  return String(html || '')
    .replace(/<div[^>]*class="[^"]*doc-signature-slot[^"]*"[^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<span[^>]*data-var=["']signature["'][^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/\{\{\s*signature\s*\}\}/gi, '')
}

function injectSignature(html, block) {
  return stripSignaturePlaceholders(html) + (block || '')
}

function buildServiceSignatureMarkup(image, label, width = '160px') {
  const caption = label
    ? `<p class="doc-service-signature-caption">${escapeHtml(label)}</p>`
    : ''
  return `<div class="doc-service-signature-slot"><img class="doc-img" data-service-signature="1" alt="Signature du service" src="${image}" style="width:${width};height:auto;display:block" />${caption}</div>`
}

function injectServiceSignature(html, image, label) {
  let out = String(html || '')
  const caption = normalizeServiceSignatureLabel(label, '')
  if (!image) {
    return out
      .replace(/<span[^>]*data-var=["']signature_service["'][^>]*>[\s\S]*?<\/span>/gi, '')
      .replace(/\{\{\s*signature_service\s*\}\}/gi, '')
  }
  out = out.replace(/<div[^>]*class="[^"]*doc-service-signature-slot[^"]*"[^>]*>[\s\S]*?<\/div>/gi, (full) => {
    const width = (full.match(/width\s*:\s*([^;"']+)/i) || [])[1]
    return buildServiceSignatureMarkup(image, caption, (width || '160px').trim())
  })
  const block = buildServiceSignatureMarkup(image, caption)
  out = out.replace(/<span[^>]*data-var=["']signature_service["'][^>]*>[\s\S]*?<\/span>/gi, block)
  out = out.replace(/\{\{\s*signature_service\s*\}\}/gi, block)
  return out
}

function extractDivByClass(html, className) {
  const src = String(html || '')
  const re = new RegExp(`<div([^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*)>`, 'i')
  const m = src.match(re)
  if (!m || m.index == null) return { inner: '', rest: src, found: false }
  const openEnd = m.index + m[0].length
  let depth = 1
  let i = openEnd
  while (i < src.length && depth > 0) {
    const nextOpen = src.toLowerCase().indexOf('<div', i)
    const nextClose = src.toLowerCase().indexOf('</div>', i)
    if (nextClose < 0) break
    if (nextOpen >= 0 && nextOpen < nextClose) {
      depth += 1
      i = nextOpen + 4
    } else {
      depth -= 1
      if (depth === 0) {
        return {
          inner: src.slice(openEnd, nextClose),
          rest: src.slice(0, m.index) + src.slice(nextClose + 6),
          found: true,
          attrs: m[1] || '',
        }
      }
      i = nextClose + 6
    }
  }
  return { inner: '', rest: src, found: false, attrs: '' }
}

function styleFromAttrs(attrs) {
  const m = String(attrs || '').match(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i)
  const css = (m && (m[2] || m[3])) || ''
  if (!css.trim()) return ''
  return ` style="${css.replace(/"/g, '&quot;')}"`
}

function splitRunningHtml(html) {
  let rest = String(html || '')
  const header = extractDivByClass(rest, 'doc-header')
  rest = header.rest
  const footer = extractDivByClass(rest, 'doc-footer')
  rest = footer.rest
  const body = extractDivByClass(rest, 'doc-body')
  return {
    header: header.found ? header.inner : '',
    footer: footer.found ? footer.inner : '',
    body: body.found ? body.inner : body.rest,
    headerStyle: styleFromAttrs(header.attrs),
    footerStyle: styleFromAttrs(footer.attrs),
    bodyStyle: styleFromAttrs(body.attrs),
  }
}

function bandHasContent(html) {
  const src = String(html || '')
  if (/<img|<table|<svg|doc-textbox|doc-box/i.test(src)) return true
  return src.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().length > 0
}

const FONT_SIZE_MAP = {
  1: '8pt', 2: '10pt', 3: '12pt', 4: '14pt', 5: '18pt', 6: '24pt', 7: '36pt',
}

function normalizeFontTags(html) {
  let out = String(html || '')
  for (let n = 0; n < 8; n += 1) {
    const next = out.replace(/<font([^>]*)>([\s\S]*?)<\/font>/gi, (_, attrs, inner) => {
      const sizeM = String(attrs).match(/size\s*=\s*["']?(\d+)/i)
      const faceM = String(attrs).match(/face\s*=\s*["']([^"']+)/i)
      const colorM = String(attrs).match(/color\s*=\s*["']([^"']+)/i)
      const styleM = String(attrs).match(/style\s*=\s*["']([^"']*)["']/i)
      const styles = []
      if (sizeM) styles.push(`font-size:${FONT_SIZE_MAP[sizeM[1]] || '12pt'}`)
      if (faceM) styles.push(`font-family:${faceM[1]}`)
      if (colorM) styles.push(`color:${colorM[1]}`)
      if (styleM) styles.push(styleM[1])
      return `<span${styles.length ? ` style="${styles.join(';')}"` : ''}>${inner}</span>`
    })
    if (next === out) break
    out = next
  }
  return out
}

function pdfBandStyle(attr) {
  const raw = String(attr || '').trim()
  if (!raw) return ''
  const css = raw.replace(/^style\s*=\s*"/i, '').replace(/"$/, '')
  const keep = css.split(';').map((chunk) => chunk.trim()).filter((chunk) => {
    if (!chunk) return false
    const key = chunk.split(':')[0].trim().toLowerCase()
    return key && key !== 'height' && key !== 'min-height' && key !== 'max-height' && key !== 'overflow'
  })
  return keep.length ? ` style="${keep.join('; ').replace(/"/g, '&quot;')}"` : ''
}

function wrapPdfHtml(bodyHtml) {
  const parts = splitRunningHtml(normalizeFontTags(bodyHtml))
  const hasHeader = bandHasContent(parts.header)
  const hasFooter = bandHasContent(parts.footer)
  const inner = parts.body || bodyHtml
  const chunks = String(inner).split(/<div[^>]*class="[^"]*page-break[^"]*"[^>]*>\s*<\/div>/gi)
  const pages = (chunks.length ? chunks : [inner]).map((chunk) => {
    const header = hasHeader
      ? `<div class="doc-header"${pdfBandStyle(parts.headerStyle)}>${sanitizeBandHtml(parts.header)}</div>`
      : ''
    const footer = hasFooter
      ? `<div class="doc-footer"${pdfBandStyle(parts.footerStyle)}>${sanitizeBandHtml(parts.footer)}</div>`
      : ''
    return `<section class="page doc-page${hasHeader ? ' has-header' : ''}${hasFooter ? ' has-footer' : ''}">${header}<div class="doc-body"${pdfBandStyle(parts.bodyStyle)}>${chunk}</div>${footer}</section>`
  }).join('')

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 210mm;
      -webkit-text-size-adjust: 100%;
      text-size-adjust: 100%;
    }
    body {
      font-family: "Times New Roman", Times, serif;
      font-size: 12pt;
      color: #111;
      line-height: 1.45;
    }
    .page {
      page-break-after: always;
      break-after: page;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    ${DOCUMENT_PAGE_CSS}
    .page-break { display: none; }
    .doc-var {
      background: none !important;
      border: none !important;
      padding: 0 !important;
      color: inherit !important;
      font-family: inherit !important;
      font-size: inherit !important;
      font-weight: inherit !important;
    }
    .doc-signature-slot { border: none; background: none; min-height: 0; padding: 0; margin: 0; }
    .doc-header img, .doc-footer img { position: static !important; float: none !important; }
    .page.doc-page {
      display: flex !important;
      flex-direction: column;
      height: 297mm !important;
      min-height: 297mm !important;
      max-height: 297mm !important;
      overflow: hidden !important;
    }
    .page .doc-header,
    .page .doc-footer,
    .page .doc-sign {
      flex: 0 0 auto;
      position: relative;
      overflow: visible !important;
      height: auto !important;
      min-height: 0 !important;
      max-height: none !important;
    }
    .page .doc-body {
      flex: 1 1 auto;
      min-height: 0 !important;
      height: auto !important;
      max-height: none !important;
      overflow: hidden !important;
      position: relative !important;
      top: auto !important;
      right: auto !important;
      bottom: auto !important;
      left: auto !important;
    }
    .page .doc-sign {
      padding: 4mm 18mm 14mm;
    }
    .page.has-footer .doc-sign {
      padding-bottom: 4mm;
    }
    .signature-block {
      margin: 0;
      padding: 0;
      page-break-inside: avoid;
      break-inside: avoid;
    }
  </style>
</head>
<body>${pages}</body>
</html>`
}

function paginatePdfPagesInBrowser(signatureHtml) {
  function isEmptyNode(el) {
    if (!el) return true
    if (el.querySelector('img, table, svg, .doc-textbox, .doc-box, .signature-block')) return false
    return !String(el.innerText || '').replace(/\u00a0/g, ' ').trim()
  }

  function isEmptyBody(body) {
    if (!body) return true
    if (body.querySelector('img, table, svg, .doc-textbox, .doc-box, .signature-block')) return false
    return !String(body.innerText || '').replace(/\u00a0/g, ' ').trim()
  }

  function isAbsolute(el) {
    const pos = String(el?.style?.position || '').toLowerCase()
    if (pos === 'absolute' || pos === 'fixed') return true
    try {
      const computed = getComputedStyle(el).position
      return computed === 'absolute' || computed === 'fixed'
    } catch (err) {
      return false
    }
  }

  function inFlowChildren(body) {
    return [...(body?.children || [])].filter((el) => !isAbsolute(el))
  }

  function normalizeBody(body) {
    if (!body) return
    unwrap(body)
    ;[...body.querySelectorAll('*')].forEach((el) => {
      if (el.closest('.doc-textbox') || el.tagName === 'IMG') return
      el.style.minHeight = ''
      const h = String(el.style.height || '')
      if (h && el.tagName !== 'TD' && el.tagName !== 'TH' && el.tagName !== 'TR') {
        if (/mm/i.test(h) && parseFloat(h) > 40) el.style.height = ''
        if (/px/i.test(h) && parseFloat(h) > 160) el.style.height = ''
      }
      const mb = parseFloat(el.style.marginBottom)
      const mt = parseFloat(el.style.marginTop)
      if (Number.isFinite(mb) && mb > 48) el.style.marginBottom = '8px'
      if (Number.isFinite(mt) && mt > 48) el.style.marginTop = '8px'
    })
  }

  function pageOverflows(pageEl) {
    const body = pageEl?.querySelector('.doc-body')
    if (!body || body.clientHeight < 40) return false
    const box = body.getBoundingClientRect()
    if (box.height < 40) return false
    let bottom = box.top
    inFlowChildren(body).forEach((el) => {
      bottom = Math.max(bottom, el.getBoundingClientRect().bottom)
    })
    return bottom > box.bottom + 2
  }

  function unwrap(body) {
    let guard = 0
    while (body && body.children.length === 1 && guard < 12) {
      guard += 1
      const only = body.children[0]
      const tag = only.tagName
      if (!['DIV', 'SPAN', 'FONT', 'CENTER', 'SECTION', 'ARTICLE'].includes(tag)) break
      if (only.classList.contains('signature-block') || only.classList.contains('doc-textbox') || only.classList.contains('doc-box')) break
      if (only.querySelector('.doc-textbox')) break
      if (!only.children.length) break
      while (only.firstChild) body.appendChild(only.firstChild)
      only.remove()
    }
  }

  function stripTrailingEmpty(body) {
    while (body && body.lastElementChild && isEmptyNode(body.lastElementChild) && body.children.length > 1) {
      body.lastElementChild.remove()
    }
  }

  function splitBlock(pageEl, body) {
    if (!pageOverflows(pageEl) || inFlowChildren(body).length !== 1) return
    unwrap(body)
    if (inFlowChildren(body).length !== 1) return
    const only = inFlowChildren(body)[0]
    if (only.tagName === 'TABLE') {
      const rows = [...only.querySelectorAll(':scope > tbody > tr, :scope > tr')]
      if (rows.length < 2) return
      const lastRow = rows[rows.length - 1]
      const newTable = only.cloneNode(false)
      const srcParent = lastRow.parentNode
      const destParent = srcParent && srcParent.tagName === 'TBODY'
        ? document.createElement('tbody')
        : newTable
      lastRow.remove()
      if (destParent !== newTable) newTable.appendChild(destParent)
      destParent.appendChild(lastRow)
      const thead = only.querySelector(':scope > thead')
      if (thead) newTable.insertBefore(thead.cloneNode(true), newTable.firstChild)
      body.appendChild(newTable)
      return
    }
    const breaks = [...only.querySelectorAll('br')]
    if (!breaks.length) return
    const br = breaks[breaks.length - 1]
    const nextBlock = document.createElement(only.tagName === 'DIV' ? 'div' : 'p')
    let node = br.nextSibling
    br.remove()
    while (node) {
      const after = node.nextSibling
      nextBlock.appendChild(node)
      node = after
    }
    if (!nextBlock.childNodes.length) nextBlock.innerHTML = '<br>'
    body.appendChild(nextBlock)
  }

  function cloneShell(pageEl) {
    const clone = pageEl.cloneNode(true)
    const body = clone.querySelector('.doc-body')
    if (body) body.innerHTML = ''
    clone.querySelectorAll('.doc-sign, .doc-row-sign').forEach((el) => el.remove())
    return clone
  }

  function prependNodes(parent, nodes) {
    if (!parent || !nodes.length) return
    const frag = document.createDocumentFragment()
    nodes.forEach((node) => frag.appendChild(node))
    parent.insertBefore(frag, parent.firstChild)
  }

  function allPages() {
    return [...document.querySelectorAll('section.page')]
  }

  function reflowPage(pageEl) {
    const body = pageEl.querySelector('.doc-body')
    if (!body) return false
    unwrap(body)
    stripTrailingEmpty(body)
    if (!pageOverflows(pageEl)) return false
    const overflow = []
    while (pageOverflows(pageEl)) {
      stripTrailingEmpty(body)
      if (!pageOverflows(pageEl)) break
      splitBlock(pageEl, body)
      const kids = inFlowChildren(body)
      if (kids.length < 2) break
      const last = kids[kids.length - 1]
      if (isEmptyNode(last)) {
        last.remove()
        continue
      }
      overflow.unshift(last)
      last.remove()
    }
    const orphan = body.lastElementChild
    if (orphan && overflow.length) {
      const tag = orphan.tagName
      const text = String(orphan.innerText || '').replace(/\s+/g, ' ').trim()
      const heading = ['H1', 'H2', 'H3', 'H4', 'H5'].includes(tag) || (text.length > 0 && text.length < 90 && /^(0?\d+)/.test(text) && !orphan.querySelector('table, img'))
      if (heading && body.children.length > 1) {
        overflow.unshift(orphan)
        orphan.remove()
      }
    }
    if (!overflow.length) return false
    let next = pageEl.nextElementSibling
    if (!next || !next.classList.contains('page')) {
      next = cloneShell(pageEl)
      pageEl.after(next)
    }
    prependNodes(next.querySelector('.doc-body'), overflow)
    return true
  }

  allPages().forEach((pageEl) => normalizeBody(pageEl.querySelector('.doc-body')))

  let safety = 0
  while (safety < 40) {
    safety += 1
    let moved = false
    for (const pageEl of allPages()) {
      if (reflowPage(pageEl)) {
        moved = true
        break
      }
    }
    if (!moved) break
  }

  safety = 0
  while (safety < 40) {
    safety += 1
    let moved = false
    const pages = allPages()
    for (let i = 0; i < pages.length - 1; i += 1) {
      const body = pages[i].querySelector('.doc-body')
      const nextBody = pages[i + 1].querySelector('.doc-body')
      const first = inFlowChildren(nextBody)[0]
      if (!body || !first) continue
      body.appendChild(first)
      if (pageOverflows(pages[i])) {
        prependNodes(nextBody, [first])
        continue
      }
      moved = true
      break
    }
    if (!moved) break
  }

  allPages().forEach((pageEl) => {
    if (allPages().length <= 1) return
    const body = pageEl.querySelector('.doc-body')
    if (isEmptyBody(body) && !pageEl.querySelector('.doc-sign, .signature-block')) pageEl.remove()
  })

  const html = String(signatureHtml || '').trim()
  if (!html) return
  const wrap = document.createElement('div')
  wrap.innerHTML = html
  const block = wrap.querySelector('.signature-block') || wrap.firstElementChild
  if (!block) return

  function addSignRow(pageEl) {
    if (!pageEl) return
    pageEl.querySelectorAll('.doc-sign, .doc-row-sign').forEach((el) => el.remove())
    const slot = document.createElement('div')
    slot.className = 'doc-sign'
    slot.appendChild(block)
    const footer = pageEl.querySelector('.doc-footer')
    if (footer) pageEl.insertBefore(slot, footer)
    else pageEl.appendChild(slot)
  }

  let last = allPages().pop()
  if (!last) return
  addSignRow(last)
  safety = 0
  while (safety < 8 && pageOverflows(last)) {
    safety += 1
    const body = last.querySelector('.doc-body')
    unwrap(body)
    stripTrailingEmpty(body)
    const overflow = []
    while (pageOverflows(last) && body && body.children.length > 1) {
      const node = body.lastElementChild
      if (isEmptyNode(node)) {
        node.remove()
        continue
      }
      overflow.unshift(node)
      node.remove()
    }
    if (!overflow.length) break
    const next = cloneShell(last)
    last.querySelectorAll('.doc-sign, .doc-row-sign').forEach((el) => el.remove())
    last.after(next)
    overflow.forEach((node) => next.querySelector('.doc-body').appendChild(node))
    addSignRow(next)
    last = next
  }
}

async function generateSignedPdf({ html, user, mode, signedAt, ip, signatureImage, display, serviceSignatureImage, serviceSignatureLabel }) {
  const filled = substituteVariables(html, user)
  const withService = injectServiceSignature(filled, serviceSignatureImage, serviceSignatureLabel)
  const block = buildSignatureBlock({ user, mode, signedAt, ip, signatureImage, display })
  const withSign = stripSignaturePlaceholders(withService)
  const puppeteer = require('puppeteer')
  const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'] })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 1 })
    await page.emulateMediaType('screen')
    await page.setContent(wrapPdfHtml(withSign), { waitUntil: 'load' })
    await page.evaluate(async () => {
      if (document.fonts?.ready) await document.fonts.ready
      await Promise.all(
        [...document.images].map((img) => (
          img.complete
            ? null
            : new Promise((resolve) => {
              img.addEventListener('load', resolve, { once: true })
              img.addEventListener('error', resolve, { once: true })
            })
        ))
      )
    })
    await page.evaluate(paginatePdfPagesInBrowser, block)
    return await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
      scale: 1,
    })
  } finally {
    await browser.close()
  }
}

async function regenerateAssignmentPdf(pool, assignment) {
  const mode = normalizeSignatureMode(assignment.signature_mode)
  const buffer = await generateSignedPdf({
    html: assignment.html_content,
    user: assignment,
    mode,
    signedAt: assignment.signed_at || new Date(),
    ip: assignment.signer_ip,
    signatureImage: mode === 'drawn' ? signatureImageFromRow(assignment.signature_image) : null,
    display: assignment.signature_display,
    serviceSignatureImage: assignment.service_signature_image || null,
    serviceSignatureLabel: assignment.service_signature_label || '',
  })
  try {
    const dir = path.join(getExportsDir(), 'signed-docs')
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, `doc_signe_${assignment.user_id}_${assignment.id}.pdf`), buffer)
  } catch (err) {
    console.warn('[documentTemplates] disk write skipped', err.message)
  }
  await pool.query(
    `UPDATE document_assignments SET signed_pdf = $1 WHERE id = $2`,
    [buffer, assignment.id]
  )
  return buffer
}

function isValidSignatureDataUrl(value) {
  if (!value || typeof value !== 'string') return false
  if (!value.startsWith('data:image/png;base64,')) return false
  if (value.length > 400000) return false
  return true
}

async function signAssignment(pool, assignment, { ip, signatureImage }) {
  if (assignment.status === 'signed') {
    return { error: 'already_signed', status: 409, message: 'Ce document est déjà signé.' }
  }
  const mode = normalizeSignatureMode(assignment.signature_mode)
  if (mode === 'drawn' && !isValidSignatureDataUrl(signatureImage)) {
    return { error: 'signature_required', status: 400, message: 'La signature manuscrite est requise.' }
  }

  const signedAt = new Date()
  const buffer = await generateSignedPdf({
    html: assignment.html_content,
    user: assignment,
    mode,
    signedAt,
    ip,
    signatureImage: mode === 'drawn' ? signatureImage : null,
    display: assignment.signature_display,
    serviceSignatureImage: assignment.service_signature_image || null,
    serviceSignatureLabel: assignment.service_signature_label || '',
  })

  try {
    const dir = path.join(getExportsDir(), 'signed-docs')
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, `doc_signe_${assignment.user_id}_${assignment.id}.pdf`), buffer)
  } catch (err) {
    console.warn('[documentTemplates] disk write skipped', err.message)
  }

  const updated = await pool.query(
    `UPDATE document_assignments
     SET status = 'signed',
         signed_at = $1,
         signer_ip = $2,
         signature_image = $3,
         signed_pdf = $4
     WHERE id = $5
     RETURNING id, status, signed_at, signer_ip`,
    [signedAt, ip || null, mode === 'drawn' ? signatureImage : null, buffer, assignment.id]
  )

  return { item: rowsOf(updated)[0] }
}

module.exports = {
  DOCUMENT_VARIABLES,
  ensureTables,
  rowsOf,
  listTemplates,
  getTemplate,
  getTemplateAssignments,
  listAllAssignments,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  sendTemplate,
  setAssignmentBlocking,
  listCatalogForUser,
  requestCatalogDocument,
  listUserPendingRequests,
  listAdminDocumentRequests,
  countPendingDocumentRequests,
  reviewDocumentRequest,
  listAssignmentsForUser,
  getAssignmentForUser,
  getAssignmentById,
  generateSignedPdf,
  regenerateAssignmentPdf,
  signatureImageFromRow,
  substituteVariables,
  signAssignment,
  normalizeSignatureWhen,
  normalizeSignatureDisplay,
  DEFAULT_SIGNATURE_DISPLAY,
  SIGNATURE_WHEN,
}
