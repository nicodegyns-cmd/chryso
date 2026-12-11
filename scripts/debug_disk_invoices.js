const { getExportsDir } = require('../services/exportsPath')
const fs = require('fs')

const d = getExportsDir()
console.log('exports dir:', d)
const re = /facture-2026-(20907|20601|20273|20111|20055|20110)-/i
const files = fs.readdirSync(d).filter((f) => re.test(f))
console.log('matches:', files)

const sampleUser = files[0] ? files[0].replace(/^facture-\d{4}-\d+-/, '').replace(/-\d+\.pdf$/i, '') : null
console.log('sample safeName:', sampleUser)

const allForUser = sampleUser
  ? fs.readdirSync(d).filter((f) => f.toLowerCase().includes(sampleUser.toLowerCase()) && f.startsWith('facture-')).slice(0, 15)
  : []
console.log('other files for same name:', allForUser)
