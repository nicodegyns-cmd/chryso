const fs = require('fs')
const path = require('path')
const { getExportsDir } = require('../services/exportsPath')

const file = path.join(getExportsDir(), 'facture-2026-20907-nico_de_gyns-1785758463441.pdf')
const buf = fs.readFileSync(file)
const latin = buf.toString('latin1')

const needles = [
  'RMP',
  'Ambulance',
  'APS',
  'IMA',
  'Sous-total',
  '0052004D0050', // RMP utf16be hex
  '0052004d0050',
  'R\\M\\P',
  '/RMP',
  'Marie',
]

for (const n of needles) {
  const i = latin.indexOf(n)
  console.log(n, i)
  if (i >= 0) console.log('  ctx', JSON.stringify(latin.slice(i - 20, i + n.length + 40)))
}

// Search for BT ... ET text blocks after inflate - collect printable runs
const zlib = require('zlib')
const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g
let m
let idx = 0
const printable = []
while ((m = re.exec(latin))) {
  idx++
  const raw = Buffer.from(m[1], 'binary')
  let out = null
  for (const fn of [zlib.inflateSync, zlib.unzipSync]) {
    try {
      out = fn(raw)
      break
    } catch (_) {}
  }
  if (!out) continue
  const t = out.toString('latin1')
  // extract (... ) strings
  const parts = [...t.matchAll(/\((?:\\.|[^\\)]){1,120}\)/g)].map((x) => x[0])
  if (parts.length) {
    const joined = parts.join(' ')
    if (/[A-Za-z]{3}/.test(joined)) {
      printable.push({ idx, sample: joined.slice(0, 300) })
    }
  }
  // hex strings <...>
  const hexes = [...t.matchAll(/<([0-9A-Fa-f]{4,})>/g)].map((x) => {
    try {
      return Buffer.from(x[1], 'hex').toString('utf16le') // might be be
    } catch {
      return ''
    }
  })
  const hexBe = [...t.matchAll(/<([0-9A-Fa-f]{4,})>/g)].map((x) => {
    const h = x[1]
    let s = ''
    for (let i = 0; i + 3 < h.length; i += 4) {
      s += String.fromCharCode(parseInt(h.slice(i, i + 4), 16))
    }
    return s
  })
  for (const s of [...hexes, ...hexBe]) {
    if (/RMP|Ambulance|APS|IMA|Sous/.test(s)) console.log('hex hit', JSON.stringify(s))
  }
}

console.log('printable blocks', printable.length)
console.log(printable.slice(0, 8))
