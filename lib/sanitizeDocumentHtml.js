function stripWordWrappers(html) {
  let out = String(html || '')
  const body = out.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
  if (body) out = body[1]
  out = out.replace(/<!--StartFragment-->/gi, '').replace(/<!--EndFragment-->/gi, '')
  out = out.replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
  out = out.replace(/<!--[\s\S]*?-->/g, '')
  out = out.replace(/<\/?(?:meta|link|xml|style|script|head|html|body)(?:\s[^>]*)?>/gi, '')
  out = out.replace(/<\/?o:[^>]*>/gi, '')
  out = out.replace(/<\/?v:[^>]*>/gi, '')
  out = out.replace(/<\/?w:[^>]*>/gi, '')
  out = out.replace(/<\/?m:[^>]*>/gi, '')
  return out
}

function normalizeFontSize(value, maxPt) {
  const raw = String(value || '').trim()
  const m = raw.match(/^([\d.]+)\s*(px|pt|cm|mm|in|em|%)$/i)
  if (!m) return raw
  const n = parseFloat(m[1])
  if (!Number.isFinite(n)) return raw
  const unit = (m[2] || 'pt').toLowerCase()
  let pt = n
  if (unit === 'px') pt = (n * 72) / 96
  else if (unit === 'cm') pt = (n * 72) / 2.54
  else if (unit === 'mm') pt = (n * 72) / 25.4
  else if (unit === 'in') pt = n * 72
  else if (unit === 'em') pt = n * 12
  else if (unit === '%') pt = (n / 100) * 12
  const max = maxPt || 48
  pt = Math.max(7, Math.min(max, Math.round(pt * 10) / 10))
  return `${pt}pt`
}

function cleanCss(css, isBand) {
  const keep = []
  String(css || '').split(';').forEach((chunk) => {
    const idx = chunk.indexOf(':')
    if (idx < 0) return
    const prop = chunk.slice(0, idx).trim().toLowerCase()
    let val = chunk.slice(idx + 1).trim()
    if (!prop || !val) return
    if (prop.startsWith('mso-') || prop.startsWith('-webkit-text-size')) return
    if (['position', 'top', 'left', 'right', 'bottom', 'z-index', 'float', 'clear', 'transform', 'zoom', 'overflow'].includes(prop)) return
    if (isBand && /^margin/.test(prop)) return
    if (isBand && (prop === 'width' || prop === 'min-width' || prop === 'max-width')) {
      if (!/%|auto|mm|px/.test(val)) return
    }
    if (isBand && (prop === 'height' || prop === 'min-height' || prop === 'max-height')) {
      if (!/%|auto|mm|px/.test(val)) return
    }
    if (prop === 'text-align' && /justify/i.test(val)) val = 'left'
    if (prop === 'text-align-last' || prop === 'word-spacing' || prop === 'letter-spacing') return
    if (prop === 'font-size') val = normalizeFontSize(val, isBand ? 24 : 48)
    if (prop === 'line-height' && /(pt|px|cm|mm|in)$/i.test(val)) val = '1.25'
    keep.push(`${prop}:${val}`)
  })
  return keep.join(';')
}

function rewriteStyleAttrs(html, isBand) {
  return String(html || '').replace(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/gi, (full, _quoted, d, s) => {
    const cleaned = cleanCss(d || s || '', isBand)
    return cleaned ? ` style="${cleaned.replace(/"/g, '&quot;')}"` : ''
  })
}

function sanitizeBandHtml(html) {
  let out = stripWordWrappers(html)
  out = rewriteStyleAttrs(out, true)
  out = out.replace(/\s(?:lang|align|width|height|border|cellpadding|cellspacing|bgcolor)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  out = out.replace(/\sclass="[^"]*mso[^"]*"/gi, '')
  out = out.replace(/\sclass='[^']*mso[^']*'/gi, '')
  out = out.replace(/<table([^>]*)>/gi, (_, attrs) => {
    if (/doc-layout/.test(attrs)) return `<table${attrs}>`
    if (/\sclass\s*=/i.test(attrs)) {
      return `<table${attrs.replace(/class\s*=\s*(["'])/i, 'class=$1doc-layout ')}>`
    }
    return `<table class="doc-layout"${attrs}>`
  })
  return out
}

function sanitizePastedHtml(html, region = 'body') {
  const isBand = region === 'header' || region === 'footer'
  if (isBand) return sanitizeBandHtml(html)
  let out = stripWordWrappers(html)
  out = rewriteStyleAttrs(out, false)
  out = out.replace(/\sclass="[^"]*mso[^"]*"/gi, '')
  return out
}

module.exports = {
  stripWordWrappers,
  sanitizeBandHtml,
  sanitizePastedHtml,
}
