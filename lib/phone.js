/**
 * Normalise un numéro BE/FR (eBrigade, profil, saisie libre).
 * Retourne drapeau, affichage national et lien tel: en E.164.
 */

function compact(raw) {
  return String(raw || '').trim().replace(/[\s.\-/()]/g, '')
}

function onlyDigits(value) {
  return String(value || '').replace(/\D/g, '')
}

function detectCountry(compacted) {
  const d = onlyDigits(compacted.startsWith('+') ? compacted.slice(1) : compacted)

  if (compacted.startsWith('+32') || compacted.startsWith('0032') || d.startsWith('32')) {
    if (d.startsWith('32') && d.length >= 10) return 'BE'
  }
  if (compacted.startsWith('+33') || compacted.startsWith('0033') || d.startsWith('33')) {
    if (d.startsWith('33') && d.length >= 10) return 'FR'
  }

  if (d.startsWith('0032')) return 'BE'
  if (d.startsWith('0033')) return 'FR'

  if (d.startsWith('0')) {
    if (d.startsWith('04')) return 'BE'
    if (d.startsWith('06') || d.startsWith('07')) return 'FR'
    if (/^0(10|11|13|14|15|16|19|4\d|50|51|52|53|54|55|56|57|58|59|60|61|63|64|65|67|68|69|71|80|81|82|83|84|85|86|87|89)/.test(d)) {
      return 'BE'
    }
    if (d.startsWith('02') || d.startsWith('03') || d.startsWith('09')) return 'BE'
    if (d.startsWith('01') || d.startsWith('05') || d.startsWith('08')) return 'FR'
  }

  if (d.length === 9) {
    if (d.startsWith('4')) return 'BE'
    if (d.startsWith('6') || d.startsWith('7')) return 'FR'
    return 'BE'
  }

  if (d.length === 10 && d.startsWith('4')) return 'BE'
  if (d.length === 8 || d.length === 9) return 'BE'
  return 'BE'
}

function nationalDigits(compacted, country) {
  let d = onlyDigits(compacted.startsWith('+') ? compacted.slice(1) : compacted)
  if (d.startsWith('00')) d = d.slice(2)
  if (country === 'BE' && d.startsWith('32')) d = d.slice(2)
  if (country === 'FR' && d.startsWith('33')) d = d.slice(2)
  if (d.startsWith('0')) d = d.slice(1)
  return d
}

function group(digits, sizes) {
  const parts = []
  let i = 0
  for (const size of sizes) {
    if (i >= digits.length) break
    parts.push(digits.slice(i, i + size))
    i += size
  }
  if (i < digits.length) parts.push(digits.slice(i))
  return parts.filter(Boolean).join(' ')
}

function formatNational(country, national) {
  const n = String(national || '')
  if (country === 'FR') return group(`0${n}`, [2, 2, 2, 2, 2])
  if (n.startsWith('4')) return group(`0${n}`, [4, 2, 2, 2])
  if (n.startsWith('10') || n.startsWith('11') || n.startsWith('50') || n.startsWith('51') || n.startsWith('4')) {
    return group(`0${n}`, [3, 2, 2, 2])
  }
  return group(`0${n}`, [2, 3, 2, 2])
}

export function parsePhone(raw) {
  const compacted = compact(raw)
  if (!compacted) return null

  const country = detectCountry(compacted)
  const national = nationalDigits(compacted, country)
  if (!national) return null

  const prefix = country === 'FR' ? '33' : '32'
  const e164 = `+${prefix}${national}`
  const digits = `${prefix}${national}`
  return {
    country,
    flag: country === 'FR' ? '🇫🇷' : '🇧🇪',
    display: formatNational(country, national),
    href: `tel:${e164}`,
    tel: `tel:${e164}`,
    callto: `callto:${e164}`,
    sip: `sip:${e164}`,
    e164,
    digits,
    national: `0${national}`,
  }
}

const CALL_PROTOCOLS = new Set(['tel', 'callto', 'sip', 'web', 'genesys'])

export function normalizeCallProtocol(value) {
  const protocol = String(value || '').toLowerCase()
  return CALL_PROTOCOLS.has(protocol) ? protocol : 'tel'
}

function applyWebTemplate(template, phone) {
  return String(template || '')
    .split('{number}').join(encodeURIComponent(phone.e164))
    .split('{e164}').join(encodeURIComponent(phone.e164))
    .split('{digits}').join(phone.digits)
    .split('{00}').join(`00${phone.digits}`)
    .split('{national}').join(phone.national.replace(/\s/g, ''))
}

export function resolveCallHref(phone, protocol, webTemplate) {
  if (!phone) return ''
  const mode = normalizeCallProtocol(protocol)
  if (mode === 'callto') return phone.callto
  if (mode === 'sip') return phone.sip
  if (mode === 'genesys') return phone.tel
  if (mode === 'web') {
    const template = String(webTemplate || '').trim()
    if (/^https?:\/\//i.test(template)) return applyWebTemplate(template, phone)
    return phone.tel
  }
  return phone.tel
}
