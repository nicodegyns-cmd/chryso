const {
  ensureTables,
  getUserByEmail,
  isAdminRole,
  SUPPORT_CATEGORIES,
  categoryLabel,
} = require('./support')

function parseHourValue(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(String(v).trim().replace(',', '.'))
  if (!Number.isFinite(n) || n < 0) return null
  return n
}

function formatHoursLabel(n) {
  if (n == null) return '—'
  const s = Number.isInteger(n) ? String(n) : String(n).replace('.', ',')
  return `${s} h`
}

function hasRequiredManualHours(prestationHours, sortieHours) {
  const p = parseHourValue(prestationHours)
  const s = parseHourValue(sortieHours)
  return (p != null && p > 0) || (s != null && s > 0)
}

async function resolveBackend(pool) {
  await ensureTables(pool)
  return { pool }
}

function formatUserName(user) {
  if (!user) return 'Utilisateur'
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ').trim()
  return name || user.email || 'Utilisateur'
}

function threadSelectFields() {
  return `
    t.id, t.user_id, t.subject, t.category, t.status,
    t.created_at, t.updated_at, t.last_message_at, t.closed_at,
    u.email AS user_email,
    u.first_name AS user_first_name,
    u.last_name AS user_last_name,
    u.role AS user_role
  `
}

async function listThreadsForUser(pool, email) {
  const user = await getUserByEmail(pool, email)
  if (!user) return null

  const q = await pool.query(`
    SELECT
      ${threadSelectFields()},
      (
        SELECT COUNT(*)::int FROM support_messages m
        WHERE m.thread_id = t.id
          AND m.sender_role = 'admin'
          AND m.read_at IS NULL
      ) AS unread_count,
      (
        SELECT m.body FROM support_messages m
        WHERE m.thread_id = t.id
        ORDER BY m.created_at DESC LIMIT 1
      ) AS last_message_preview
    FROM support_threads t
    JOIN users u ON u.id = t.user_id
    WHERE t.user_id = $1
    ORDER BY t.last_message_at DESC
  `, [user.id])

  return (q.rows || []).map(row => ({
    ...row,
    user_name: formatUserName(row),
    category_label: categoryLabel(row.category),
  }))
}

async function listThreadsForAdmin(pool, { status, category } = {}) {
  const conditions = []
  const params = []

  if (status && status !== 'all') {
    params.push(status)
    conditions.push(`t.status = $${params.length}`)
  }
  if (category && category !== 'all') {
    params.push(category)
    conditions.push(`t.category = $${params.length}`)
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

  const q = await pool.query(`
    SELECT
      ${threadSelectFields()},
      (
        SELECT COUNT(*)::int FROM support_messages m
        WHERE m.thread_id = t.id
          AND m.sender_role = 'user'
          AND m.read_at IS NULL
      ) AS unread_count,
      (
        SELECT m.body FROM support_messages m
        WHERE m.thread_id = t.id
        ORDER BY m.created_at DESC LIMIT 1
      ) AS last_message_preview,
      (
        SELECT COUNT(*)::int FROM support_messages m
        WHERE m.thread_id = t.id
      ) AS message_count
    FROM support_threads t
    JOIN users u ON u.id = t.user_id
    ${where}
    ORDER BY
      CASE WHEN t.status = 'awaiting_admin' THEN 0
           WHEN t.status = 'open' THEN 1
           WHEN t.status = 'awaiting_user' THEN 2
           ELSE 3 END,
      t.last_message_at DESC
  `, params)

  return (q.rows || []).map(row => ({
    ...row,
    user_name: formatUserName(row),
    category_label: categoryLabel(row.category),
  }))
}

async function getThreadMessages(pool, threadId, { email, isAdmin = false } = {}) {
  const threadQ = await pool.query(`
    SELECT ${threadSelectFields()}
    FROM support_threads t
    JOIN users u ON u.id = t.user_id
    WHERE t.id = $1
    LIMIT 1
  `, [threadId])

  const thread = threadQ.rows?.[0]
  if (!thread) return { error: 'thread_not_found', status: 404 }

  if (!isAdmin) {
    const user = await getUserByEmail(pool, email)
    if (!user || user.id !== thread.user_id) {
      return { error: 'forbidden', status: 403 }
    }
  } else {
    const admin = await getUserByEmail(pool, email)
    if (!admin || !isAdminRole(admin.role)) {
      return { error: 'admin_required', status: 403 }
    }
  }

  const messagesQ = await pool.query(`
    SELECT
      m.id, m.thread_id, m.sender_id, m.sender_role, m.body, m.read_at, m.created_at,
      u.email AS sender_email,
      u.first_name AS sender_first_name,
      u.last_name AS sender_last_name
    FROM support_messages m
    JOIN users u ON u.id = m.sender_id
    WHERE m.thread_id = $1
    ORDER BY m.created_at ASC
  `, [threadId])

  const messageIds = (messagesQ.rows || []).map(m => m.id)
  let attachmentsByMessage = {}
  if (messageIds.length) {
    const attQ = await pool.query(`
      SELECT id, message_id, file_name, mime_type, file_size
      FROM support_attachments
      WHERE message_id = ANY($1::bigint[])
      ORDER BY id ASC
    `, [messageIds])
    for (const att of attQ.rows || []) {
      if (!attachmentsByMessage[att.message_id]) attachmentsByMessage[att.message_id] = []
      attachmentsByMessage[att.message_id].push({
        id: att.id,
        file_name: att.file_name,
        mime_type: att.mime_type,
        file_size: att.file_size,
        url: `/api/support/serve?id=${att.id}`,
      })
    }
  }

  const readerRole = isAdmin ? 'user' : 'admin'
  await pool.query(`
    UPDATE support_messages
    SET read_at = CURRENT_TIMESTAMP
    WHERE thread_id = $1
      AND sender_role = $2
      AND read_at IS NULL
  `, [threadId, readerRole])

  const messages = (messagesQ.rows || []).map(m => ({
    ...m,
    sender_name: formatUserName(m),
    attachments: attachmentsByMessage[m.id] || [],
  }))

  return {
    thread: {
      ...thread,
      user_name: formatUserName(thread),
      category_label: categoryLabel(thread.category),
    },
    messages,
  }
}

async function linkAttachments(pool, messageId, uploaderId, attachmentIds) {
  const ids = (attachmentIds || []).map(Number).filter(Number.isFinite)
  if (!ids.length) return
  await pool.query(`
    UPDATE support_attachments
    SET message_id = $1
    WHERE id = ANY($2::bigint[])
      AND uploader_id = $3
      AND message_id IS NULL
  `, [messageId, ids, uploaderId])
}

async function createThread(pool, email, { subject, category, body, attachment_ids, prestation_hours, sortie_hours }) {
  const user = await getUserByEmail(pool, email)
  if (!user) return { error: 'user_not_found', status: 404 }

  const subj = String(subject || '').trim()
  let msgBody = String(body || '').trim()
  const attIds = (attachment_ids || []).map(Number).filter(Number.isFinite)
  if (!subj) return { error: 'subject_required', status: 400 }

  const cat = SUPPORT_CATEGORIES.some(c => c.id === category) ? category : 'general'
  if (cat === 'saisie_heures') {
    const pH = parseHourValue(prestation_hours)
    const sH = parseHourValue(sortie_hours)
    if (!hasRequiredManualHours(pH, sH)) {
      return {
        error: 'hours_required',
        message: 'Indiquez vos heures réelles de prestation ou de sortie avant d’envoyer.',
        status: 400,
      }
    }
    if (!/Heures réellement prestées/i.test(msgBody)) {
      msgBody = [
        msgBody,
        '',
        'Heures réellement prestées :',
        `- Heures de prestation : ${formatHoursLabel(pH)}`,
        `- Heures de sortie : ${formatHoursLabel(sH)}`,
      ].filter((line, i, arr) => !(line === '' && arr[i - 1] === '')).join('\n').trim()
    }
  }

  if (!msgBody && !attIds.length) return { error: 'body_required', status: 400 }

  const threadQ = await pool.query(`
    INSERT INTO support_threads (user_id, subject, category, status)
    VALUES ($1, $2, $3, 'awaiting_admin')
    RETURNING id
  `, [user.id, subj, cat])

  const threadId = threadQ.rows[0].id

  const msgQ = await pool.query(`
    INSERT INTO support_messages (thread_id, sender_id, sender_role, body)
    VALUES ($1, $2, 'user', $3)
    RETURNING id
  `, [threadId, user.id, msgBody || ''])

  await linkAttachments(pool, msgQ.rows[0].id, user.id, attIds)

  await pool.query(`
    UPDATE support_threads
    SET last_message_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
    WHERE id = $1
  `, [threadId])

  return { threadId, status: 201 }
}

async function replyToThread(pool, threadId, email, body, { isAdmin = false, attachment_ids } = {}) {
  const msgBody = String(body || '').trim()
  const attIds = (attachment_ids || []).map(Number).filter(Number.isFinite)
  if (!msgBody && !attIds.length) return { error: 'body_required', status: 400 }

  const threadQ = await pool.query(`
    SELECT t.id, t.user_id, t.status, t.subject, t.category,
           u.email AS user_email, u.first_name AS user_first_name, u.last_name AS user_last_name
    FROM support_threads t
    JOIN users u ON u.id = t.user_id
    WHERE t.id = $1
  `, [threadId])
  const thread = threadQ.rows?.[0]
  if (!thread) return { error: 'thread_not_found', status: 404 }
  if (thread.status === 'closed') return { error: 'thread_closed', status: 400 }

  const user = await getUserByEmail(pool, email)
  if (!user) return { error: 'user_not_found', status: 404 }

  if (isAdmin) {
    if (!isAdminRole(user.role)) return { error: 'admin_required', status: 403 }
  } else if (user.id !== thread.user_id) {
    return { error: 'forbidden', status: 403 }
  }

  const senderRole = isAdmin ? 'admin' : 'user'
  const newStatus = isAdmin ? 'awaiting_user' : 'awaiting_admin'

  const msgQ = await pool.query(`
    INSERT INTO support_messages (thread_id, sender_id, sender_role, body)
    VALUES ($1, $2, $3, $4)
    RETURNING id
  `, [threadId, user.id, senderRole, msgBody || ''])

  await linkAttachments(pool, msgQ.rows[0].id, user.id, attIds)

  await pool.query(`
    UPDATE support_threads
    SET status = $2, last_message_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
    WHERE id = $1
  `, [threadId, newStatus])

  if (isAdmin) {
    notifyUserOfAdminReply({
      userEmail: thread.user_email,
      firstName: thread.user_first_name,
      threadId,
      subject: thread.subject,
      categoryLabel: categoryLabel(thread.category),
      replyBody: msgBody,
      adminName: formatUserName(user),
      hasAttachments: attIds.length > 0,
    }).catch(err => console.error('[supportBackend] notify user failed', err.message))
  }

  return { ok: true, status: 200 }
}

function notifyUserOfAdminReply(payload) {
  const { sendSupportReplyEmail } = require('./emailService')
  return sendSupportReplyEmail(payload)
}

async function updateThreadStatus(pool, threadId, adminEmail, status) {
  const admin = await getUserByEmail(pool, adminEmail)
  if (!admin || !isAdminRole(admin.role)) {
    return { error: 'admin_required', status: 403 }
  }

  const validStatuses = ['open', 'awaiting_admin', 'awaiting_user', 'closed']
  if (!validStatuses.includes(status)) {
    return { error: 'invalid_status', status: 400 }
  }

  const threadQ = await pool.query('SELECT id FROM support_threads WHERE id = $1', [threadId])
  if (!threadQ.rows?.[0]) return { error: 'thread_not_found', status: 404 }

  if (status === 'closed') {
    await pool.query(`
      UPDATE support_threads
      SET status = 'closed', closed_at = CURRENT_TIMESTAMP, closed_by = $2, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
    `, [threadId, admin.id])
  } else {
    await pool.query(`
      UPDATE support_threads
      SET status = $2, closed_at = NULL, closed_by = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
    `, [threadId, status])
  }

  return { ok: true, status: 200 }
}

async function closeThreadByUser(pool, threadId, email) {
  const user = await getUserByEmail(pool, email)
  if (!user) return { error: 'user_not_found', status: 404 }

  const threadQ = await pool.query(
    'SELECT id, user_id, status FROM support_threads WHERE id = $1',
    [threadId]
  )
  const thread = threadQ.rows?.[0]
  if (!thread) return { error: 'thread_not_found', status: 404 }
  if (thread.user_id !== user.id) return { error: 'forbidden', status: 403 }
  if (thread.status === 'closed') return { error: 'thread_closed', status: 400 }

  await pool.query(`
    UPDATE support_threads
    SET status = 'closed', closed_at = CURRENT_TIMESTAMP, closed_by = $2, updated_at = CURRENT_TIMESTAMP
    WHERE id = $1
  `, [threadId, user.id])

  return { ok: true, status: 200 }
}

async function getAdminStats(pool, { userId } = {}) {
  const params = []
  let userFilter = ''
  if (userId && userId !== 'all') {
    params.push(Number(userId))
    userFilter = `WHERE t.user_id = $${params.length}`
  }

  const byStatusQ = await pool.query(`
    SELECT t.status, COUNT(*)::int AS count
    FROM support_threads t
    ${userFilter}
    GROUP BY t.status
    ORDER BY count DESC
  `, params)

  const byCategoryQ = await pool.query(`
    SELECT t.category, COUNT(*)::int AS count
    FROM support_threads t
    ${userFilter}
    GROUP BY t.category
    ORDER BY count DESC
  `, params)

  const byMonthQ = await pool.query(`
    SELECT
      TO_CHAR(t.created_at, 'YYYY-MM') AS month,
      COUNT(*)::int AS count
    FROM support_threads t
    ${userFilter ? userFilter + ' AND' : 'WHERE'} t.created_at >= CURRENT_DATE - INTERVAL '12 months'
    GROUP BY TO_CHAR(t.created_at, 'YYYY-MM')
    ORDER BY month ASC
  `, params)

  const totalsQ = await pool.query(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE t.status = 'awaiting_admin')::int AS awaiting_admin,
      COUNT(*) FILTER (WHERE t.status = 'open')::int AS open_count,
      COUNT(*) FILTER (WHERE t.status = 'awaiting_user')::int AS awaiting_user,
      COUNT(*) FILTER (WHERE t.status = 'closed')::int AS closed,
      COUNT(*) FILTER (WHERE t.status != 'closed')::int AS active
    FROM support_threads t
    ${userFilter}
  `, params)

  const avgParams = [...params]
  let avgUserFilter = ''
  if (userId && userId !== 'all') {
    avgUserFilter = `AND t.user_id = $${avgParams.length}`
  }

  const avgResponseQ = await pool.query(`
    SELECT AVG(EXTRACT(EPOCH FROM (admin_reply.created_at - user_msg.created_at)) / 3600) AS avg_hours
    FROM support_messages user_msg
    JOIN support_threads t ON t.id = user_msg.thread_id
    JOIN support_messages admin_reply ON admin_reply.thread_id = user_msg.thread_id
      AND admin_reply.sender_role = 'admin'
      AND admin_reply.created_at > user_msg.created_at
      AND admin_reply.id = (
        SELECT MIN(m2.id) FROM support_messages m2
        WHERE m2.thread_id = user_msg.thread_id
          AND m2.sender_role = 'admin'
          AND m2.created_at > user_msg.created_at
      )
    WHERE user_msg.sender_role = 'user'
    ${avgUserFilter}
  `, avgParams)

  const byUserQ = await pool.query(`
    SELECT
      u.id AS user_id,
      u.email AS user_email,
      u.first_name,
      u.last_name,
      COUNT(t.id)::int AS count,
      COUNT(t.id) FILTER (WHERE t.status != 'closed')::int AS active_count
    FROM support_threads t
    JOIN users u ON u.id = t.user_id
    GROUP BY u.id, u.email, u.first_name, u.last_name
    ORDER BY count DESC, u.last_name ASC, u.first_name ASC
  `)

  const usersQ = await pool.query(`
    SELECT DISTINCT
      u.id AS user_id,
      u.email AS user_email,
      u.first_name,
      u.last_name
    FROM support_threads t
    JOIN users u ON u.id = t.user_id
    ORDER BY u.last_name ASC NULLS LAST, u.first_name ASC NULLS LAST, u.email ASC
  `)

  let filteredUser = null
  if (userId && userId !== 'all') {
    const uq = await pool.query(
      'SELECT id, email, first_name, last_name FROM users WHERE id = $1',
      [Number(userId)]
    )
    const u = uq.rows?.[0]
    if (u) {
      filteredUser = {
        user_id: u.id,
        user_email: u.email,
        user_name: formatUserName(u),
      }
    }
  }

  const totals = totalsQ.rows?.[0] || {}

  return {
    filter_user_id: userId && userId !== 'all' ? Number(userId) : null,
    filtered_user: filteredUser,
    totals,
    by_status: (byStatusQ.rows || []).map(r => ({
      ...r,
      label: statusLabel(r.status),
    })),
    by_category: (byCategoryQ.rows || []).map(r => ({
      ...r,
      label: categoryLabel(r.category),
    })),
    by_month: byMonthQ.rows || [],
    by_user: (byUserQ.rows || []).map(r => ({
      user_id: r.user_id,
      user_email: r.user_email,
      user_name: formatUserName(r),
      count: r.count,
      active_count: r.active_count,
    })),
    users: (usersQ.rows || []).map(r => ({
      user_id: r.user_id,
      user_email: r.user_email,
      user_name: formatUserName(r),
    })),
    avg_response_hours: avgResponseQ.rows?.[0]?.avg_hours
      ? Math.round(Number(avgResponseQ.rows[0].avg_hours) * 10) / 10
      : null,
  }
}

async function countUnreadForUser(pool, email) {
  const user = await getUserByEmail(pool, email)
  if (!user) return 0

  const q = await pool.query(`
    SELECT COUNT(*)::int AS count
    FROM support_messages m
    JOIN support_threads t ON t.id = m.thread_id
    WHERE t.user_id = $1
      AND m.sender_role = 'admin'
      AND m.read_at IS NULL
      AND t.status != 'closed'
  `, [user.id])

  return q.rows?.[0]?.count || 0
}

async function countUnreadForAdmin(pool) {
  const q = await pool.query(`
    SELECT COUNT(DISTINCT t.id)::int AS count
    FROM support_threads t
    JOIN support_messages m ON m.thread_id = t.id
    WHERE m.sender_role = 'user'
      AND m.read_at IS NULL
      AND t.status != 'closed'
  `)
  return q.rows?.[0]?.count || 0
}

function statusLabel(status) {
  const labels = {
    open: 'Ouvert',
    awaiting_admin: 'En attente admin',
    awaiting_user: 'En attente utilisateur',
    closed: 'Fermé',
  }
  return labels[status] || status
}

async function uploadAttachment(pool, email, { fileName, mimeType, fileData }) {
  const user = await getUserByEmail(pool, email)
  if (!user) return { error: 'user_not_found', status: 404 }

  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  if (!allowed.includes(mimeType)) return { error: 'invalid_file_type', status: 400 }
  if (!fileData || fileData.length > 5 * 1024 * 1024) return { error: 'file_too_large', status: 400 }

  const q = await pool.query(`
    INSERT INTO support_attachments (uploader_id, file_name, mime_type, file_data, file_size)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING id
  `, [user.id, fileName, mimeType, fileData, fileData.length])

  const id = q.rows[0].id
  return {
    attachment: {
      id,
      file_name: fileName,
      mime_type: mimeType,
      file_size: fileData.length,
      url: `/api/support/serve?id=${id}`,
    },
    status: 201,
  }
}

async function serveAttachment(pool, attachmentId) {
  const q = await pool.query(
    'SELECT id, file_name, mime_type, file_data, file_size FROM support_attachments WHERE id = $1',
    [attachmentId]
  )
  const row = q.rows?.[0]
  if (!row) return null
  return row
}

module.exports = {
  resolveBackend,
  listThreadsForUser,
  listThreadsForAdmin,
  getThreadMessages,
  createThread,
  replyToThread,
  updateThreadStatus,
  closeThreadByUser,
  getAdminStats,
  countUnreadForAdmin,
  countUnreadForUser,
  statusLabel,
  uploadAttachment,
  serveAttachment,
}
