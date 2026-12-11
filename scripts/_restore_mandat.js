const { getPool } = require('../services/db')

const EXTRA = [
  '<p class="MsoNormal"><span lang="EN-US" style="font-size:8.5pt;line-height:107%">Les données professionnelles nécessaires à la facturation sont traitées pour l’exécution du mandat, selon les informations et accords de protection des données applicables. Le Mandant peut consulter ses factures et demander la correction de ses données. Les pièces sont conservées pendant les durées légalement requises.</span><span lang="EN-US"></span></p>',
  '<p class="MsoNormal" style="margin-top:6.0pt;margin-right:0cm;margin-bottom:2.0pt;margin-left:0cm"><b><span lang="EN-US" style="color:#243769">06<span>&nbsp; </span>Durée et révocation</span></b><span lang="EN-US"></span></p>',
  '<p class="MsoNormal"><span lang="EN-US" style="font-size:8.5pt;line-height:107%">Le mandat prend effet à la date de signature électronique, pour une durée indéterminée. Il peut être révoqué pour l’avenir par notification via la plateforme ou par écrit à Sirona, sans affecter la validité des documents antérieurement établis ni les obligations de conservation. Un délai technique raisonnable peut être nécessaire pour clôturer les opérations déjà engagées.</span><span lang="EN-US"></span></p>',
  '<p class="MsoNormal" style="margin-top:6.0pt;margin-right:0cm;margin-bottom:2.0pt;margin-left:0cm"><b><span lang="EN-US" style="color:#243769">07<span>&nbsp; </span>Confirmation facultative d’une pratique antérieure</span></b><span lang="EN-US"></span></p>',
  '<p class="MsoNormal"><span lang="EN-US" style="font-size:8.5pt;line-height:107%">Je confirme avoir déjà confié cette mission de facturation à Sirona avant la présente signature, depuis : 27/03/2026. Sans objet.</span><span lang="EN-US"></span></p>',
].join('')

async function main() {
  const pool = getPool()
  const row = (await pool.query('SELECT html_content FROM document_templates WHERE id = 3')).rows[0]
  let html = String(row.html_content || '')
  if (/Durée et révocation/.test(html)) {
    console.log('RESTORE skip, already complete', html.length)
    process.exit(0)
  }
  const match = html.match(/Données\s+personnelles et confidentialité<\/span><\/b><span lang="EN-US"><\/span><\/p>/)
  if (!match) {
    console.log('RESTORE fail, marker missing')
    process.exit(1)
  }
  const at = match.index + match[0].length
  html = html.slice(0, at) + EXTRA + html.slice(at)
  await pool.query('UPDATE document_templates SET html_content = $1, updated_at = NOW() WHERE id = 3', [html])
  const check = (await pool.query('SELECT length(html_content) AS n FROM document_templates WHERE id = 3')).rows[0]
  console.log('RESTORE ok', check.n)
  process.exit(0)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
