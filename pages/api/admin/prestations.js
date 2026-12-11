const { getPool } = require('../../../services/db')
const { sendStatusChangeEmail, buildStatusEmailAmountFieldsAsync } = require('../../../services/emailService')
const { requireAuth, hasAdminRole } = require('../../../services/apiAuth')

const USER_EDITABLE_STATUSES = new Set([
  'À saisir',
  "En attente d'approbation",
  "En attente d'envoie",
])

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '25mb',
    },
  },
}

export default async function handler(req, res) {
  const pool = getPool()
  
  try {
    if (req.method === 'GET') {
      try {
        const { user_email, date, analytic_code } = req.query || {}
        let q, rows
        if (user_email || date) {
          // Filtered lookup: used by openEdit to find existing same-day prestations
          let whereClauses = []
          let params = []
          let pi = 1
          if (user_email) {
            whereClauses.push(`LOWER(u.email) = LOWER($${pi++})`)
            params.push(user_email)
          }
          if (date) {
            whereClauses.push(`p.date = $${pi++}`)
            params.push(date)
          }
          if (analytic_code) {
            whereClauses.push(`(an.code = $${pi++} OR p.ebrigade_activity_code = $${pi++})`)
            params.push(analytic_code, analytic_code)
            pi++ // already incremented twice above, but pi is local so OK
          }
          const where = whereClauses.length ? 'WHERE ' + whereClauses.join(' AND ') : ''
          q = await pool.query(
            `SELECT p.*, u.email AS user_email, u.first_name AS user_firstname, u.last_name AS user_lastname, u.role AS user_role, an.name AS analytic_name, an.code AS analytic_code,
             (SELECT string_agg(r.code, ',') FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = u.id) AS role_codes,
             p.validated_at, p.validated_by_id, p.validated_by_email,
             vuser.first_name AS validated_by_first_name, vuser.last_name AS validated_by_last_name
             FROM prestations p
             LEFT JOIN users u ON p.user_id = u.id
             LEFT JOIN analytics an ON p.analytic_id = an.id
             LEFT JOIN users vuser ON p.validated_by_id = vuser.id
             ${where}
             ORDER BY p.date DESC, p.id DESC`,
            params
          )
          rows = (q && q.rows) ? q.rows : []
          return res.status(200).json({ prestations: rows, items: rows })
        }
        q = await pool.query(
          `SELECT p.*, u.email AS user_email, u.first_name AS user_firstname, u.last_name AS user_lastname, u.role AS user_role, an.name AS analytic_name, an.code AS analytic_code,
           (SELECT string_agg(r.code, ',') FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = u.id) AS role_codes,
           p.validated_at, p.validated_by_id, p.validated_by_email,
           vuser.first_name AS validated_by_first_name, vuser.last_name AS validated_by_last_name
           FROM prestations p
           LEFT JOIN users u ON p.user_id = u.id
           LEFT JOIN analytics an ON p.analytic_id = an.id
           LEFT JOIN users vuser ON p.validated_by_id = vuser.id
           ORDER BY p.date DESC, p.id DESC`
        )
        rows = (q && q.rows) ? q.rows : []
        return res.status(200).json({ items: rows })
      } catch (e) {
        console.warn('prestations query error', e && e.message)
        return res.status(200).json({ items: [], prestations: [] })
      }
    }

    if (req.method === 'POST') {
      const authUser = requireAuth(req, res)
      if (!authUser) return
      const isAdmin = hasAdminRole(authUser.roles)

      // Log incoming payload for debugging eBrigade saves (temporary)
      try{
        console.log('[admin/prestations] POST payload keys:', Object.keys(req.body || {}))
        // avoid logging full PII; show specific eBrigade keys presence
        console.log('[admin/prestations] ebrigade keys:', {
          ebrigade_id: !!req.body?.ebrigade_id,
          ebrigade_activity_code: !!req.body?.ebrigade_activity_code,
          ebrigade_activity_type: !!req.body?.ebrigade_activity_type
        })
      }catch(e){/* ignore */}
      const {
        user_email,
        email,
        analytic_id,
        analytic_name,
        date,
        pay_type,
        hours_actual,
        garde_hours,
        sortie_hours,
        overtime_hours,
        remuneration_infi,
        remuneration_med,
        comments,
        expense_amount,
        expense_comment,
        proof_image,
        expenses_json,
        status,
        travel_allowance,
        // eBrigade data
        ebrigade_id,
        ebrigade_personnel_id,
        ebrigade_personnel_name,
        ebrigade_activity_code,
        ebrigade_activity_name,
        ebrigade_activity_type,
        ebrigade_duration_hours,
        ebrigade_start_time,
        ebrigade_end_time
      } = req.body || {}

      const userEmail = user_email || email
      if (!userEmail) {
        return res.status(400).json({ error: 'user_email required' })
      }

      if (!isAdmin && String(authUser.email || '').toLowerCase() !== String(userEmail).toLowerCase()) {
        return res.status(403).json({ error: 'forbidden', message: 'Email utilisateur invalide pour cette session.' })
      }

      // Pharmacien entries bypass approval workflow — force Validé regardless of submitted status
      const effectiveStatus = (pay_type || '').toLowerCase().includes('pharmacien') ? 'Validé' : status

      // Prevent submitting a prestation for a future date
      if (date) {
        const today = new Date()
        today.setHours(0, 0, 0, 0)
        const prestDate = new Date(date)
        prestDate.setHours(0, 0, 0, 0)
        if (prestDate > today) {
          return res.status(400).json({ error: 'Impossible de soumettre une demande pour une prestation dont la date n\'a pas encore eu lieu.' })
        }
      }

      // Block user hour encoding after 72h (applies to prestations from 2026-05-01)
      // Displayed deadline to user is 48h (buffer of 1 day before actual block)
      // Admins can bypass this with is_admin_override: true
      const { is_admin_override } = req.body || {}
      if (date && !is_admin_override) {
        const prestDateDeadline = new Date(date)
        prestDateDeadline.setHours(0, 0, 0, 0)
        if (prestDateDeadline >= new Date('2026-05-01')) {
          const hoursElapsed = (Date.now() - prestDateDeadline.getTime()) / (1000 * 60 * 60)
          if (hoursElapsed >= 72) {
            const deadlineDate = new Date(prestDateDeadline.getTime() + 48 * 3600 * 1000)
            const deadlineStr = deadlineDate.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + ' à ' + deadlineDate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
            const prestStr = prestDateDeadline.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
            return res.status(403).json({
              error: `Délai dépassé`,
              detail: `Le délai pour encoder les heures de la prestation du ${prestStr} était le ${deadlineStr} (48h après la prestation).\n\nLa saisie en ligne n’est plus possible. Contactez le support pour un encodage manuel, en indiquant vos heures réelles de prestation ou de sortie.`,
              code: 'DEADLINE_EXCEEDED'
            })
          }
        }
      }

      // Find user by email
      const q1 = await pool.query(
        'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
        [userEmail.toLowerCase()]
      )
      const users = (q1 && q1.rows) ? q1.rows : []
      if (!users || users.length === 0) {
        return res.status(404).json({ error: 'User not found' })
      }

      const userId = users[0].id
      if (!isAdmin && String(userId) !== String(authUser.id)) {
        return res.status(403).json({ error: 'forbidden', message: 'Compte utilisateur invalide pour cette session.' })
      }

      // Ensure sortie rate columns exist
      try {
        await pool.query("ALTER TABLE prestations ADD COLUMN IF NOT EXISTS remuneration_sortie_infi NUMERIC(8,2) DEFAULT NULL")
      } catch(e) {}
      try {
        await pool.query("ALTER TABLE prestations ADD COLUMN IF NOT EXISTS remuneration_sortie_med NUMERIC(8,2) DEFAULT NULL")
      } catch(e) {}
      // Ensure expenses_json column exists
      try {
        await pool.query("ALTER TABLE prestations ADD COLUMN IF NOT EXISTS expenses_json TEXT DEFAULT NULL")
      } catch(e) {}

      // Find local analytique_id and calculate tariffs from eBrigade mappings
      // IMPORTANT: Use analytic_id from request if provided (it comes from /api/activities with correct mapping)
      let resolvedAnalyticId = analytic_id || null
      console.log('[prestations POST] Initial resolvedAnalyticId from request:', resolvedAnalyticId)
      
      let calculatedRemuneInfi = remuneration_infi || null
      let calculatedRemuneMed = remuneration_med || null
      let calculatedRemuneSortieInfi = null
      let calculatedRemuneSortieMed = null

      if (ebrigade_activity_name || ebrigade_activity_code) {
        try {
          // Log debugging info
          console.log('[prestations POST] eBrigade lookup:')
          console.log('  ebrigade_activity_name:', ebrigade_activity_name)
          console.log('  ebrigade_activity_code:', ebrigade_activity_code)
          console.log('  pay_type:', pay_type)
          
          // Extract prefix from eBrigade name (before ' - ' or ' | ')
          const extractPrefix = (name) => {
            if (!name) return null
            const match = name.match(/^([^-|]+?)(?:\s*[-|])/)
            return match ? match[1].trim() : name
          }
          
          const namePrefix = extractPrefix(ebrigade_activity_name)
          console.log('[prestations POST]   Extracted prefix:', namePrefix)
          
          // 1. Find activity via eBrigade NAME mapping (EXACT pattern match on activity name)
          let mappings = []
          let matchedPattern = null
          if (namePrefix) {
            const mappingData = await pool.query(
              `SELECT nm.activity_id, nm.ebrigade_analytic_name_pattern FROM activity_ebrigade_name_mappings nm
               WHERE nm.ebrigade_analytic_name_pattern = $1
               LIMIT 1`,
              [namePrefix]
            )
            mappings = (mappingData && mappingData.rows) ? mappingData.rows : []
            if (mappings.length > 0) {
              matchedPattern = mappings[0].ebrigade_analytic_name_pattern
              console.log('[prestations POST]   ✓ Pattern matched:', matchedPattern, '→ activity_id:', mappings[0].activity_id)
            } else {
              console.log('[prestations POST]   ✗ No exact pattern match for:', namePrefix)
            }
          }
          // Fallback: try old code-based mapping
          if (mappings.length === 0 && ebrigade_activity_code) {
            console.log('[prestations POST]   ⚠️ No name pattern match, trying fallback with code:', ebrigade_activity_code)
            const mappingData2 = await pool.query(
              `SELECT aem.activity_id FROM activity_ebrigade_mappings aem
               WHERE aem.ebrigade_analytic_name = $1 LIMIT 1`,
              [ebrigade_activity_code]
            )
            mappings = (mappingData2 && mappingData2.rows) ? mappingData2.rows : []
            console.log('[prestations POST]   Fallback result:', mappings.length ? `activity_id: ${mappings[0].activity_id}` : 'No match')
          }

          if (mappings && mappings.length > 0) {
            const activityId = mappings[0].activity_id
            
            // 2. Fetch activity + analytic info + detailed tariffs using EXACT PATTERN MATCH
            // This ensures we get the correct activity when multiple exist with same activity_id
            let activityData
            if (matchedPattern) {
              // Use the exact matched pattern for precise lookup
              activityData = await pool.query(
                `SELECT act.id, act.remuneration_infi, act.remuneration_med, act.remuneration_sortie_infi, act.remuneration_sortie_med, act.pay_type, act.analytic_id
                 FROM activities act
                 INNER JOIN activity_ebrigade_name_mappings nm ON act.id = nm.activity_id
                 WHERE nm.activity_id = $1 AND nm.ebrigade_analytic_name_pattern = $2
                 ORDER BY act.date DESC LIMIT 1`,
                [activityId, matchedPattern]
              )
            } else {
              // Fallback to pay_type matching if pattern not available
              activityData = await pool.query(
                `SELECT act.id, act.remuneration_infi, act.remuneration_med, act.remuneration_sortie_infi, act.remuneration_sortie_med, act.pay_type, act.analytic_id
                 FROM activities act
                 WHERE act.id = $1 AND LOWER(act.pay_type) LIKE LOWER($2)
                 ORDER BY act.date DESC LIMIT 1`,
                [activityId, `%${pay_type || ''}%`]
              )
            }
            const activities = (activityData && activityData.rows) ? activityData.rows : []

            if (activities && activities.length > 0) {
              const activity = activities[0]
              console.log('[prestations POST]   ✓ Selected activity:', {
                id: activity.id,
                pay_type: activity.pay_type,
                analytic_id: activity.analytic_id,
                remuneration_infi: activity.remuneration_infi,
                remuneration_med: activity.remuneration_med
              })
              // IMPORTANT: Only use activity.analytic_id as FALLBACK if not already provided in request
              // The analytic_id from API response is the source of truth for the correct local analytics
              if (!resolvedAnalyticId && activity.analytic_id) {
                resolvedAnalyticId = activity.analytic_id
                console.log('[prestations POST]   → Using fallback analytic_id from activity:', resolvedAnalyticId)
              } else if (resolvedAnalyticId && activity.analytic_id && resolvedAnalyticId !== activity.analytic_id) {
                console.log('[prestations POST]   ⚠️ NOTE: Request has analytic_id=' + resolvedAnalyticId + ', activity query returned=' + activity.analytic_id + ' → KEEPING request value')
              }
              // Store DETAILED sortie rates if available
              calculatedRemuneSortieInfi = activity.remuneration_sortie_infi || null
              calculatedRemuneSortieMed = activity.remuneration_sortie_med || null

              // Calculate TOTAL amounts (not hourly rates)
              // Formula: (garde_hours × garde_rate) + (sortie_hours × sortie_rate)
              const gH = Number(garde_hours || 0)
              const sH = Number(sortie_hours || 0)
              const oH = Number(overtime_hours || 0)
              const totalH = Number(hours_actual || 0) || (gH + sH)

              const rateGardeInfi = Number(activity.remuneration_infi || 0)
              const rateGardeMed = Number(activity.remuneration_med || 0)
              const rateSortieInfi = Number(activity.remuneration_sortie_infi || rateGardeInfi)
              const rateSortieMed = Number(activity.remuneration_sortie_med || rateGardeMed)

              if (gH > 0 || sH > 0) {
                // Garde + Sortie breakdown
                // If garde_hours=0, overtime is excess sortie → use sortie rate
                const otRateInfi = gH === 0 ? rateSortieInfi : rateGardeInfi
                const otRateMed = gH === 0 ? rateSortieMed : rateGardeMed
                if (rateGardeInfi > 0) calculatedRemuneInfi = (gH * rateGardeInfi) + (sH * rateSortieInfi) + (oH * otRateInfi)
                if (rateGardeMed > 0) calculatedRemuneMed = (gH * rateGardeMed) + (sH * rateSortieMed) + (oH * otRateMed)
              } else if (totalH > 0) {
                // Simple: base hours × rate only — overtime shown as separate line in PDF
                if (rateGardeInfi > 0) calculatedRemuneInfi = totalH * rateGardeInfi
                if (rateGardeMed > 0) calculatedRemuneMed = totalH * rateGardeMed
              } else {
                // No hours info, store hourly rates as fallback
                calculatedRemuneInfi = activity.remuneration_infi || calculatedRemuneInfi
                calculatedRemuneMed = activity.remuneration_med || calculatedRemuneMed
              }
            }
          }
        } catch (e) {
          console.warn('[prestations] activity/tariff lookup error:', e && e.message)
          // Continue even if lookup fails
        }
      }

      // Compute expense total from expenses_json if provided
      let finalExpenseAmount = expense_amount || null
      let finalExpenseComment = expense_comment || null
      let finalProofImage = proof_image || null
      let finalExpensesJson = expenses_json || null
      if (expenses_json) {
        try {
          const arr = typeof expenses_json === 'string' ? JSON.parse(expenses_json) : expenses_json
          if (Array.isArray(arr) && arr.length > 0) {
            const valid = arr.filter(e => Number(e.amount || 0) > 0)
            finalExpenseAmount = valid.reduce((s, e) => s + Number(e.amount || 0), 0) || null
            finalExpenseComment = valid.map(e => e.comment).filter(Boolean).join('; ') || null
            finalProofImage = (valid[0] && valid[0].proof_image) || null
            finalExpensesJson = JSON.stringify(valid)
          }
        } catch(e) { console.warn('[prestations POST] invalid expenses_json:', e.message) }
      }

      // Duplicate guard: reject if a prestation already exists for same user+date+activity
      // (any status except Annulé — including Envoyé/Facturé/Payé)
      if (ebrigade_activity_code || resolvedAnalyticId) {
        try {
          let dupResult
          if (ebrigade_activity_code) {
            dupResult = await pool.query(
              `SELECT id, status, ebrigade_start_time FROM prestations WHERE user_id = $1 AND date = $2 AND ebrigade_activity_code = $3 AND COALESCE(status, '') != 'Annulé'`,
              [userId, date || null, ebrigade_activity_code]
            )
            const wanted = String(ebrigade_start_time || '').slice(0, 5)
            const candidates = dupResult.rows || []
            const sameSlot = candidates.find((row) => {
              const saved = String(row.ebrigade_start_time || '').slice(0, 5)
              if (wanted && saved) return saved === wanted
              return !wanted && !saved
            })
            const legacySingle = !sameSlot && wanted && candidates.length === 1 && !String(candidates[0].ebrigade_start_time || '').trim()
              ? candidates[0]
              : null
            dupResult = { rows: sameSlot ? [sameSlot] : (legacySingle ? [legacySingle] : []) }
          } else {
            dupResult = await pool.query(
              `SELECT id FROM prestations WHERE user_id = $1 AND date = $2 AND analytic_id = $3 AND COALESCE(status, '') != 'Annulé' LIMIT 1`,
              [userId, date || null, resolvedAnalyticId]
            )
          }
          if (dupResult.rows && dupResult.rows.length > 0) {
            const existingId = dupResult.rows[0].id
            const existingStatusRes = await pool.query('SELECT status FROM prestations WHERE id = $1', [existingId])
            const existingStatus = existingStatusRes.rows?.[0]?.status
            if (USER_EDITABLE_STATUSES.has(existingStatus)) {
              await pool.query(
                `UPDATE prestations SET
                  analytic_id = COALESCE($1, analytic_id),
                  date = COALESCE($2, date),
                  pay_type = COALESCE($3, pay_type),
                  hours_actual = $4,
                  garde_hours = $5,
                  sortie_hours = $6,
                  overtime_hours = $7,
                  remuneration_infi = $8,
                  remuneration_med = $9,
                  remuneration_sortie_infi = $10,
                  remuneration_sortie_med = $11,
                  comments = $12,
                  expense_amount = $13,
                  expense_comment = $14,
                  proof_image = $15,
                  expenses_json = $16,
                  status = COALESCE($17, status),
                  travel_allowance = COALESCE($18, travel_allowance),
                  ebrigade_id = COALESCE($19, ebrigade_id),
                  ebrigade_personnel_id = COALESCE($20, ebrigade_personnel_id),
                  ebrigade_personnel_name = COALESCE($21, ebrigade_personnel_name),
                  ebrigade_activity_code = COALESCE($22, ebrigade_activity_code),
                  ebrigade_activity_name = COALESCE($23, ebrigade_activity_name),
                  ebrigade_activity_type = COALESCE($24, ebrigade_activity_type),
                  ebrigade_duration_hours = COALESCE($25, ebrigade_duration_hours),
                  ebrigade_start_time = COALESCE($26, ebrigade_start_time),
                  ebrigade_end_time = COALESCE($27, ebrigade_end_time),
                  updated_at = NOW()
                WHERE id = $28`,
                [
                  resolvedAnalyticId,
                  date || null,
                  pay_type || null,
                  hours_actual || null,
                  garde_hours || null,
                  sortie_hours || null,
                  overtime_hours || null,
                  calculatedRemuneInfi,
                  calculatedRemuneMed,
                  calculatedRemuneSortieInfi,
                  calculatedRemuneSortieMed,
                  comments || null,
                  finalExpenseAmount,
                  finalExpenseComment,
                  finalProofImage,
                  finalExpensesJson,
                  effectiveStatus || existingStatus,
                  travel_allowance || null,
                  ebrigade_id || null,
                  ebrigade_personnel_id || null,
                  ebrigade_personnel_name || null,
                  ebrigade_activity_code || null,
                  ebrigade_activity_name || analytic_name || null,
                  ebrigade_activity_type || null,
                  ebrigade_duration_hours || null,
                  ebrigade_start_time || null,
                  ebrigade_end_time || null,
                  existingId,
                ]
              )
              const qExisting = await pool.query(
                `SELECT p.*, u.email AS user_email, u.first_name AS user_firstname, u.last_name AS user_lastname, an.name AS analytic_name, an.code AS analytic_code
                 FROM prestations p
                 LEFT JOIN users u ON p.user_id = u.id
                 LEFT JOIN analytics an ON p.analytic_id = an.id
                 WHERE p.id = $1`,
                [existingId]
              )
              const existingRow = qExisting.rows?.[0]
              if (existingRow) {
                return res.status(200).json(existingRow)
              }
            }
            return res.status(409).json({ error: 'Une prestation existe déjà pour cette date et cette activité', existing_id: existingId })
          }
        } catch (dupErr) {
          console.warn('[prestations POST] duplicate check error:', dupErr.message)
          // Continue on error — do not block the save
        }
      }

      // Insert new prestation with eBrigade data
      const q2 = await pool.query(
        `INSERT INTO prestations (
          user_id, analytic_id, date, pay_type,
          hours_actual, garde_hours, sortie_hours, overtime_hours,
          remuneration_infi, remuneration_med, remuneration_sortie_infi, remuneration_sortie_med,
          comments, expense_amount, expense_comment, proof_image, expenses_json,
          status, created_at, updated_at, travel_allowance,
          ebrigade_id, ebrigade_personnel_id, ebrigade_personnel_name, ebrigade_activity_code,
          ebrigade_activity_name, ebrigade_activity_type, ebrigade_duration_hours,
          ebrigade_start_time, ebrigade_end_time
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, NOW(), NOW(), $19, $20, $21, $22, $23, $24, $25, $26, $27, $28) 
        RETURNING *`,
        [
          userId,
          resolvedAnalyticId,
          date || null,
          pay_type || null,
          hours_actual || null,
          garde_hours || null,
          sortie_hours || null,
          overtime_hours || null,
          calculatedRemuneInfi,
          calculatedRemuneMed,
          calculatedRemuneSortieInfi,
          calculatedRemuneSortieMed,
          comments || null,
          finalExpenseAmount,
          finalExpenseComment,
          finalProofImage,
          finalExpensesJson,
          effectiveStatus || 'À saisir',
          travel_allowance || null,
          ebrigade_id || null,
          ebrigade_personnel_id || null,
          ebrigade_personnel_name || null,
          ebrigade_activity_code || null,
          ebrigade_activity_name || analytic_name || null,
          ebrigade_activity_type || null,
          ebrigade_duration_hours || null,
          ebrigade_start_time || null,
          ebrigade_end_time || null
        ]
      )

      const resultRows = (q2 && q2.rows) ? q2.rows : []
      const newRow = resultRows[0] || null

      if (!newRow) {
        return res.status(500).json({ error: 'Failed to insert prestation' })
      }
      
      // Fetch the complete prestation data WITH user and analytics JOIN
      const q3 = await pool.query(
        `SELECT p.*, u.email AS user_email, u.first_name AS user_firstname, u.last_name AS user_lastname, an.name AS analytic_name, an.code AS analytic_code
         FROM prestations p
         LEFT JOIN users u ON p.user_id = u.id
         LEFT JOIN analytics an ON p.analytic_id = an.id
         WHERE p.id = $1`,
        [newRow.id]
      )
      const completeRows = (q3 && q3.rows) ? q3.rows : []
      const completeRow = completeRows[0] || newRow
      
      return res.status(201).json(completeRow)
    }

    if (req.method === 'PATCH') {
      // Log incoming payload keys for debugging
      try{ console.log('[admin/prestations] PATCH payload keys:', Object.keys(req.body || {})) }catch(e){}
      const { id } = req.query
      const { pay_type, hours_actual, garde_hours, sortie_hours, overtime_hours, remuneration_infi, remuneration_med, comments, expense_amount, expense_comment, proof_image, expenses_json: patchExpensesJson, analytic_id, analytic_name, status, ebrigade_id, ebrigade_personnel_id, ebrigade_personnel_name, ebrigade_activity_code, ebrigade_activity_name, ebrigade_activity_type, ebrigade_duration_hours, ebrigade_start_time, ebrigade_end_time, validated_by_id, validated_by_email } = req.body || {}

      // Resolve validator ID: use provided ID, or look up by email as fallback
      let validaterId = validated_by_id ? Number(validated_by_id) : null
      if (!validaterId && validated_by_email && status === "Envoyé à la facturation") {
        try {
          const vq = await pool.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [validated_by_email])
          const vrows = (vq && vq.rows) ? vq.rows : []
          if (vrows.length > 0) validaterId = vrows[0].id
        } catch (e) { console.warn('validator lookup failed:', e.message) }
      }
      console.log('[PATCH] validaterId resolved:', validaterId, '(from', validated_by_id ? 'id' : 'email', ')')

      // Guard: prevent reverting a prestation that's already been sent to facturation or marked Facturé
      if (status) {
        try {
          const currentRow = await pool.query('SELECT status FROM prestations WHERE id = $1', [id])
          const currentStatus = currentRow.rows[0]?.status
          if (currentStatus === 'Facturé') {
            return res.status(409).json({ error: 'Cette prestation est déjà facturée et ne peut plus être modifiée.' })
          }
          if (currentStatus === 'Envoyé à la facturation' && status !== 'Facturé' && status !== 'Annulé') {
            return res.status(409).json({ error: 'Cette prestation a déjà été envoyée à la facturation et ne peut plus être modifiée.' })
          }
        } catch(e) { console.warn('[PATCH] status guard check failed:', e.message) }
      }

      // Compute expense fields from expenses_json if provided
      let patchFinalExpenseAmount = expense_amount
      let patchFinalExpenseComment = expense_comment
      let patchFinalProofImage = proof_image
      let patchFinalExpensesJson = patchExpensesJson
      if (patchExpensesJson !== undefined) {
        try {
          const arr = typeof patchExpensesJson === 'string' ? JSON.parse(patchExpensesJson) : patchExpensesJson
          if (Array.isArray(arr)) {
            const valid = arr.filter(e => Number(e.amount || 0) > 0)
            patchFinalExpenseAmount = valid.length > 0 ? valid.reduce((s, e) => s + Number(e.amount || 0), 0) : null
            patchFinalExpenseComment = valid.map(e => e.comment).filter(Boolean).join('; ') || null
            patchFinalProofImage = (valid[0] && valid[0].proof_image) || null
            patchFinalExpensesJson = JSON.stringify(valid)
          }
        } catch(e) { console.warn('[prestations PATCH] invalid expenses_json:', e.message) }
      }

      // Ensure expenses_json column exists
      try {
        await pool.query("ALTER TABLE prestations ADD COLUMN IF NOT EXISTS expenses_json TEXT DEFAULT NULL")
      } catch(e) {}

      const q = await pool.query(
        `UPDATE prestations SET
           pay_type = COALESCE($1, pay_type),
           hours_actual = COALESCE($2::numeric, hours_actual),
           garde_hours = COALESCE($3::numeric, garde_hours),
           sortie_hours = COALESCE($4::numeric, sortie_hours),
           overtime_hours = COALESCE($5::numeric, overtime_hours),
           remuneration_infi = COALESCE($6::numeric, remuneration_infi),
           remuneration_med = COALESCE($7::numeric, remuneration_med),
           comments = COALESCE($8, comments),
           expense_amount = COALESCE($9::numeric, expense_amount),
           expense_comment = COALESCE($10, expense_comment),
           proof_image = COALESCE($11, proof_image),
           analytic_id = COALESCE($12, analytic_id),
           status = COALESCE($13, status),
           validated_by_id = CASE WHEN $24::bigint IS NOT NULL THEN $24 WHEN $13 IS NOT NULL AND $13 <> 'Envoyé à la facturation' THEN NULL ELSE validated_by_id END,
           validated_at = CASE WHEN $24::bigint IS NOT NULL THEN NOW() WHEN $13 IS NOT NULL AND $13 <> 'Envoyé à la facturation' THEN NULL ELSE validated_at END,
           ebrigade_id = COALESCE($15, ebrigade_id),
           ebrigade_personnel_id = COALESCE($16, ebrigade_personnel_id),
           ebrigade_personnel_name = COALESCE($17, ebrigade_personnel_name),
           ebrigade_activity_code = COALESCE($18, ebrigade_activity_code),
           ebrigade_activity_name = COALESCE($19, ebrigade_activity_name),
           ebrigade_activity_type = COALESCE($20, ebrigade_activity_type),
           ebrigade_duration_hours = COALESCE($21::numeric, ebrigade_duration_hours),
           ebrigade_start_time = COALESCE($22, ebrigade_start_time),
           ebrigade_end_time = COALESCE($23, ebrigade_end_time),
           expenses_json = COALESCE($25, expenses_json),
           travel_allowance = COALESCE($26::numeric, travel_allowance),
           updated_at = NOW()
         WHERE id = $14
         RETURNING *`,
        [pay_type, hours_actual, garde_hours, sortie_hours, overtime_hours, remuneration_infi, remuneration_med, comments, patchFinalExpenseAmount, patchFinalExpenseComment, patchFinalProofImage, analytic_id, status, id, ebrigade_id, ebrigade_personnel_id, ebrigade_personnel_name, ebrigade_activity_code, analytic_name || ebrigade_activity_name, ebrigade_activity_type, ebrigade_duration_hours, ebrigade_start_time, ebrigade_end_time, validaterId, patchFinalExpensesJson, travel_allowance]
      )

      const rows = (q && q.rows) ? q.rows : []
      const updated = rows[0] || null

      if (!updated) {
        return res.status(404).json({ error: 'Prestation not found' })
      }
      
      // Fetch the complete prestation data WITH user and analytics JOIN
      const q2 = await pool.query(
        `SELECT p.*, u.email AS user_email, u.role AS user_role, u.first_name AS user_firstname, u.last_name AS user_lastname, an.name AS analytic_name, an.code AS analytic_code,
         p.validated_at, p.validated_by_id, p.validated_by_email,
         vuser.email AS validated_by_user_email, vuser.first_name AS validated_by_first_name, vuser.last_name AS validated_by_last_name
         FROM prestations p
         LEFT JOIN users u ON p.user_id = u.id
         LEFT JOIN analytics an ON p.analytic_id = an.id
         LEFT JOIN users vuser ON p.validated_by_id = vuser.id
         WHERE p.id = $1`,
        [updated.id]
      )
      const completeRows = (q2 && q2.rows) ? q2.rows : []
      const completeUpdate = completeRows[0] || updated

      // Send status change notification email (fire-and-forget)
      if (req.body && req.body.status && completeUpdate.user_email) {
        // Resolve PDF file path from pdf_url for attachment
        let pdfFilePath = null
        if (req.body.status === 'Facturé' && completeUpdate.pdf_url) {
          try {
            const urlParams = new URL(completeUpdate.pdf_url, 'http://localhost')
            const filename = urlParams.searchParams.get('file')
            if (filename) {
              const path = require('path')
              pdfFilePath = path.join(process.cwd(), 'public', 'exports', filename)
            }
          } catch(e) { /* ignore */ }
        }
        buildStatusEmailAmountFieldsAsync(pool, completeUpdate)
          .then((amountFields) => sendStatusChangeEmail({
            userEmail: completeUpdate.user_email,
            firstName: completeUpdate.user_firstname || '',
            status: req.body.status,
            date: completeUpdate.date,
            analyticName: completeUpdate.analytic_name || completeUpdate.ebrigade_activity_name || '',
            payType: completeUpdate.pay_type || '',
            invoiceNumber: completeUpdate.invoice_number || null,
            refusalReason: req.body.refusalReason || null,
            pdfPath: pdfFilePath,
            ...amountFields,
          }))
          .catch(e => console.warn('[prestations PATCH] status email failed:', e.message))
      }

      return res.status(200).json(completeUpdate)
    }

    res.setHeader('Allow', 'GET,POST,PATCH')
    res.status(405).end('Method Not Allowed')
  } catch (err) {
    console.error('prestations API error', err.message)
    res.status(500).json({ error: err.message || 'internal' })
  }
}
