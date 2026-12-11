const { getPool } = require('../../../services/db')
const { normalizeGardeSortieBreakdown } = require('../../../lib/gardeHours')

export default async function handler(req, res){
  const pool = getPool()
  try{
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' })
    const body = req.body || {}
    const {
      garde_hours = 0,
      sortie_hours = 0,
      overtime_hours = 0,
      hours_actual = 0,
      ebrigade_duration_hours = null,
      ebrigade_start_time = null,
      ebrigade_end_time = null,
      pay_type = '',
      activity_id = null,
      analytic_id = null,
      analytic_code = null,
      analytic_name = null,
      user_role = '' ,
      user_email = null,
      expense_amount = 0,
      travel_allowance = 0
    } = body

    console.log('[estimate] RECEIVED INPUT:', { garde_hours, sortie_hours, overtime_hours, hours_actual, ebrigade_duration_hours, ebrigade_start_time, ebrigade_end_time, pay_type, activity_id, analytic_name: body.analytic_name, analytic_id, analytic_code })

    const round2 = v => Math.round((Number(v||0) + Number.EPSILON) * 100) / 100
    const parseTimeToMinutes = (value) => {
      if (!value) return null
      const s = String(value).trim().toLowerCase()
      const m = s.match(/(\d{1,2})(?:[:h](\d{2}))?/)
      if (!m) return null
      const h = Number(m[1])
      const min = Number(m[2] || 0)
      if (Number.isNaN(h) || Number.isNaN(min)) return null
      return (h * 60) + min
    }

    const inferDurationHours = () => {
      const explicit = Number(ebrigade_duration_hours || 0)
      if (explicit > 0) return explicit

      const start = parseTimeToMinutes(ebrigade_start_time)
      const end = parseTimeToMinutes(ebrigade_end_time)
      if (start != null && end != null) {
        const delta = end >= start ? (end - start) : ((end + 24 * 60) - start)
        if (delta > 0) return delta / 60
      }

      const text = String(analytic_name || '')
      const tm = text.match(/(\d{1,2})(?:[:h](\d{2}))?\s*-\s*(\d{1,2})(?:[:h](\d{2}))?/i)
      if (tm) {
        const sh = Number(tm[1]); const sm = Number(tm[2] || 0)
        const eh = Number(tm[3]); const em = Number(tm[4] || 0)
        const s = (sh * 60) + sm
        const e = (eh * 60) + em
        const delta = e >= s ? (e - s) : ((e + 24 * 60) - s)
        if (delta > 0) return delta / 60
      }

      return 0
    }

    const normalizeBreakdown = () => {
      return normalizeGardeSortieBreakdown({
        durationHours: inferDurationHours(),
        garde_hours,
        sortie_hours,
        overtime_hours,
        hours_actual,
      })
    }

    // Helper to extract name prefix before ' - ' or ' | ' or separator
    const extractNamePrefix = (name) => {
      if (!name) return null
      const match = name.match(/^([^-|]+?)(?:\s*[-|]|\s*$)/)
      return match ? match[1].trim() : name.trim()
    }

    // try to resolve rates from activities via eBrigade mapping or classic analytic_id
    let rateGardeInfi = null, rateGardeMed = null
    let rateSortieInfi = null, rateSortieMed = null
    let rateOvertimeInfi = null, rateOvertimeMed = null
    const FALLBACK_INF = 20
    const FALLBACK_MED = 30

    let allActs = []

    // **PREFERRED: exact local activity id** (avoids picking another activity that shares the same eBrigade pattern)
    const resolvedActivityId = Number(activity_id)
    if (Number.isFinite(resolvedActivityId) && resolvedActivityId > 0) {
      try {
        const [byId] = await pool.query(
          `SELECT id, analytic_name, pay_type, remuneration_infi, remuneration_med,
                  remuneration_sortie_infi, remuneration_sortie_med,
                  remuneration_overtime_infi, remuneration_overtime_med, date
           FROM activities WHERE id = $1`,
          [resolvedActivityId]
        )
        if (byId && byId.length > 0) {
          allActs = byId
          console.log('[estimate] ✓ Found via activity_id:', resolvedActivityId)
        }
      } catch (e) {
        console.log('[estimate] activity_id lookup failed:', e.message)
      }
    }

    // **PRIMARY: Lookup by eBrigade NAME PREFIX** (most reliable)
    // If analytic_name is provided, extract prefix and match against eBrigade name mappings
    if (allActs.length === 0 && analytic_name) {
      try {
        const namePrefix = extractNamePrefix(analytic_name)
        if (namePrefix) {
          console.log('[estimate] Looking up eBrigade name pattern:', namePrefix)
          // Query new name-based mapping table - TRY EXACT MATCH FIRST
          let [mappings] = await pool.query(
              `SELECT DISTINCT a.id, a.analytic_name, a.pay_type, a.remuneration_infi, a.remuneration_med, a.remuneration_sortie_infi, a.remuneration_sortie_med, a.remuneration_overtime_infi, a.remuneration_overtime_med, a.date 
               FROM activities a
               INNER JOIN activity_ebrigade_name_mappings am ON a.id = am.activity_id
               WHERE am.ebrigade_analytic_name_pattern = $1
               ORDER BY a.date DESC`,
              [namePrefix]
            )
            
            // If exact match fails, try partial match - check if extracted PREFIX starts with stored PATTERN
            if (!mappings || mappings.length === 0) {
              console.log('[estimate] Exact pattern match failed, trying prefix match for:', namePrefix)
              [mappings] = await pool.query(
                `SELECT DISTINCT a.id, a.analytic_name, a.pay_type, a.remuneration_infi, a.remuneration_med, a.remuneration_sortie_infi, a.remuneration_sortie_med, a.remuneration_overtime_infi, a.remuneration_overtime_med, a.date 
               INNER JOIN activity_ebrigade_name_mappings am ON a.id = am.activity_id
               WHERE $1 ILIKE am.ebrigade_analytic_name_pattern || '%'
               ORDER BY a.date DESC`,
              [namePrefix]
            )
          }
          
          if (mappings && mappings.length > 0) {
            allActs = mappings
            console.log('[estimate] ✓ Found via eBrigade name mapping:', { pattern: namePrefix, activities: mappings.length })
          }
        }
      } catch(e) { 
        console.log('[estimate] eBrigade name lookup failed:', e.message) 
      }
    }

    // Fallback: try classic analytic_id if no eBrigade mapping found
    if (allActs.length === 0 && analytic_id) {
      try{
        let [acts] = await pool.query('SELECT id, analytic_name, pay_type, remuneration_infi, remuneration_med, remuneration_sortie_infi, remuneration_sortie_med, remuneration_overtime_infi, remuneration_overtime_med, date FROM activities WHERE analytic_id = $1 ORDER BY date DESC', [analytic_id])
        // If no exact match, try ILIKE pattern
        if (!acts || acts.length === 0) {
          [acts] = await pool.query('SELECT id, analytic_name, pay_type, remuneration_infi, remuneration_med, remuneration_sortie_infi, remuneration_sortie_med, remuneration_overtime_infi, remuneration_overtime_med, date FROM activities WHERE $1::text ILIKE analytic_id || \'%\' ORDER BY date DESC', [analytic_id])
        }
        allActs = acts || []
        console.log('[estimate] Found via analytic_id:', allActs.length)
      }catch(e){ console.log('[estimate] analytic_id lookup failed:', e.message) }
    }

    // Fallback 2: try analytic_code if still no activities found
    if (allActs.length === 0 && analytic_code) {
      try{
        let [acts] = await pool.query('SELECT id, analytic_name, pay_type, remuneration_infi, remuneration_med, remuneration_sortie_infi, remuneration_sortie_med, remuneration_overtime_infi, remuneration_overtime_med, date FROM activities WHERE analytic_code = $1 ORDER BY date DESC', [analytic_code])
        // If no exact match, try ILIKE pattern
        if (!acts || acts.length === 0) {
          [acts] = await pool.query('SELECT id, analytic_name, pay_type, remuneration_infi, remuneration_med, remuneration_sortie_infi, remuneration_sortie_med, remuneration_overtime_infi, remuneration_overtime_med, date FROM activities WHERE $1::text ILIKE analytic_code || \'%\' ORDER BY date DESC', [analytic_code])
        }
        allActs = acts || []
        console.log('[estimate] Found via analytic_code:', allActs.length)
      }catch(e){ console.log('[estimate] analytic_code lookup failed:', e.message) }
    }

    let resolvedActivityName = null
    
    if (allActs && allActs.length > 0){
      for (const a of allActs){
        const pt = (a.pay_type||'').toString().toLowerCase()
        // Store the first matched activity's analytic_name
        if (!resolvedActivityName && a.analytic_name) {
          resolvedActivityName = a.analytic_name
        }
        // For Garde type activities, use remuneration_infi/med for Garde and remuneration_sortie_infi/med for Sortie
        if ((rateGardeInfi == null || rateGardeMed == null) && pt.includes('garde')){
          rateGardeInfi = a.remuneration_infi != null ? Number(a.remuneration_infi) : rateGardeInfi
          rateGardeMed = a.remuneration_med != null ? Number(a.remuneration_med) : rateGardeMed
        }
        // For Sortie/Permanence/Astreinte, use remuneration_sortie_infi/med if available, else remuneration_infi/med
        if ((rateSortieInfi == null || rateSortieMed == null) && (pt.includes('sortie') || pt.includes('permanence') || pt.includes('astreinte') || pt.includes('garde'))){
          rateSortieInfi = a.remuneration_sortie_infi != null ? Number(a.remuneration_sortie_infi) : (a.remuneration_infi != null ? Number(a.remuneration_infi) : rateSortieInfi)
          rateSortieMed = a.remuneration_sortie_med != null ? Number(a.remuneration_sortie_med) : (a.remuneration_med != null ? Number(a.remuneration_med) : rateSortieMed)
        }
        // For APS/RMP/REG, extract the overtime (hourly) rate
        if ((rateOvertimeInfi == null || rateOvertimeMed == null) && (pt.includes('aps') || pt.includes('rmp') || pt.includes('reg'))){
          rateOvertimeInfi = a.remuneration_overtime_infi != null ? Number(a.remuneration_overtime_infi) : rateOvertimeInfi
          rateOvertimeMed = a.remuneration_overtime_med != null ? Number(a.remuneration_overtime_med) : rateOvertimeMed
        }
        if (rateGardeInfi != null && rateGardeMed != null && rateSortieInfi != null && rateSortieMed != null) break
      }
      if ((rateGardeInfi == null || rateGardeMed == null || rateSortieInfi == null || rateSortieMed == null || rateOvertimeInfi == null || rateOvertimeMed == null) && allActs.length > 0){
        const a = allActs[0]
        if (rateGardeInfi == null) rateGardeInfi = a.remuneration_infi != null ? Number(a.remuneration_infi) : null
        if (rateGardeMed == null) rateGardeMed = a.remuneration_med != null ? Number(a.remuneration_med) : null
        // For sortie, prefer remuneration_sortie_* columns, fallback to remuneration_infi/med
        if (rateSortieInfi == null) rateSortieInfi = a.remuneration_sortie_infi != null ? Number(a.remuneration_sortie_infi) : (a.remuneration_infi != null ? Number(a.remuneration_infi) : null)
        if (rateSortieMed == null) rateSortieMed = a.remuneration_sortie_med != null ? Number(a.remuneration_sortie_med) : (a.remuneration_med != null ? Number(a.remuneration_med) : null)
        if (rateOvertimeInfi == null) rateOvertimeInfi = a.remuneration_overtime_infi != null ? Number(a.remuneration_overtime_infi) : null
        if (rateOvertimeMed == null) rateOvertimeMed = a.remuneration_overtime_med != null ? Number(a.remuneration_overtime_med) : null
      }
    }

    if (rateGardeInfi == null) rateGardeInfi = FALLBACK_INF
    if (rateGardeMed == null) rateGardeMed = FALLBACK_MED
    if (rateSortieInfi == null) rateSortieInfi = FALLBACK_INF
    if (rateSortieMed == null) rateSortieMed = FALLBACK_MED
    if (rateOvertimeInfi == null) rateOvertimeInfi = FALLBACK_INF
    if (rateOvertimeMed == null) rateOvertimeMed = FALLBACK_MED

    // compute based on pay_type
    const payLower = (pay_type || '').toLowerCase()
    const OT_MULT = 1
    let estInfi = 0, estMed = 0
    let otAmtInfi = 0, otAmtMed = 0
    console.log('[estimate] RATE RESOLUTION:', { rateGardeInfi, rateGardeMed, rateSortieInfi, rateSortieMed, payLower, allActsLength: allActs.length })
    
    // If we have specific garde_hours and sortie_hours, always use them (Garde type)
    const normalizedBreakdown = normalizeBreakdown()
    const hasGuardeBreakdown = normalizedBreakdown.garde_hours > 0 || normalizedBreakdown.sortie_hours > 0
    
    if (hasGuardeBreakdown || payLower.includes('garde')){
      const gH = normalizedBreakdown.garde_hours
      const sH = normalizedBreakdown.sortie_hours
      const oH = normalizedBreakdown.overtime_hours
      // If no garde/sortie breakdown, fall back to hours_actual as garde hours
      const effectiveGarde = (gH === 0 && sH === 0) ? normalizedBreakdown.hours_actual : gH
      // If garde_hours=0, overtime is excess sortie → use sortie rate
      const otRateInfi = (effectiveGarde === 0 && sH > 0) ? rateSortieInfi : rateGardeInfi
      const otRateMed = (effectiveGarde === 0 && sH > 0) ? rateSortieMed : rateGardeMed
      otAmtInfi = oH * otRateInfi * OT_MULT
      otAmtMed = oH * otRateMed * OT_MULT
      estInfi = (effectiveGarde * rateGardeInfi) + (sH * rateSortieInfi) + otAmtInfi
      estMed = (effectiveGarde * rateGardeMed) + (sH * rateSortieMed) + otAmtMed
    } else if (payLower.includes('aps') || payLower.includes('rmp') || payLower.includes('reg')) {
      // APS/RMP/REG: hourly pay using the overtime (H. supp.) rate configured on the activity
      otAmtInfi = normalizedBreakdown.overtime_hours * rateOvertimeInfi * OT_MULT
      otAmtMed = normalizedBreakdown.overtime_hours * rateOvertimeMed * OT_MULT
      estInfi = (normalizedBreakdown.hours_actual * rateOvertimeInfi) + otAmtInfi
      estMed = (normalizedBreakdown.hours_actual * rateOvertimeMed) + otAmtMed
    } else if (payLower.includes('permanence') || payLower.includes('sortie') || payLower.includes('astreinte')) {
      // For permanence-type activities use the sortie/permanence rates
      otAmtInfi = normalizedBreakdown.overtime_hours * rateSortieInfi * OT_MULT
      otAmtMed = normalizedBreakdown.overtime_hours * rateSortieMed * OT_MULT
      estInfi = (normalizedBreakdown.hours_actual * rateSortieInfi) + otAmtInfi
      estMed = (normalizedBreakdown.hours_actual * rateSortieMed) + otAmtMed
    } else {
      // default: use garde rates for generic/unknown pay types (preserve previous behaviour)
      otAmtInfi = normalizedBreakdown.overtime_hours * rateGardeInfi * OT_MULT
      otAmtMed = normalizedBreakdown.overtime_hours * rateGardeMed * OT_MULT
      estInfi = (normalizedBreakdown.hours_actual * rateGardeInfi) + otAmtInfi
      estMed = (normalizedBreakdown.hours_actual * rateGardeMed) + otAmtMed
    }
    console.log('[estimate] CALC BEFORE ROLE:', { estInfi, estMed, payLower })

    // Debug: log incoming user role/email
    try{ console.log('[estimate] incoming', { user_role: user_role || null, user_email: user_email || null }) }catch(e){}

    // If caller didn't provide a role, try to resolve it from the user's email in DB
    let resolvedRole = user_role || ''
    if ((!resolvedRole || String(resolvedRole).trim() === '') && user_email){
      try{
        const [urows] = await pool.query('SELECT role FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1', [user_email||''])
        if (urows && urows.length > 0 && urows[0].role) resolvedRole = urows[0].role
      }catch(e){ /* ignore lookup errors */ }
    }
    try{ console.log('[estimate] resolvedRole', resolvedRole) }catch(e){}
    // Support multi-role CSV stored in `users.role` (e.g. "INFI,admin") and legacy free-text values.
    const resolvedRoles = (resolvedRole && String(resolvedRole).length > 0)
      ? String(resolvedRole).split(',').map(r => r.trim().toUpperCase()).filter(Boolean)
      : []
    const roleLow = (resolvedRole || '').toLowerCase()
    // Prefer canonical token detection (CSV) but fall back to legacy substring heuristics
    const isMed = resolvedRoles.includes('MED') || roleLow.includes('med') || roleLow.includes('médec') || roleLow.includes('doctor') || roleLow.includes('doc')
    const isInfi = resolvedRoles.includes('INFI') || roleLow.includes('infi') || roleLow.includes('infir') || roleLow.includes('infirm') || roleLow.includes('nurs')
    console.log('[estimate] ROLE DETECTION:', { resolvedRole, resolvedRoles, isMed, isInfi, estInfiBeforeRole: estInfi, estMedBeforeRole: estMed })
    if (isMed) { estInfi = 0; otAmtInfi = 0 }
    if (isInfi) { estMed = 0; otAmtMed = 0 }
    console.log('[estimate] FINAL CALC:', { estimated_infi: estInfi, estimated_med: estMed, otAmtInfi, otAmtMed })

    const estimated_total = round2(estInfi + estMed + Number(expense_amount || 0) + Number(travel_allowance || 0))

    // Provide simplified display rates (infi/med) and detailed breakdown (garde/sortie)
    const displayInfi = rateGardeInfi || rateSortieInfi || FALLBACK_INF
    const displayMed = rateGardeMed || rateSortieMed || FALLBACK_MED

    return res.status(200).json({
      estimated_total,
      estimated_infi: round2(estInfi),
      estimated_med: round2(estMed),
      overtime_amount_infi: round2(otAmtInfi),
      overtime_amount_med: round2(otAmtMed),
      resolved_role: resolvedRole || null,
      resolved_roles: resolvedRoles,
      isMed: !!isMed,
      isInfi: !!isInfi,
      activity_name: resolvedActivityName || null,
      rates: {
        infi: displayInfi,
        med: displayMed,
        overtime_multiplier: OT_MULT,
        detailed: {
          garde_infi: rateGardeInfi,
          garde_med: rateGardeMed,
          sortie_infi: rateSortieInfi,
          sortie_med: rateSortieMed
        }
      }
    })
  }catch(err){
    console.error('estimate API error', err)
    res.status(500).json({ error: 'internal' })
  }
}
