const { getPool } = require('../../../services/db')
const { requireAuth } = require('../../../services/apiAuth')
const { logDispatcherActivity, isDispatcherRole, hasAcceptedDispatcherTerms } = require('../../../services/dispatcherActivity')

function isAllowed(roles) {
  return (roles || []).some((r) => {
    const l = String(r || '').toLowerCase()
    return l.includes('dispatch') || l === 'admin' || l.includes('moder')
  })
}

function toIsoDate(value) {
  if (!value) return ''
  if (value instanceof Date) {
    const y = value.getFullYear()
    const m = String(value.getMonth() + 1).padStart(2, '0')
    const d = String(value.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  const s = String(value).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const fr = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (fr) return `${fr[3]}-${fr[2]}-${fr[1]}`
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return ''
  return toIsoDate(d)
}

function todayIso() {
  return toIsoDate(new Date())
}

function parseTimeToMinutes(value) {
  if (!value) return null
  const s = String(value).trim().toLowerCase()
  const m = s.match(/(\d{1,2})(?:[:h](\d{2}))?/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2] || 0)
  if (Number.isNaN(h) || Number.isNaN(min)) return null
  return (h * 60) + min
}

function formatClock(value) {
  const mins = parseTimeToMinutes(value)
  if (mins == null) return String(value || '').slice(0, 5)
  const h = Math.floor(mins / 60) % 24
  const m = mins % 60
  return `${h}:${String(m).padStart(2, '0')}`
}

function shiftIsoDate(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number)
  const date = new Date(y, m - 1, d + days)
  const yy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

function isOvernightActivity(title, startTime, endTime) {
  const t = String(title || '').toUpperCase()
  if (t.includes('NUIT')) return true
  const start = parseTimeToMinutes(startTime)
  const end = parseTimeToMinutes(endTime)
  if (start == null) return false
  if (end != null && end < start) return true
  return start >= 20 * 60
}

function serviceDateOf(p, fallbackDate) {
  const startDate = toIsoDate(p.EH_DATE_DEBUT) || fallbackDate
  const start = parseTimeToMinutes(p.EH_DEBUT)
  const title = `${p.E_LIBELLE || ''} ${p.TE_LIBELLE || ''}`
  if (isOvernightActivity(title, p.EH_DEBUT, p.EH_FIN) && start != null && start < 12 * 60) {
    return shiftIsoDate(startDate, -1)
  }
  return startDate
}

function toAbsMinutes(startTime, endTime) {
  let start = parseTimeToMinutes(startTime)
  let end = parseTimeToMinutes(endTime)
  if (start == null) return null
  if (end == null) end = start
  if (start < 12 * 60) {
    start += 24 * 60
    end += 24 * 60
  }
  if (end <= start) end += 24 * 60
  return { start, end }
}

function fromAbsMinutes(abs) {
  if (abs == null) return { start: '', end: '' }
  const fmt = (mins) => {
    const n = ((mins % (24 * 60)) + (24 * 60)) % (24 * 60)
    const h = Math.floor(n / 60)
    const m = n % 60
    return `${h}:${String(m).padStart(2, '0')}`
  }
  return { start: fmt(abs.start), end: fmt(abs.end) }
}

function mergeAbs(a, b) {
  if (!a) return b
  if (!b) return a
  return { start: Math.min(a.start, b.start), end: Math.max(a.end, b.end) }
}

function personDedupeKey(p) {
  if (p.P_ID) return `id:${p.P_ID}`
  const name = `${p.P_NOM || ''}|${p.P_PRENOM || ''}`.trim().toLowerCase()
  return name ? `name:${name}` : `row:${p.E_CODE || ''}:${p.EH_DEBUT || ''}:${p.EH_FIN || ''}`
}

function resolveDurationHours(rawDuration, startTime, endTime) {
  const start = parseTimeToMinutes(startTime)
  const end = parseTimeToMinutes(endTime)
  if (start != null && end != null) {
    const delta = end >= start ? (end - start) : ((end + 24 * 60) - start)
    if (delta > 0) return Math.round(((delta / 60) + Number.EPSILON) * 10) / 10
  }
  const parsed = Number(String(rawDuration ?? '').replace(',', '.'))
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function periodOfDay(startTime, endTime) {
  const start = parseTimeToMinutes(startTime)
  const end = parseTimeToMinutes(endTime)
  if (start == null) return 'Jour'
  if (end != null && end < start) return 'Nuit'
  const h = Math.floor(start / 60)
  if (h >= 20 || h < 7) return 'Nuit'
  if (h >= 14) return 'Après-midi'
  if (h >= 11) return 'Jour'
  return 'Matin'
}

function detectKind(title, typeLabel) {
  const t = `${title || ''} ${typeLabel || ''}`.toUpperCase()
  if (t.includes('INFI') || t.includes('INFIRM')) return 'INFI'
  if (t.includes('MEDEC') || t.includes('MÉDEC') || /\bMED\b/.test(t) || t.includes('MEDECIN')) return 'MED'
  if (t.includes('NUIT')) return 'NUIT'
  return 'OTHER'
}

function detectPersonKind({ title, typeLabel, userRole, grade }) {
  const person = `${userRole || ''} ${grade || ''}`.toUpperCase()
  if (person.includes('INFI') || person.includes('INFIRM')) return 'INFI'
  if (
    person.includes('MEDEC')
    || person.includes('MÉDEC')
    || person.includes('MEDECIN')
    || /(^|[^A-Z])MED([^A-Z]|$)/.test(person)
  ) {
    if (!person.includes('MODER') && !person.includes('DISPATCH')) return 'MED'
  }
  const activity = detectKind(title, typeLabel)
  if (activity === 'INFI' || activity === 'MED') return activity
  return 'OTHER'
}

function detectCategory(title, typeLabel) {
  const t = `${title || ''} ${typeLabel || ''}`.toUpperCase()
  if (t.includes('RMP')) return 'RMP'
  if (t.includes('APS')) return 'APS'
  if (t.includes('IMA')) return 'IMA'
  if (t.includes('RENFORT')) return 'Renfort hôpitaux'
  if (
    t.includes('AMBULANCE')
    || t.includes('PERMANENCE')
    || t.includes('NUIT')
    || t.includes('WEEK')
    || t.includes('GARDE')
  ) return 'Ambulance'
  return 'Autre'
}

function roleLabelFromKind(kind, userRole, grade) {
  const r = String(userRole || '').toUpperCase()
  if (r.includes('INFI')) return 'Infirmier(e)'
  if (r.includes('MED')) return 'Médecin'
  if (kind === 'INFI') return 'Infirmier(e)'
  if (kind === 'MED') return 'Médecin'
  if (grade) return String(grade)
  return 'Personnel'
}

function displayName(nom, prenom, fallback) {
  const last = String(nom || '').trim()
  const first = String(prenom || '').trim()
  if (last || first) return [last.toUpperCase(), first].filter(Boolean).join(' ')
  return fallback || '—'
}

function collectAddress(_p, user) {
  const pickup = String(user?.pickup_address || '').trim()
  if (pickup) return { address: pickup, address_kind: 'prise_en_charge' }
  const billing = String(user?.address || '').trim()
  return { address: billing || null, address_kind: billing ? 'facturation' : null }
}

function cardSubtitle(libelle, code) {
  const name = String(libelle || '')
  const afterDash = name.split(/\s[-–]\s/)[1]
  if (afterDash && afterDash.length <= 8) return afterDash.trim()
  return String(code || '').slice(0, 8)
}

function dispatcherAllowedDates() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Brussels' })
  const dates = []
  for (let offset = -7; offset <= 7; offset += 1) dates.push(shiftIsoDate(today, offset))
  return dates
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end('Method Not Allowed')
  }

  const authUser = requireAuth(req, res)
  if (!authUser) return
  if (!isAllowed(authUser.roles)) {
    return res.status(403).json({ error: 'forbidden', message: 'Accès dispatcheur requis.' })
  }
  if (isDispatcherRole(authUser.roles)) {
    const allowedTerms = await hasAcceptedDispatcherTerms(getPool(), authUser.id)
    if (!allowedTerms) {
      return res.status(403).json({
        error: 'dispatcher_terms_required',
        message: 'Vous devez accepter les conditions dispatcheur avant d’accéder à ces données.',
      })
    }
  }

  let date = toIsoDate(req.query.date) || todayIso()
  if (isDispatcherRole(authUser.roles)) {
    const allowed = dispatcherAllowedDates()
    if (!allowed.includes(date)) date = allowed[7]
  }
  const dateNext = shiftIsoDate(date, 1)

  if (!process.env.EBRIGADE_TOKEN || !process.env.EBRIGADE_URL) {
    return res.status(200).json({ date, cards: [], error: 'eBrigade non configuré' })
  }

  const baseUrl = process.env.EBRIGADE_URL.replace(/\/$/, '')
  let allParticipations = []
  try {
    const response = await fetch(`${baseUrl}/api/export/participation.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: process.env.EBRIGADE_TOKEN,
        dDebut: date,
        dFin: dateNext,
      }),
    })
    if (!response.ok) {
      return res.status(200).json({ date, cards: [], error: `eBrigade HTTP ${response.status}` })
    }
    const parsed = JSON.parse(await response.text())
    allParticipations = Array.isArray(parsed) ? parsed : parsed.data || parsed.participations || []
  } catch (err) {
    console.error('[api/user/garde-du-jour] eBrigade', err)
    return res.status(200).json({ date, cards: [], error: err.message || 'eBrigade indisponible' })
  }

  const dayRows = allParticipations.filter((p) => serviceDateOf(p, date) === date)

  const pool = getPool()
  try {
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS pickup_address TEXT DEFAULT NULL')
  } catch (_) { /* already exists */ }
  const usersByPid = {}
  try {
    const uq = await pool.query(
      `SELECT id, email, first_name, last_name, telephone, address, pickup_address, role, liaison_ebrigade_id
       FROM users
       WHERE liaison_ebrigade_id IS NOT NULL`
    )
    for (const u of uq.rows || []) {
      usersByPid[String(u.liaison_ebrigade_id)] = u
    }
  } catch (err) {
    console.warn('[api/user/garde-du-jour] users lookup', err.message)
  }

  const groups = new Map()
  for (const p of dayRows) {
    const title = p.E_LIBELLE || p.TE_LIBELLE || 'Garde'
    const startTime = p.EH_DEBUT || ''
    const endTime = p.EH_FIN || ''
    const serviceDate = serviceDateOf(p, date)
    const overnight = isOvernightActivity(title, startTime, endTime)
    const key = overnight
      ? `${serviceDate}|${p.E_CODE || title}`
      : `${serviceDate}|${p.E_CODE || title}|${startTime}|${endTime}|${title}`
    if (!groups.has(key)) {
      const kind = detectKind(title, p.TE_LIBELLE)
      groups.set(key, {
        id: key,
        title,
        subtitle: cardSubtitle(title, p.E_CODE),
        code: p.E_CODE || '',
        category: detectCategory(title, p.TE_LIBELLE),
        start_time: formatClock(startTime),
        end_time: formatClock(endTime),
        start_raw: startTime,
        end_raw: endTime,
        duration_hours: resolveDurationHours(p.EP_DUREE, startTime, endTime),
        period: periodOfDay(startTime, endTime),
        kind,
        people: [],
        peopleIndex: new Map(),
        span: toAbsMinutes(startTime, endTime),
      })
    }

    const group = groups.get(key)
    group.span = mergeAbs(group.span, toAbsMinutes(startTime, endTime))

    const user = usersByPid[String(p.P_ID || '')] || null
    const personKind = detectPersonKind({
      title,
      typeLabel: p.TE_LIBELLE,
      userRole: user?.role,
      grade: p.P_GRADE,
    })
    const loc = collectAddress(p, user)
    const dedupeKey = personDedupeKey(p)
    const existing = group.peopleIndex.get(dedupeKey)
    const abs = toAbsMinutes(startTime, endTime)
    if (existing) {
      existing.span = mergeAbs(existing.span, abs)
      if (!existing.telephone && (p.P_PHONE || user?.telephone)) {
        existing.telephone = p.P_PHONE || user?.telephone
      }
      if (!existing.address && loc.address) {
        existing.address = loc.address
        existing.address_kind = loc.address_kind
      }
      continue
    }

    const person = {
      id: `${p.P_ID || dedupeKey}-${p.E_CODE || title}-${serviceDate}`,
      p_id: p.P_ID || null,
      name: displayName(
        p.P_NOM || user?.last_name,
        p.P_PRENOM || user?.first_name,
        user ? [user.last_name, user.first_name].filter(Boolean).join(' ') : ''
      ),
      role_label: roleLabelFromKind(personKind, user?.role, p.P_GRADE),
      kind: personKind,
      telephone: p.P_PHONE || user?.telephone || null,
      address: loc.address,
      address_kind: loc.address_kind,
      span: abs,
    }
    group.peopleIndex.set(dedupeKey, person)
    group.people.push(person)
  }

  const cards = Array.from(groups.values())
    .map((card) => {
      const span = fromAbsMinutes(card.span)
      card.people.sort((a, b) => {
        const as = a.span?.start ?? 0
        const bs = b.span?.start ?? 0
        if (as !== bs) return as - bs
        const ae = a.span?.end ?? 0
        const be = b.span?.end ?? 0
        if (ae !== be) return ae - be
        return String(a.name || '').localeCompare(String(b.name || ''), 'fr')
      })
      for (const person of card.people) {
        const pSpan = fromAbsMinutes(person.span)
        person.start_time = pSpan.start || span.start
        person.end_time = pSpan.end || span.end
        delete person.span
      }
      const filled = card.people.length
      delete card.peopleIndex
      delete card.span
      return {
        ...card,
        start_time: span.start || card.start_time,
        end_time: span.end || card.end_time,
        start_raw: span.start || card.start_raw,
        end_raw: span.end || card.end_raw,
        duration_hours: resolveDurationHours(null, span.start, span.end) || card.duration_hours,
        period: periodOfDay(span.start || card.start_raw, span.end || card.end_raw),
        filled,
        needed: Math.max(filled, 1),
      }
    })
    .sort((a, b) => {
      const as = parseTimeToMinutes(a.start_raw) ?? 0
      const bs = parseTimeToMinutes(b.start_raw) ?? 0
      if (as !== bs) return as - bs
      return String(a.title).localeCompare(String(b.title), 'fr')
    })

  const peopleCount = cards.reduce((n, c) => n + c.people.length, 0)
  try {
    await logDispatcherActivity({
      req,
      user: authUser,
      action: 'view_garde',
      details: {
        date,
        cards: cards.length,
        people: peopleCount,
        with_address: cards.reduce((n, c) => n + c.people.filter((p) => p.address).length, 0),
        with_phone: cards.reduce((n, c) => n + c.people.filter((p) => p.telephone).length, 0),
        card_titles: cards.map((c) => c.title),
      },
    })
  } catch (err) {
    console.warn('[api/user/garde-du-jour] activity log', err.message)
  }

  return res.status(200).json({ date, cards, count: peopleCount })
}
