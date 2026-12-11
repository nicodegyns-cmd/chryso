const { requireAdmin } = require('../../../../services/apiAuth')
const {
  listReportableScannerIps,
  reportIpToAbuseIpdb,
  getAbuseIpdbKey,
  saveAbuseIpdbKey,
  clearAbuseIpdbKey,
} = require('../../../../services/securityEventsBackend')

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

function toCsv(rows) {
  const header = ['ip_address', 'hits', 'event_types', 'sample_paths', 'first_seen', 'last_seen']
  const lines = [header.join(',')]
  for (const r of rows) {
    const paths = (r.paths || []).slice(0, 8).join(' | ')
    const types = (r.event_types || []).join('|')
    lines.push([
      r.ip_address,
      r.hits,
      JSON.stringify(types),
      JSON.stringify(paths),
      r.first_seen ? new Date(r.first_seen).toISOString() : '',
      r.last_seen ? new Date(r.last_seen).toISOString() : '',
    ].join(','))
  }
  return lines.join('\n')
}

export default async function handler(req, res) {
  if (!requireAdmin(req, res)) return

  const hours = Number(req.query?.hours || req.body?.hours || 24)
  const minHits = Number(req.query?.min_hits || req.body?.min_hits || 1)
  const action = String(req.query?.action || req.body?.action || '').trim()

  try {
    if (req.method === 'GET') {
      const rows = await listReportableScannerIps({ hours, minHits })
      if (String(req.query?.format || '') === 'csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8')
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="fenix-scanner-ips-${hours}h.csv"`
        )
        return res.status(200).send(toCsv(rows))
      }
      return res.status(200).json({
        hours,
        min_hits: minHits,
        count: rows.length,
        abuseipdb_configured: !!getAbuseIpdbKey(),
        rows,
      })
    }

    if (req.method === 'POST') {
      if (action === 'save_key') {
        saveAbuseIpdbKey(req.body?.api_key)
        return res.status(200).json({ ok: true, abuseipdb_configured: true })
      }
      if (action === 'clear_key') {
        clearAbuseIpdbKey()
        return res.status(200).json({ ok: true, abuseipdb_configured: false })
      }

      const rows = await listReportableScannerIps({ hours, minHits })
      if (!getAbuseIpdbKey()) {
        return res.status(400).json({
          error: 'ABUSEIPDB_API_KEY manquant',
          message: 'Colle d’abord ta clé AbuseIPDB gratuite (Configurer), puis reclique sur Signaler.',
          export_count: rows.length,
          needs_key: true,
        })
      }

      const limit = Math.min(Number(req.body?.limit) || 25, 40)
      const toReport = rows.slice(0, limit)
      const results = []

      for (const row of toReport) {
        const samplePaths = (row.paths || []).slice(0, 6).join(', ')
        const comment =
          `Fenix scanner (${row.hits} hits/${hours}h). Types: ${(row.event_types || []).join(',')}. ` +
          `Paths: ${samplePaths}. Reported to help community blocklists.`
        const r = await reportIpToAbuseIpdb(row.ip_address, { comment })
        results.push({ ip: row.ip_address, hits: row.hits, ...r })
        await sleep(350)
      }

      const ok = results.filter((r) => r.ok).length
      const failed = results.filter((r) => !r.ok).length
      return res.status(200).json({
        reported: ok,
        failed,
        attempted: results.length,
        available: rows.length,
        results,
      })
    }

    res.setHeader('Allow', 'GET, POST')
    return res.status(405).end()
  } catch (err) {
    console.error('[security-events/report-ips]', err.message)
    return res.status(500).json({ error: err.message })
  }
}
