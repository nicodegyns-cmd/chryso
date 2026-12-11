/**
 * Parse un montant saisi (FR/EN) : "227,50" | "227.50" | "2.275,00" | "2 275,50"
 * Ne jamais supprimer une virgule décimale (sinon 227,5 → 2275).
 */
function parseDecimal(v) {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null

  let s = String(v).trim().replace(/\s/g, '').replace(/€/g, '')
  if (!s) return null

  const hasComma = s.includes(',')
  const hasDot = s.includes('.')

  if (hasComma && hasDot) {
    // 2.275,50 → milliers = '.', décimale = ','
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.')
    } else {
      // 2,275.50
      s = s.replace(/,/g, '')
    }
  } else if (hasComma) {
    s = s.replace(',', '.')
  }

  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

function formatDecimalInput(v) {
  const n = parseDecimal(v)
  if (n === null) return ''
  return n.toFixed(2).replace('.', ',')
}

/** Ne garder que chiffres + une seule virgule/point décimal (saisie FR). */
function sanitizeDecimalTyping(raw) {
  let s = String(raw || '').replace(/[^\d.,]/g, '')
  s = s.replace(/\./g, ',') // clavier EN → virgule affichée
  const first = s.indexOf(',')
  if (first === -1) return s
  return s.slice(0, first + 1) + s.slice(first + 1).replace(/,/g, '')
}

module.exports = {
  parseDecimal,
  formatDecimalInput,
  sanitizeDecimalTyping,
}
