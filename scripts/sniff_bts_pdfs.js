const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const files = [
  'facture-2026-20809-Mathilde_Demuriez-1784493397542.pdf',
  'facture-2026-20012-Thomas_Luz_Teixeira-1776371805206.pdf',
  'facture-2026-20683-Stacy_Dierickx-1783024313040.pdf',
  'facture-2026-20812-Sirona_Consult_SRL-1784493405998.pdf',
  'facture-2026-20160-Simon_Segers-1777798500743.pdf',
]

const dir = '/home/ubuntu/chryso/public/exports'

for (const f of files) {
  const full = path.join(dir, f)
  console.log('\n=====', f, '=====')
  if (!fs.existsSync(full)) {
    console.log('MISSING')
    continue
  }
  try {
    const out = execSync(`strings ${JSON.stringify(full)} | grep -iE 'BTS|World|Concert|APS|Equipe|Prestation|500|550|Facture' | head -40`, {
      encoding: 'utf8',
      shell: '/bin/bash',
    })
    console.log(out || '(no matches)')
  } catch (e) {
    console.log('grep exit', e.status, e.stdout || '', e.stderr || '')
  }
}

// Try pdfjs or pdf-parse
try {
  const pdfParse = require('pdf-parse')
  const buf = fs.readFileSync(path.join(dir, files[0]))
  pdfParse(buf).then((d) => {
    console.log('\n=== pdf-parse Mathilde ===')
    console.log(d.text.slice(0, 2000))
    process.exit(0)
  }).catch((e) => {
    console.log('pdf-parse fail', e.message)
    process.exit(0)
  })
} catch (e) {
  console.log('no pdf-parse module:', e.message)
  process.exit(0)
}
