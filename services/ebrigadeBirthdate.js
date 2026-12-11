/**
 * Résolution de la date de naissance utilisateur (eBrigade + NISS).
 */

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '')
}

/**
 * NISS belge : YYMMDD… → date de naissance (siècle approximé).
 * @returns {string|null} YYYY-MM-DD
 */
function birthDateFromNiss(niss) {
  const d = digitsOnly(niss)
  if (d.length < 6) return null
  const yy = parseInt(d.slice(0, 2), 10)
  const mm = parseInt(d.slice(2, 4), 10)
  const dd = parseInt(d.slice(4, 6), 10)
  if (!mm || mm > 12 || !dd || dd > 31) return null

  // Si le numéro de registre (positions 7-9 du NISS complet 11 chiffres) >= 200 → souvent né après 2000
  // Heuristique courante : checksum sur 2000+yy vs 1900+yy
  let year = 1900 + yy
  if (d.length >= 9) {
    const seq = parseInt(d.slice(6, 9), 10)
    if (seq >= 0) {
      // Essayer 2000+yy si la date est dans le futur sinon
      const y2k = 2000 + yy
      const nowY = new Date().getFullYear()
      if (y2k <= nowY && (year > nowY || seq >= 200)) {
        // Prefer 2000s when sequence suggests new numbering or 1900s would be future
        if (year > nowY || (y2k <= nowY && seq >= 200)) year = y2k
      }
      if (year > nowY) year = y2k <= nowY ? y2k : year - 100
    }
  } else if (year > new Date().getFullYear()) {
    year -= 100
  }

  const iso = `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
  const check = new Date(`${iso}T12:00:00Z`)
  if (Number.isNaN(check.getTime())) return null
  return iso
}

function normalizeBirthDate(raw) {
  if (!raw) return null
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10)
  }
  const s = String(raw).trim()
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  const m2 = /^(\d{2})[/.-](\d{2})[/.-](\d{4})$/.exec(s)
  if (m2) return `${m2[3]}-${m2[2]}-${m2[1]}`
  return null
}

/**
 * Récupère birthdate eBrigade pour un utilisateur (par id ou email).
 */
async function fetchEbrigadeBirthdate({ ebrigadeId, email, lastName }) {
  const base = (process.env.EBRIGADE_URL || '').replace(/\/$/, '')
  const token = process.env.EBRIGADE_TOKEN
  if (!base || !token) return null

  const lastnameQuery = (lastName && String(lastName).trim()) || '%'
  try {
    const r = await fetch(`${base}/api/export/search.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, lastname: lastnameQuery, qstrict: '0' }),
    })
    if (!r.ok) return null
    const data = await r.json()
    const arr = Array.isArray(data) ? data : data.remote || []
    const idStr = ebrigadeId != null ? String(ebrigadeId) : null
    const emailLc = email ? String(email).toLowerCase().trim() : null

    let match = null
    if (idStr) match = arr.find((u) => String(u.id || u.ebrigade_id || '') === idStr)
    if (!match && emailLc) {
      match = arr.find((u) => String(u.email || '').toLowerCase().trim() === emailLc)
    }
    if (!match) return null
    return normalizeBirthDate(match.birthdate || match.birth_date || match.date_naissance)
  } catch (e) {
    console.warn('[ebrigadeBirthdate] fetch failed:', e.message)
    return null
  }
}

/** Aujourd'hui (jour/mois) en Europe/Brussels. */
function todayMonthDayBrussels(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Brussels',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(now)
    return {
      month: Number(parts.find((p) => p.type === 'month')?.value),
      day: Number(parts.find((p) => p.type === 'day')?.value),
    }
  } catch {
    return { month: now.getMonth() + 1, day: now.getDate() }
  }
}

function isBirthdayToday(birthDateIso, now = new Date()) {
  const iso = normalizeBirthDate(birthDateIso)
  if (!iso) return false
  const [, mm, dd] = iso.split('-').map(Number)
  const today = todayMonthDayBrussels(now)
  return today.month === mm && today.day === dd
}

/**
 * Assure birth_date en base (colonne + valeur depuis eBrigade / NISS).
 */
async function ensureUserBirthDate(pool, user) {
  if (!user) return null
  try {
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE DEFAULT NULL')
  } catch (_) { /* ignore */ }

  const existing = normalizeBirthDate(user.birth_date)
  if (existing) return existing

  let resolved = null
  if (user.liaison_ebrigade_id || user.email) {
    resolved = await fetchEbrigadeBirthdate({
      ebrigadeId: user.liaison_ebrigade_id,
      email: user.email,
      lastName: user.last_name,
    })
  }
  if (!resolved && user.niss) {
    resolved = birthDateFromNiss(user.niss)
  }
  if (resolved && user.id) {
    try {
      await pool.query('UPDATE users SET birth_date = $1 WHERE id = $2 AND birth_date IS NULL', [
        resolved,
        user.id,
      ])
    } catch (e) {
      console.warn('[ebrigadeBirthdate] update failed:', e.message)
    }
  }
  return resolved
}

module.exports = {
  birthDateFromNiss,
  normalizeBirthDate,
  fetchEbrigadeBirthdate,
  isBirthdayToday,
  ensureUserBirthDate,
  todayMonthDayBrussels,
}
