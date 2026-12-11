import { getPool } from '../../services/db'

function parseTimeToMinutes(value) {
  if (!value) return null
  const s = String(value).trim().toLowerCase()
  const m = s.match(/(\d{1,2})(?:[:h](\d{2}))?/) 
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2] || 0)
  if (Number.isNaN(h) || Number.isNaN(min)) return null
  return (h * 60) + min
}

function resolveDurationHours(rawDuration, startTime, endTime) {
  const start = parseTimeToMinutes(startTime)
  const end = parseTimeToMinutes(endTime)
  if (start != null && end != null) {
    const delta = end >= start ? (end - start) : ((end + 24 * 60) - start)
    if (delta > 0) return Math.round(((delta / 60) + Number.EPSILON) * 100) / 100
  }
  const parsed = Number(String(rawDuration ?? '').replace(',', '.'))
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function parseEbrigadeDate(value) {
  if (!value) return null
  const s = String(value).trim()

  // ISO-like (YYYY-MM-DD...)
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return new Date(`${s.slice(0, 10)}T00:00:00Z`)
  }

  // French-like (DD/MM/YYYY)
  const fr = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (fr) {
    const [, dd, mm, yyyy] = fr
    return new Date(`${yyyy}-${mm}-${dd}T00:00:00Z`)
  }

  // Fallback parser; normalize to date-only UTC for stable comparisons
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return null
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

function formatIsoDate(value) {
  const d = parseEbrigadeDate(value)
  if (!d) return String(value || '').slice(0, 10)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export default async function handler(req, res){
  // Prevent caching for this endpoint
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
  
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET')
      return res.status(405).end('Method Not Allowed')
    }

    const { email } = req.query
    
    if (!email) return res.status(401).json({ error: 'Email required' })
    if (!process.env.EBRIGADE_TOKEN) return res.status(500).json({ error: 'EBRIGADE_TOKEN not set' })
    if (!process.env.EBRIGADE_URL) return res.status(500).json({ error: 'EBRIGADE_URL not set' })

    const pool = getPool()
    
    // Load mappings from database (NAME-BASED matching)
    let mappings = []
    try {
      await pool.query(`ALTER TABLE activities ADD COLUMN IF NOT EXISTS enable_travel_allowance BOOLEAN NOT NULL DEFAULT FALSE`).catch(() => {})
      const mappingsResult = await pool.query(`
        SELECT 
          nam.ebrigade_analytic_name_pattern as ebrigade_analytic_name,
          nam.activity_id as local_activity_id,
          a.id,
          a.analytic_id as activity_analytic_id,
          a.hour_entry_type,
          COALESCE(a.enable_travel_allowance, FALSE) AS enable_travel_allowance
        FROM activity_ebrigade_name_mappings nam
        LEFT JOIN activities a ON nam.activity_id = a.id
      `)
      mappings = mappingsResult.rows || []
      console.log('[activities] Loaded name-based mappings:', mappings.length, 'patterns:', mappings.map(m => m.ebrigade_analytic_name))
    } catch (mappingError) {
      console.warn('[activities] Could not load mappings:', mappingError.message)
      // Continue without mappings
    }

    const userResult = await pool.query('SELECT id, liaison_ebrigade_id FROM users WHERE LOWER(TRIM(email)) = LOWER(TRIM($1))', [email])
    const user = userResult.rows?.[0]

    console.log('[activities] User query result:', userResult.rows)
    
    if (!user) return res.status(404).json({ error: 'User not found', email })
    if (!user.liaison_ebrigade_id) {
      console.log('[activities] User has no liaison_ebrigade_id:', email)
      return res.status(200).json({ activities: [], debug: 'No liaison_ebrigade_id for user', email, user })
    }

    console.log('[activities] User found:', email, 'liaison_ebrigade_id:', user.liaison_ebrigade_id)

    const baseUrl = process.env.EBRIGADE_URL.replace(/\/$/, '')
    console.log('[activities] Calling eBrigade API at:', baseUrl)
    
    const response = await fetch(`${baseUrl}/api/export/participation.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: process.env.EBRIGADE_TOKEN,
        dDebut: '2024-01-01',
        dFin: '2026-12-31'
      })
    })

    console.log('[activities] eBrigade response status:', response.status, response.ok)

    if (!response.ok) {
      const errorText = await response.text()
      console.log('[activities] eBrigade error response:', errorText)
      return res.status(200).json({ activities: [], debug: 'eBrigade API error', status: response.status })
    }

    const text = await response.text()
    console.log('[activities] eBrigade response length:', text.length)
    
    let data
    try {
      data = JSON.parse(text)
    } catch (e) {
      console.error('[activities] Failed to parse eBrigade response:', e.message)
      return res.status(200).json({ activities: [], debug: 'Failed to parse eBrigade response' })
    }
    
    const allParticipations = Array.isArray(data) ? data : data.data || data.participations || []
    console.log('[activities] Parsed participations - type:', typeof data, 'is array:', Array.isArray(data), 'length:', allParticipations.length)
    
    console.log('[activities] Total participations from eBrigade:', allParticipations.length)
    console.log('[activities] Looking for P_ID:', user.liaison_ebrigade_id)
    
    // Show first few P_IDs for debugging
    if (allParticipations.length > 0) {
      console.log('[activities] Sample P_IDs:', allParticipations.slice(0, 5).map(p => p.P_ID))
    }

    const userParticipations = allParticipations.filter(p => p.P_ID?.toString() === user.liaison_ebrigade_id.toString())
    console.log('[activities] Filtering participations:')
    console.log('  - Looking for P_ID:', user.liaison_ebrigade_id, '(type:', typeof user.liaison_ebrigade_id, ')')
    console.log('  - Available P_IDs:', allParticipations.slice(0, 10).map(p => ({ P_ID: p.P_ID, type: typeof p.P_ID })))
    console.log('  - Matches found:', userParticipations.length)
    // Only show participations from system start date onwards.
    // Keep records if the date cannot be parsed, to avoid hiding valid cards.
    const systemStartDate = parseEbrigadeDate(process.env.MANUAL_ENTRY_MIN_DATE || '2026-04-01') || new Date('2026-04-01T00:00:00Z')
    const userParticipationsInRange = userParticipations.filter(p => {
      if (!p.EH_DATE_DEBUT) return true
      const participationDate = parseEbrigadeDate(p.EH_DATE_DEBUT)
      if (!participationDate) {
        console.warn('[activities] Could not parse participation date, keeping row:', p.EH_DATE_DEBUT)
        return true
      }
      return participationDate >= systemStartDate
    })

    const activities = userParticipationsInRange.map(p => {
      // Extract prefix from eBrigade analytic name (before ' - ' or ' | ')
      const extractPrefix = (name) => {
        const match = name.match(/^([^-|]+?)(?:\s*[-|])/)
        return match ? match[1].trim() : name
      }
      
      const analyticsPrefix = extractPrefix(p.E_LIBELLE)
      // Look up mapping for this eBrigade analytic prefix
      let mapping = mappings.find(m => m.ebrigade_analytic_name === analyticsPrefix)
      
      // Fallback: if exact match fails, try partial match
      if (!mapping && analyticsPrefix) {
        console.log('[activities] Exact mapping failed for:', analyticsPrefix, 'trying partial match')
        mapping = mappings.find(m => m.ebrigade_analytic_name && m.ebrigade_analytic_name.includes(analyticsPrefix.substring(0, 10)))
      }
      
      // Log for debugging
      if (!mapping) {
        console.warn('[activities] No mapping found for:', analyticsPrefix, 'E_CODE:', p.E_CODE, 'E_LIBELLE:', p.E_LIBELLE)
        console.warn('[activities] Available mappings:', mappings.map(m => m.ebrigade_analytic_name).slice(0, 5))
      }
      
        const slotDate = formatIsoDate(p.EH_DATE_DEBUT)
        const slotStart = String(p.EH_DEBUT || '').slice(0, 5)
        const slotEnd = String(p.EH_FIN || '').slice(0, 5)
        return {
        id: `ebrig_${user.liaison_ebrigade_id}_${p.E_CODE}_${slotDate}_${slotStart}_${slotEnd}`,
        date: slotDate,
        startTime: p.EH_DEBUT,
        endTime: p.EH_FIN,
        duration: resolveDurationHours(p.EP_DUREE, p.EH_DEBUT, p.EH_FIN),
        analytic_code: p.E_CODE,  // Always eBrigade code
        analytic_name: p.E_LIBELLE,  // Always display full eBrigade name to user
        analytic_id: mapping?.activity_analytic_id || null,  // ID from analytics table (3,4,5,6,7) - NOT activity id
        activity: p.E_LIBELLE,
        pay_type: p.TE_LIBELLE || 'Garde',
        hour_entry_type: mapping?.hour_entry_type || null,  // Configured layout override from activity
        enable_travel_allowance: !!mapping?.enable_travel_allowance,
        status: 'À saisir',
        isActivity: true,
        ebrigade_analytic_name: p.E_LIBELLE,
        ebrigade_activity_name: p.E_LIBELLE,  // IMPORTANT: composant PrestationsTable cherche ce champ!
        ebrigade_activity_code: p.E_CODE,  // Send code too for fallback
        _mapping: mapping,  // Keep mapping for DB filtering and tariff lookup
        _mapped_activity_id: mapping?.local_activity_id  // Local activity id for tariff lookup
      }
    })

    // Filter out activities that already have a prestation in the database
    const activitiesWithoutPrestations = []
    for (const activity of activities) {
      try {
        // Check if a prestation exists for this activity
        let existingPrestationResult = null
        
        if (activity.analytic_code) {
          // Une activité eBrigade n'est masquée que par une prestation du MÊME code.
          // Deux activités le même jour (garde + permanence) partagent souvent l'analytic_id :
          // ce n'est pas un doublon.
          existingPrestationResult = await pool.query(
            `SELECT id, ebrigade_start_time FROM prestations
             WHERE user_id = $1
             AND date = $2
             AND ebrigade_activity_code = $3
             AND COALESCE(status, '') != 'Annulé'`,
            [user.id, activity.date, activity.analytic_code]
          )
          const wantedStart = String(activity.startTime || '').slice(0, 5)
          const rows = existingPrestationResult.rows || []
          const covers = rows.some((row) => {
            const savedStart = String(row.ebrigade_start_time || '').slice(0, 5)
            if (wantedStart && savedStart) return savedStart === wantedStart
            return true
          })
          if (!covers) existingPrestationResult = { rows: [] }
        } else if (activity.analytic_id) {
          // Strategy 2: No E_CODE available — match by analytic_id only
          existingPrestationResult = await pool.query(
            `SELECT id FROM prestations
             WHERE user_id = $1
             AND date = $2
             AND analytic_id = $3
             AND COALESCE(status, '') != 'Annulé'
             LIMIT 1`,
            [user.id, activity.date, activity.analytic_id]
          )
        } else {
          // Strategy 3: No E_CODE, no analytic_id — search by ebrigade_activity_code or name
          existingPrestationResult = await pool.query(
            `SELECT id FROM prestations p
             WHERE p.user_id = $1
             AND p.date = $2
             AND (p.ebrigade_activity_code = $3 OR p.ebrigade_activity_name = $4)
             AND COALESCE(p.status, '') != 'Annulé'
             LIMIT 1`,
            [user.id, activity.date, activity.analytic_code, activity.activity]
          )
        }
        
        const hasPrestation = existingPrestationResult.rows && existingPrestationResult.rows.length > 0
        
        if (!hasPrestation) {
          // Remove the temporary mapping field before returning
          const { _mapping, ...cleanActivity } = activity
          activitiesWithoutPrestations.push(cleanActivity)
        } else {
          console.log('[activities] Skipping activity (prestation exists):', activity.date, activity.analytic_code)
        }
      } catch (filterErr) {
        console.warn('[activities] Error filtering activity:', filterErr.message, 'analytic_id:', activity.analytic_id, 'analytic_code:', activity.analytic_code, 'activity:', activity.activity)
        // Include activity on error (fail open)
        const { _mapping, ...cleanActivity } = activity
        activitiesWithoutPrestations.push(cleanActivity)
      }
    }

    return res.status(200).json({ activities: activitiesWithoutPrestations })
  } catch (err) {
    console.error('[activities]', err)
    return res.status(200).json({ activities: [], error: err.message })
  }
}
