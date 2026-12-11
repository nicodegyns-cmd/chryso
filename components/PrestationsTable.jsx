import React, { useEffect, useMemo, useState, useImperativeHandle, forwardRef, useRef, useCallback } from 'react'
import { useRouter } from 'next/router'
import { openAuthenticatedUrl } from '../hooks/useAuthenticatedBlobUrl'
import { readProofAsDataUrl } from '../lib/readProofFile'
import { toLocalISODate, dateKey } from '../lib/localDate'
import { splitGardeSortieHours } from '../lib/gardeHours'
import NativeDateRangeField from './NativeDateRangeField'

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

// Parse expenses_json or fall back to legacy expense fields
function parseExpenses(row) {
  if (row && row.expenses_json) {
    try {
      const parsed = typeof row.expenses_json === 'string' ? JSON.parse(row.expenses_json) : row.expenses_json
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    } catch(e) {}
  }
  // Backward compat: build a single-item array from legacy fields
  if (row && (row.expense_amount || row.expense_comment || row.proof_image)) {
    return [{ amount: Number(row.expense_amount || 0), comment: row.expense_comment || '', proof_image: row.proof_image || null }]
  }
  return []
}

/** Fill garde/sortie line amounts + hourly rates so the récap never shows « × 0€ » while the total is correct. */
function enrichConfirmBreakdown(preview) {
  if (!preview) return preview
  const round2 = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100
  const gH = Number(preview.garde_hours || 0)
  const sH = Number(preview.sortie_hours || 0)
  const oH = Number(preview.overtime_hours || 0)
  const hA = Number(preview.hours_actual || 0)
  const hoursBasis = gH || sH || hA || 0

  const detailed = { ...(preview.rates?.detailed || {}) }
  let rateInfi = Number(detailed.garde_infi || detailed.sortie_infi || preview.rates?.infi || 0)
  let rateMed = Number(detailed.garde_med || detailed.sortie_med || preview.rates?.med || 0)

  // Derive hourly rate from the estimated total when detailed rates are missing/zero
  if (hoursBasis > 0) {
    if (!(rateInfi > 0) && Number(preview.estimated_infi) > 0) {
      rateInfi = round2(Number(preview.estimated_infi) / hoursBasis)
    }
    if (!(rateMed > 0) && Number(preview.estimated_med) > 0) {
      rateMed = round2(Number(preview.estimated_med) / hoursBasis)
    }
  }

  if (gH > 0) {
    if (!(Number(detailed.garde_infi) > 0) && rateInfi > 0) detailed.garde_infi = rateInfi
    if (!(Number(detailed.garde_med) > 0) && rateMed > 0) detailed.garde_med = rateMed
  }
  if (sH > 0) {
    if (!(Number(detailed.sortie_infi) > 0) && rateInfi > 0) detailed.sortie_infi = rateInfi
    if (!(Number(detailed.sortie_med) > 0) && rateMed > 0) detailed.sortie_med = rateMed
  }
  // Hours booked as "heures réelles" only → show them as garde line for the récap
  if (gH === 0 && sH === 0 && hA > 0) {
    preview.garde_hours = hA
    if (rateInfi > 0) detailed.garde_infi = rateInfi
    if (rateMed > 0) detailed.garde_med = rateMed
  }

  const gardeH = Number(preview.garde_hours || 0)
  const sortieH = Number(preview.sortie_hours || 0)
  const gInfi = Number(detailed.garde_infi || 0)
  const gMed = Number(detailed.garde_med || 0)
  const sInfi = Number(detailed.sortie_infi || gInfi || 0)
  const sMed = Number(detailed.sortie_med || gMed || 0)

  preview.garde_amount_infi = round2(gardeH * gInfi)
  preview.garde_amount_med = round2(gardeH * gMed)
  preview.sortie_amount_infi = round2(sortieH * sInfi)
  preview.sortie_amount_med = round2(sortieH * sMed)
  preview.overtime_amount_infi = round2(oH * gInfi)
  preview.overtime_amount_med = round2(oH * gMed)

  // If line amounts still don't add up (e.g. only total was known), pin the main line to the estimate
  if (Number(preview.estimated_med) > 0 && preview.garde_amount_med === 0 && gardeH > 0 && gMed > 0) {
    preview.garde_amount_med = round2(preview.estimated_med)
  }
  if (Number(preview.estimated_infi) > 0 && preview.garde_amount_infi === 0 && gardeH > 0 && gInfi > 0) {
    preview.garde_amount_infi = round2(preview.estimated_infi)
  }

  preview.rates = {
    ...(preview.rates || {}),
    infi: rateInfi || preview.rates?.infi || 0,
    med: rateMed || preview.rates?.med || 0,
    detailed: {
      garde_infi: gInfi,
      garde_med: gMed,
      sortie_infi: sInfi,
      sortie_med: sMed,
    },
  }
  return preview
}

function resolveEbrigadeDurationHours(item) {
  const start = parseTimeToMinutes(item?.ebrigade_start_time || item?.startTime)
  const end = parseTimeToMinutes(item?.ebrigade_end_time || item?.endTime)
  if (start != null && end != null) {
    const delta = end >= start ? (end - start) : ((end + 24 * 60) - start)
    if (delta > 0) return Math.round(((delta / 60) + Number.EPSILON) * 100) / 100
  }

  const raw = item?.ebrigade_duration_hours ?? item?.duration
  const parsed = Number(String(raw ?? '').replace(',', '.'))
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function isNonRemuneratedFormation(item) {
  const type = String(
    item?.ebrigade_activity_type ||
    item?.pay_type ||
    item?.analytic_name ||
    ''
  ).toLowerCase()
  return type.includes('formation')
}

const PrestationsTable = forwardRef(function PrestationsTable({ email }, ref) {
  const router = useRouter()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // filters
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [showUpcoming, setShowUpcoming] = useState(false)

  // modal
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmPreview, setConfirmPreview] = useState(null)
  const [deadlineModal, setDeadlineModal] = useState(null)
  // read role from localStorage into reactive state so updates are picked up
  const [clientRole, setClientRole] = useState(typeof window !== 'undefined' ? localStorage.getItem('role') : null)

  // Ref to store openEdit function for imperative access
  const openEditRef = useRef(null)

  // Expose openEdit via imperative handle
  useImperativeHandle(ref, () => ({
    openEdit: (activity) => openEditRef.current?.(activity)
  }), [])

  // Handle closing the modal
  const handleCloseModal = () => {
    setEditing(null)
    setConfirmOpen(false)
    setConfirmPreview(null)
    setRatePreview(null)
  }

  // Initialize date filters: previous month → end of next month (local timezone)
  useEffect(() => {
    const today = new Date()

    // Get first day of previous month
    const prevMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1)
    const dateFromValue = toLocalISODate(prevMonth)

    // Last day of next month (users must see upcoming eBrigade cards, e.g. September in August)
    const endMonth = new Date(today.getFullYear(), today.getMonth() + 2, 0)
    const dateToValue = toLocalISODate(endMonth)

    setDateFrom(dateFromValue)
    setDateTo(dateToValue)
  }, [])

  useEffect(()=>{
    if (typeof window === 'undefined') return
    const val = localStorage.getItem('role')
    setClientRole(val)
    function onStorage(e){
      if (e.key === 'role') setClientRole(e.newValue)
    }
    window.addEventListener('storage', onStorage)
    return ()=> window.removeEventListener('storage', onStorage)
  }, [])
  // keep existing code using `role` working by aliasing to `clientRole`
  const role = clientRole || null

  // Ne renvoyer un rôle QUE s'il désigne une profession (MED/INFI).
  // Les rôles applicatifs (admin, moderator, user, comptabilite) ne doivent pas
  // servir au calcul : dans ce cas on laisse le serveur résoudre le rôle via
  // l'email du prestataire concerné, pas celui du visiteur connecté.
  function professionRoleOrNull(r) {
    const low = String(r || '').toLowerCase()
    if (low.includes('infi') || low.includes('infir') || low.includes('nurs')) return 'INFI'
    if (low.includes('med') || low.includes('médec') || low.includes('doctor')) return 'MED'
    return null
  }

  // Email du prestataire concerné (celui à qui appartient la prestation),
  // avec repli sur l'email de la session (cas où l'utilisateur saisit lui-même).
  function prestataireEmail(ed) {
    return (ed && (ed.user_email || ed.email)) ||
      (typeof window !== 'undefined' ? localStorage.getItem('email') : null) || null
  }

  // Derived flags for the edit modal rendering
  // Always use ANALYTIQUE if available (from eBrigade or local activity)
  // For eBrigade: use ebrigade_activity_type
  // For local: use analytic_name (ANALYTIQUE), fallback to pay_type (TYPE)
  const _editPayTypeLower = editing 
    ? String(
        editing.ebrigade_activity_type ||    // eBrigade prestation
        editing.analytic_name ||              // Local activity with analytic
        editing.pay_type ||                   // Fallback to type
        ''
      ).toLowerCase()
    : ''
  
  // Also check pay_type directly (in case ebrigade_activity_type overrides _editPayTypeLower)
  const _editPayTypeDirect = editing ? String(editing.pay_type || '').toLowerCase() : ''

  // Helper: is this a "simple" type (APS, RMP, REG) - never use garde form
  const _isSimpleType = (str) => str.includes('aps') || str.includes('rmp') || str.includes('reg')

  // Check if it's a Garde type that requires sortie_hours
  // hour_entry_type (from activity config) takes precedence over auto-detection
  const editingIsGarde = editing
    ? editing.hour_entry_type === 'simple' ? false
      : editing.hour_entry_type === 'garde' ? true
      : (() => {
          // FORCE simple mode for APS, RMP and REG - check BOTH _editPayTypeLower AND direct pay_type
          if (_isSimpleType(_editPayTypeLower) || _isSimpleType(_editPayTypeDirect)) {
            return false
          }
          // Auto-detect garde for other types
          return (
            _editPayTypeLower.includes('garde') ||
            editing.ebrigade_duration_hours ||
            editing.ebrigade_activity_type ||
            editing.sortie_hours != null
          )
        })()
    : false
  
  // DEBUG: Log guard detection
  useEffect(() => {
    if (editing) {
      console.log('[PrestationsTable] 🔍 GARDE DETECTION DEBUG:', {
        full_editing: editing,
        payTypeLower: _editPayTypeLower,
        ebrigade_activity_type: editing.ebrigade_activity_type,
        analytic_name: editing.analytic_name,
        pay_type: editing.pay_type,
        ebrigade_duration_hours: editing.ebrigade_duration_hours,
        sortie_hours: editing.sortie_hours,
        hours_actual: editing.hours_actual,
        garde_hours: editing.garde_hours,
        condition1_gardeKeyword: _editPayTypeLower.includes('garde'),
        condition2_ebrigadeDuration: !!editing.ebrigade_duration_hours,
        condition3_ebrigadeActivityType: !!editing.ebrigade_activity_type,
        condition4_sortieHoursNotNull: editing.sortie_hours != null,
        editingIsGarde,
      })
    }
  }, [editing, editingIsGarde])
  const editingIsPermanence = _editPayTypeLower.includes('permanence')
  const editingIsAPS = _isSimpleType(_editPayTypeLower) || _isSimpleType(_editPayTypeDirect)
  // Formulaire « Simple » (config activité) = heures réelles + supp uniquement
  const editingIsSimpleForm = !!editing && (editing.hour_entry_type === 'simple' || editingIsAPS)
  // Uniquement si l'admin a coché « forfait déplacement » sur l'activité
  const showTravelAllowance = !!editing?.enable_travel_allowance
  const editingIsRMP = _editPayTypeLower.includes('rmp') || _editPayTypeDirect.includes('rmp')

  useEffect(() => {
    // Fetch both prestations and available activities
    async function load() {
      setLoading(true)
      setError(null)
      try {
        // ADMIN: Load admin prestations only (no activities)
        if (clientRole === 'admin') {
          const r = await fetch('/api/admin/prestations')
          if (!r.ok) throw new Error('Échec de la récupération (admin)')
          const data = await r.json()
          setItems(data.items || [])
          return
        }
        
        // USER: Load user prestations + activities
        if (email) {
          // Fetch user prestations
          const prestRes = await fetch(`/api/prestations?email=${encodeURIComponent(email)}`)
          if (!prestRes.ok) throw new Error('Échec de la récupération des prestations')
          const prestData = await prestRes.json()
          const prestations = prestData.prestations || []
          console.log('Prestations loaded:', prestations)

          // Fetch available activities
          const actRes = await fetch(`/api/activities?email=${encodeURIComponent(email)}`)
          if (!actRes.ok) throw new Error(`Échec activities API: ${actRes.status}`)
          const actData = await actRes.json()
          console.log('Activities API response:', actData)
          const activities = (actData.activities || []).map(a => ({
            ...a,
            isActivity: true,  // Mark as activity to distinguish from prestation
            status: 'À saisir',  // Default status for activities
            id: typeof a.id === 'number' || /^\d+$/.test(String(a.id)) ? `act_${a.id}` : a.id,
            originalActivityId: typeof a.id === 'number' || /^\d+$/.test(String(a.id)) ? Number(a.id) : (a._mapped_activity_id || null),
          }))
          console.log('Activities mapped:', activities)

          // Combine and sort by date (newest first)
          const combined = [...activities, ...prestations].sort((a, b) => {
            const dateA = new Date(a.date || 0)
            const dateB = new Date(b.date || 0)
            return dateB - dateA
          })
          console.log('Combined items:', combined)

          setItems(combined)
        } else {
          setError('Utilisateur non connecté')
        }
      } catch (err) {
        console.error('Load error:', err)
        setError(err.message || 'Erreur')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [email, role])

  // consistent status set matching workflow
  const statuses = useMemo(() => [
    'À saisir',
    "En attente d'approbation",
    "En attente d'envoie",
    'Envoyé à la facturation',
    'Annulé'
  ], [])

  function isFilled(p){
    // consider a prestation filled if it has any of these fields
    return (p.hours_actual != null) || (p.remuneration_infi != null) || (p.remuneration_med != null)
  }

  function renderStatusBadge(s){
    const label = s || '-'
    const color = (
      s === "Envoyé à la facturation" ? '#16a34a' :
      s === "En attente d'envoie" ? '#0366d6' :
      s === "En attente d'approbation" ? '#f59e0b' :
      s === 'À saisir' ? '#9ca3af' :
      s === 'Annulé' ? '#ef4444' : '#6b7280'
    )
    return (
      <span style={{display:'inline-block',padding:'4px 8px',borderRadius:999,background:color+'22',color:color,fontWeight:600,fontSize:12}}>
        {label}
      </span>
    )
  }

  const today = toLocalISODate(new Date())

  function slotStart(value) {
    const s = String(value || '').trim()
    const m = s.match(/(\d{1,2}):(\d{2})/)
    if (!m) return ''
    return `${String(m[1]).padStart(2, '0')}:${m[2]}`
  }

  const prestationKeys = useMemo(() => {
    const keys = new Set()
    items.forEach(p => {
      if (!p.isActivity && p.date && p.ebrigade_activity_code) {
        const start = slotStart(p.ebrigade_start_time)
        keys.add(`${dateKey(p.date)}__ecode__${p.ebrigade_activity_code}__${start}`)
      }
    })
    return keys
  }, [items])

  const filtered = items.filter((p) => {
    // Hide activity card when a prestation already exists for same date + activity.
    // activity.analytic_code = eBrigade E_CODE; prestation.ebrigade_activity_code = saved E_CODE.
    if (p.isActivity && p.date) {
      const code = p.analytic_code || p.ebrigade_activity_code
      if (code) {
        const start = slotStart(p.startTime || p.ebrigade_start_time)
        const day = dateKey(p.date)
        if (prestationKeys.has(`${day}__ecode__${code}__${start}`) || prestationKeys.has(`${day}__ecode__${code}__`)) return false
      }
    }
    if (statusFilter && p.status !== statusFilter) return false
    // showUpcoming now filters to show only items that need hours to be declared (not filled)
    if (showUpcoming){ if (isFilled(p)) return false }
    if (dateFrom){ if (!p.date || dateKey(p.date) < dateFrom) return false }
    if (dateTo){ if (!p.date || dateKey(p.date) > dateTo) return false }
    return true
  })

  async function openEdit(p){
    setRatePreview(null)
    console.log('[openEdit] Clicked on prestation:', p)
    console.log('[openEdit] Current role:', role, clientRole)
    console.log('[openEdit] Prestation data:', {
      id: p.id,
      pay_type: p.pay_type,
      analytic_name: p.analytic_name,
      ebrigade_activity_type: p.ebrigade_activity_type,
      sortie_hours: p.sortie_hours,
      garde_hours: p.garde_hours,
      isActivity: p.isActivity,
    })
    console.log('[openEdit] called with:', p, 'items count:', items.length)

    const isPrivilegedRole = role === 'admin' || role === 'moderator' || role === 'moderateur'
    if (!isPrivilegedRole && isNonRemuneratedFormation(p)) {
      alert('Ce type de prestation ne permet pas une rémunération.')
      return
    }
    
    // If this is an activity (not a prestation), look for existing prestation or create new one
    if (p.isActivity) {
      console.log('[openEdit] ACTIVITY DETECTED: date=' + p.date + ', analytic_code=' + p.analytic_code)

      // Block opening modal for future-dated activities (non-admin)
      if (p.date && role !== 'admin' && role !== 'moderator') {
        const today = new Date(); today.setHours(0, 0, 0, 0)
        const prestDate = new Date(p.date); prestDate.setHours(0, 0, 0, 0)
        if (prestDate > today) {
          alert(`⚠️ Impossible de déclarer des heures pour une prestation à venir.\n\nCette activité aura lieu le ${prestDate.toLocaleDateString('fr-FR')}. Revenez après cette date.`)
          return
        }
      }
      
      // FIRST: Check in the API if a prestation already exists for this user/date/analytic
      // This ensures we don't miss existing prestations that are scrolled out of view or filtered
      try {
        const checkResp = await fetch(
          `/api/admin/prestations?user_email=${encodeURIComponent(email)}&date=${p.date}&analytic_code=${encodeURIComponent(p.analytic_code || '')}`,
          { method: 'GET' }
        )
        if (checkResp.ok) {
          const checkData = await checkResp.json()
          console.log('[openEdit] API check result:', checkData)
          
          // Look for non-finalized prestation matching this specific activity.
          // Primary: match by E_CODE (ebrigade_activity_code). Fallback: analytic_id only
          // if prestation has no E_CODE (legacy records), to avoid cross-activity matches.
          const existingFromApi = checkData.prestations?.find(prest => {
            if (prest.ebrigade_activity_code && p.analytic_code) {
              if (prest.ebrigade_activity_code !== p.analytic_code) return false
              const wanted = slotStart(p.startTime || p.ebrigade_start_time)
              const saved = slotStart(prest.ebrigade_start_time)
              if (wanted && saved && wanted !== saved) return false
              return true
            }
            if (!prest.ebrigade_activity_code && !p.analytic_code && prest.analytic_id && p.analytic_id)
              return prest.analytic_id === p.analytic_id
            return false
          })
          
          if (existingFromApi && existingFromApi.id) {
            console.log('[openEdit] ✅ FOUND existing prestation in API (id=' + existingFromApi.id + ')')
            let sourceRow = existingFromApi
            try {
              const fullResp = await fetch(`/api/prestations/${existingFromApi.id}`)
              if (fullResp.ok) {
                sourceRow = await fullResp.json()
              }
            } catch (_) {}

            let migratedData = { ...sourceRow }
            const apiPayTypeLower = String(
              sourceRow.ebrigade_activity_type ||
              sourceRow.analytic_name ||
              sourceRow.pay_type ||
              ''
            ).toLowerCase()

            const isGardeApi = apiPayTypeLower.includes('garde')
            if (isGardeApi && migratedData.hours_actual && !migratedData.sortie_hours) {
              migratedData.sortie_hours = migratedData.hours_actual
              migratedData.hours_actual = null
            }
            const isSimpleApi = apiPayTypeLower.includes('aps') || apiPayTypeLower.includes('rmp') || apiPayTypeLower.includes('reg')
            if (isSimpleApi && (migratedData.hours_actual === null || migratedData.hours_actual === undefined)) {
              const ebDur = resolveEbrigadeDurationHours(p)
              if (ebDur) migratedData.hours_actual = ebDur
            }

            setEditing({
              ...migratedData,
              expenses: parseExpenses(migratedData),
              isActivity: true,
              isEBrigade: true,
              user_email: email,
            })
            return
          }
        }
      } catch (apiErr) {
        console.warn('[openEdit] Could not check API:', apiErr)
        // Fall back to local search
      }
      
      // FALLBACK: Look for existing prestation in items (visible ones).
      // Primary match: by E_CODE. Fallback: by analytic_id ONLY if prestation has no E_CODE,
      // to avoid cross-activity pre-filling when two activities share the same analytic_id.
      let existingPrestation = items.find(prest => {
        if (prest.isActivity || prest.id?.toString().startsWith('act_')) return false
        if (dateKey(prest.date) !== dateKey(p.date)) return false
        if (prest.ebrigade_activity_code && p.analytic_code) {
          if (prest.ebrigade_activity_code !== p.analytic_code) return false
          const wanted = slotStart(p.startTime || p.ebrigade_start_time)
          const saved = slotStart(prest.ebrigade_start_time)
          if (wanted && saved && wanted !== saved) return false
          return true
        }
        if (!prest.ebrigade_activity_code && !p.analytic_code && prest.analytic_id && p.analytic_id)
          return prest.analytic_id === p.analytic_id
        return false
      })
      
      if (existingPrestation && existingPrestation.id) {
        console.log('[openEdit] ✅ FOUND existing prestation in items (id=' + existingPrestation.id + ')')
        
        // For Garde types: migrate hours_actual to sortie_hours if needed
        let migratedPrestation = {...existingPrestation}
        const prestPayTypeLower = String(
          existingPrestation.ebrigade_activity_type ||
          existingPrestation.analytic_name ||
          existingPrestation.pay_type ||
          ''
        ).toLowerCase()
        
        const isGarde = prestPayTypeLower.includes('garde')
        if (isGarde && migratedPrestation.hours_actual && !migratedPrestation.sortie_hours) {
          console.log('[openEdit] 🔄 Migrating hours_actual → sortie_hours for Garde')
          migratedPrestation.sortie_hours = migratedPrestation.hours_actual
          migratedPrestation.hours_actual = null
        }
        // For APS/RMP/REG: pre-populate hours_actual from eBrigade duration if empty
        const isSimpleItems = prestPayTypeLower.includes('aps') || prestPayTypeLower.includes('rmp') || prestPayTypeLower.includes('reg')
        if (isSimpleItems && (migratedPrestation.hours_actual === null || migratedPrestation.hours_actual === undefined)) {
          const ebDur = resolveEbrigadeDurationHours(p)
          if (ebDur) migratedPrestation.hours_actual = ebDur
        }
        
        setEditing({
          ...migratedPrestation,
          expenses: parseExpenses(migratedPrestation),
          isActivity: true,
          isEBrigade: true
        })
        return
      } else {
        console.log('[openEdit] ❌ NO existing prestation found, creating new')
      }
      
      // No existing prestation found, create new one from activity
      const editingState = {
        id: null,
        analytic_id: p.analytic_id,
        analytic_name: p.analytic_name,
        analytic_code: p.analytic_code,
        pay_type: p.pay_type,
        date: p.date,
        // Montants calculés à l'enregistrement / estimate — pas les taux horaires activité
        remuneration_infi: null,
        remuneration_med: null,
        hours_actual: (() => {
          const _pt = (p.ebrigade_activity_type || p.pay_type || '').toLowerCase()
          const isSimpleLayout = p.hour_entry_type === 'simple' || _pt.includes('aps') || _pt.includes('rmp') || _pt.includes('reg')
          if (isSimpleLayout) {
            return resolveEbrigadeDurationHours(p) || null
          }
          return null
        })(),
        garde_hours: null,
        sortie_hours: null,
        overtime_hours: null,
        // eBrigade data for Garde/activity hours
        ebrigade_duration_hours: resolveEbrigadeDurationHours(p),
        ebrigade_start_time: p.startTime || null,
        ebrigade_end_time: p.endTime || null,
        // eBrigade prestation metadata
        ebrigade_activity_code: p.ebrigade_activity_code || p.analytic_code || p.activityCode || null,
        ebrigade_id: p.ebrigade_id || null,
        ebrigade_activity_name: p.ebrigade_activity_name || null,
        ebrigade_activity_type: p.ebrigade_activity_type || null,
        hour_entry_type: p.hour_entry_type || null,
        enable_travel_allowance: !!p.enable_travel_allowance,
        // Local activities.id used to resolve rates (avoid picking another activity with same eBrigade pattern)
        activity_id: p._mapped_activity_id || p.originalActivityId || (typeof p.id === 'number' ? p.id : null) || null,
        ebrigade_personnel_id: p.ebrigade_personnel_id || null,
        ebrigade_personnel_name: p.ebrigade_personnel_name || null,
        status: 'À saisir',
        user_email: email,
        expense_amount: null,
        expense_comment: null,
        comments: null,
        proof_image: null,
        expenses: [],
        isActivity: true, // Flag to force editable form for activities
        // mark as eBrigade if the incoming activity originates from eBrigade
        isEBrigade: !!(p.source === 'ebrigade' || p.activityCode || p.E_CODE || p.ebrigade_activity_code || p.ebrigade_id)
      }
      setEditing(editingState)
      return
    }
    
    console.log('[openEdit] NOT an activity, treating as prestation edit')

    // For existing prestations, ensure request_ref exists (not invoice_number — réservé à l'export)
    try{
      if (!p.request_ref){
        const resp = await fetch('/api/prestations/generate_invoice_number', {
          method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ id: p.id })
        })
        if (resp.ok){
          const data = await resp.json()
          const prest = data.prestation || data
          setEditing({...p, ...prest})
          return
        }
      }
    }catch(e){ /* ignore and fall back to local object */ }
    setEditing({
      ...p,
      expenses: parseExpenses(p),
      // ensure isEBrigade is preserved/detected when editing an object that carries eBrigade metadata
      isEBrigade: !!(p.isEBrigade || p.source === 'ebrigade' || p.activityCode || p.E_CODE || p.ebrigade_activity_code || p.ebrigade_id)
    })
  }
  
  // Update ref for imperative access to openEdit
  openEditRef.current = openEdit

  // responsive: detect mobile width to render simplified cards
  const [isMobile, setIsMobile] = useState(false)
  useEffect(()=>{
    function update(){
      if (typeof window === 'undefined') return
      setIsMobile(window.innerWidth <= 720)
    }
    update()
    window.addEventListener('resize', update)
    return ()=> window.removeEventListener('resize', update)
  }, [])

  async function saveEdit(confirmed = false){
    if (!editing) return
    
    // For new prestations (from activities), check we have required fields
    const isNewPrestation = !editing.id
    if (isNewPrestation && !editing.date) {
      alert('Veuillez sélectionner une date pour cette activité.')
      return
    }

    // Prevent submitting a prestation for a future date (non-admins only)
    if (isNewPrestation && editing.date && role !== 'admin' && role !== 'moderator') {
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const prestDate = new Date(editing.date)
      prestDate.setHours(0, 0, 0, 0)
      if (prestDate > today) {
        alert(`⚠️ Impossible de soumettre une demande pour une prestation à venir.\n\nLa date de la prestation (${prestDate.toLocaleDateString('fr-FR')}) n'a pas encore eu lieu.\n\nVeuillez revenir après la date de la prestation.`)
        return
      }
    }

    // Prevent saving if status is locked (submitted or approved)
    const lockedStatuses = ["En attente d'envoie", "En attente d'approbation", 'Envoyé à la facturation', 'Facturé', 'Payé']
    if (lockedStatuses.includes(editing.status)) {
      alert('Cette prestation ne peut plus être modifiée.')
      return
    }

    // Validate that at least some hours have been entered before submission
    if (role !== 'admin' && role !== 'moderator') {
      const payLowerCheck = (editing.ebrigade_activity_type || editing.analytic_name || editing.pay_type || '').toLowerCase()
      const payDirectCheck = (editing.pay_type || '').toLowerCase()
      const isSimpleType = payLowerCheck.includes('aps') || payLowerCheck.includes('rmp') || payLowerCheck.includes('reg') ||
                           payDirectCheck.includes('aps') || payDirectCheck.includes('rmp') || payDirectCheck.includes('reg')
      const isGardeCheck = !isSimpleType && (editing.hour_entry_type === 'garde' || (editing.hour_entry_type !== 'simple' && (payLowerCheck.includes('garde') || editing.ebrigade_duration_hours)))
      if (isGardeCheck) {
        // For garde: sortie_hours must be explicitly set (can be 0, but not null/undefined/"")
        if (editing.sortie_hours === null || editing.sortie_hours === undefined || editing.sortie_hours === '') {
          alert('⚠️ Veuillez renseigner vos heures de sortie avant de soumettre.\n\nSi vous n\'avez pas eu de sortie, saisissez 0.')
          return
        }
      } else {
        // For other types: hours_actual must be > 0
        const totalHours = (editing.hours_actual || 0) + (editing.garde_hours || 0)
        if (totalHours <= 0) {
          alert('⚠️ Veuillez renseigner vos heures avant de soumettre.')
          return
        }
      }
    }
    
    // Validate notes de frais: each entry with an amount must have a comment and proof image
    if (role !== 'admin' && role !== 'moderator') {
      const expenses = editing.expenses || []
      for (let i = 0; i < expenses.length; i++) {
        const exp = expenses[i]
        if (Number(exp.amount || 0) > 0) {
          if (!exp.comment?.trim()) {
            alert(`⚠️ Note de frais #${i+1}: veuillez renseigner une raison.`)
            return
          }
          if (!exp.proof_image) {
            alert(`⚠️ Note de frais #${i+1}: veuillez joindre une pièce justificative.`)
            return
          }
        }
      }
    }

    // For new prestations from activities, immediately update status to "En attente d'approbation"
    if (isNewPrestation && editing.isActivity && (!role || (role !== 'admin' && role !== 'moderator'))) {
      setEditing({...editing, status: "En attente d'approbation"})
    }

    // Non-admin users require confirmation modal before actual save
    if (!confirmed && role !== 'admin'){
      // prepare preview: list hours and an estimated total
      const payLowerForPreview = (editing.pay_type || '').toLowerCase()
      let gardeHoursForPreview = editing.garde_hours || 0
      let sortieHoursForPreview = editing.sortie_hours || 0
      
      // Distribute hours_actual to garde_hours or sortie_hours based on pay_type
      const hoursToDistribute = editing.hours_actual || 0
      if (hoursToDistribute > 0) {
        if (payLowerForPreview.includes('garde')) {
          gardeHoursForPreview = hoursToDistribute
        } else if (payLowerForPreview.includes('sortie') || payLowerForPreview.includes('perm') || payLowerForPreview.includes('astreinte')) {
          sortieHoursForPreview = hoursToDistribute
        }
      }
      
      // For Garde activities: same logic as encodage manuel (excédent sortie → heures sup)
      const effectiveDurationForPreview = resolveEbrigadeDurationHours(editing)
      let overtimeHoursForPreview = editing.overtime_hours || 0
      if (payLowerForPreview.includes('garde') && effectiveDurationForPreview && editing.sortie_hours !== null && editing.sortie_hours !== undefined) {
        const split = splitGardeSortieHours(effectiveDurationForPreview, editing.sortie_hours)
        if (split) {
          gardeHoursForPreview = split.garde_hours
          sortieHoursForPreview = split.sortie_hours
          overtimeHoursForPreview = split.overtime_hours > 0
            ? split.overtime_hours
            : (editing.overtime_hours || 0)
        }
      }
      
      const preview = {
        hours_actual: editing.hours_actual || 0,
        garde_hours: gardeHoursForPreview,
        sortie_hours: sortieHoursForPreview,
        overtime_hours: overtimeHoursForPreview,
        expense_amount: (editing.expenses||[]).reduce((s,e)=>s+Number(e.amount||0),0)
      }

      // If the user provided explicit remuneration values, show them directly
      const providedRemu = (typeof editing.remuneration_infi !== 'undefined' && editing.remuneration_infi !== null) || (typeof editing.remuneration_med !== 'undefined' && editing.remuneration_med !== null)
      if (providedRemu){
        preview.estimated_infi = Number(editing.remuneration_infi || 0)
        preview.estimated_med = Number(editing.remuneration_med || 0)
        preview.rates = null
        // compute total respecting the PRESTATAIRE's role (owner of the prestation),
        // and not the connected viewer's role (admin/moderator).
        const roleSource = professionRoleOrNull(editing.user_role) || professionRoleOrNull(editing.role) || professionRoleOrNull(clientRole) || ''
        const roleLowSource = (roleSource || '').toLowerCase()
        const isMedSource = roleLowSource.includes('med')
        const isInfiSource = roleLowSource.includes('infi')
        preview.isMed = isMedSource
        preview.isInfi = isInfiSource
        if (isMedSource) {
          preview.estimated_total = Math.round(((preview.estimated_med + Number(preview.expense_amount || 0) + Number(editing.travel_allowance || 0)) + Number.EPSILON) * 100) / 100
        } else if (isInfiSource) {
          preview.estimated_total = Math.round(((preview.estimated_infi + Number(preview.expense_amount || 0) + Number(editing.travel_allowance || 0)) + Number.EPSILON) * 100) / 100
        } else {
          preview.estimated_total = Math.round(((preview.estimated_infi + preview.estimated_med + Number(preview.expense_amount || 0) + Number(editing.travel_allowance || 0)) + Number.EPSILON) * 100) / 100
        }
        enrichConfirmBreakdown(preview)
        setConfirmPreview(preview)
        setConfirmOpen(true)
        return
      }

      // Otherwise call server estimate endpoint to get authoritative rates and breakdown
      try{
        // debug: log current client/local role/email before requesting server estimate
        try{ console.debug('calling estimate', { clientRole, localRole: (typeof window !== 'undefined' ? localStorage.getItem('role') : null), localEmail: (typeof window !== 'undefined' ? localStorage.getItem('email') : null), editingEmail: editing.user_email || editing.email }) }catch(e){}
        const estimatePayload = {
          garde_hours: preview.garde_hours,
          sortie_hours: preview.sortie_hours,
          overtime_hours: preview.overtime_hours,
          hours_actual: preview.hours_actual,
          pay_type: editing.pay_type,
          activity_id: editing.activity_id || editing.originalActivityId || null,
          analytic_id: editing.analytic_id || null,
          analytic_code: editing.analytic_code || null,
          analytic_name: editing.analytic_name || null,
          ebrigade_activity_code: editing.ebrigade_activity_code || editing.activityCode || null,
          ebrigade_activity_name: editing.ebrigade_activity_name || null,
          travel_allowance: editing.travel_allowance || 0,
          // N'envoyer qu'un rôle profession (MED/INFI). Sinon (admin, moderator, user…)
          // laisser le serveur résoudre via l'email du prestataire.
          user_role: professionRoleOrNull(editing.user_role) || professionRoleOrNull(clientRole) || null,
          user_email: prestataireEmail(editing),
          expense_amount: preview.expense_amount || 0
        }
        console.log('ESTIMATE PAYLOAD SENT:', estimatePayload)
        const resp = await fetch('/api/prestations/estimate', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify(estimatePayload)
        })
        if (resp.ok){
          const data = await resp.json()
          preview.estimated_infi = data.estimated_infi
          preview.estimated_med = data.estimated_med
          preview.rates = data.rates

          // Update editing with estimated totals (for display in Montants section)
          setEditing({...editing, remuneration_infi: data.estimated_infi, remuneration_med: data.estimated_med})

          // Rôle résolu par le SERVEUR (via l'email du prestataire) = source de vérité.
          // On garde une résolution locale seulement en repli si le serveur n'a rien renvoyé.
          preview.isMed = data.isMed
          preview.isInfi = data.isInfi
          preview.resolved_role = data.resolved_role || null
          let isMedLocal = data.isMed === true
          let isInfiLocal = data.isInfi === true
          if (data.isMed === undefined && data.isInfi === undefined) {
            const roleSourceLocal = professionRoleOrNull(editing.user_role) || professionRoleOrNull(role) || ''
            const roleLowLocal = (roleSourceLocal || '').toLowerCase()
            isMedLocal = roleLowLocal.includes('med')
            isInfiLocal = roleLowLocal.includes('infi')
          }
          console.debug('estimate response', { serverIsMed: data.isMed, serverIsInfi: data.isInfi, respData: data })
          if (isMedLocal) {
            preview.estimated_total = Math.round(((Number(preview.estimated_med || 0) + Number(preview.expense_amount || 0) + Number(editing.travel_allowance || 0)) + Number.EPSILON) * 100) / 100
          } else if (isInfiLocal) {
            preview.estimated_total = Math.round(((Number(preview.estimated_infi || 0) + Number(preview.expense_amount || 0) + Number(editing.travel_allowance || 0)) + Number.EPSILON) * 100) / 100
          } else {
            preview.estimated_total = data.estimated_total
          }
          enrichConfirmBreakdown(preview)
          setConfirmPreview(preview)
          setConfirmOpen(true)
          return
        }
      }catch(e){
        console.warn('estimate fetch failed, falling back to client heuristic', e)
      }

      // Fallback to client-side heuristic if server estimate fails
      const R_INF = 20
      const R_MED = 30
      const OT_MULT = 1.5
      const payLower = (editing.pay_type || '').toLowerCase()
      let estInfi = 0
      let estMed = 0
      if (payLower.includes('garde')) {
        const gh = Number(preview.garde_hours || 0)
        const sh = Number(preview.sortie_hours || 0)
        const oh = Number(preview.overtime_hours || 0)
        estInfi = (gh * R_INF) + (sh * R_INF) + (oh * R_INF * (OT_MULT))
        estMed = (gh * R_MED) + (sh * R_MED) + (oh * R_MED * (OT_MULT))
      } else {
        const ha = Number(preview.hours_actual || 0)
        const oh = Number(preview.overtime_hours || 0)
        estInfi = (ha * R_INF) + (oh * R_INF * (OT_MULT))
        estMed = (ha * R_MED) + (oh * R_MED * (OT_MULT))
      }
      const roleLow = (role || '').toLowerCase()
      const isMed = roleLow.includes('med') || roleLow.includes('médec') || roleLow.includes('doctor') || roleLow.includes('doc')
      const isInfi = roleLow.includes('infi') || roleLow.includes('infir') || roleLow.includes('infirm') || roleLow.includes('nurs')
      if (isMed) estInfi = 0
      if (isInfi) estMed = 0
      preview.estimated_infi = Math.round((estInfi + Number.EPSILON) * 100) / 100
      preview.estimated_med = Math.round((estMed + Number.EPSILON) * 100) / 100
      preview.rates = { infi: R_INF, med: R_MED, overtime_multiplier: OT_MULT }
      preview.estimated_total = Math.round(((estInfi + estMed + Number(preview.expense_amount || 0)) + Number.EPSILON) * 100) / 100
      preview.isMed = isMed
      preview.isInfi = isInfi
      enrichConfirmBreakdown(preview)
      setConfirmPreview(preview)
      setConfirmOpen(true)
      return
    }

    setSaving(true)
    try{
      const effective = {...editing}
      
      // Ensure user_email is always set for API calls
      if (!effective.user_email) {
        effective.user_email = email || (typeof window !== 'undefined' ? localStorage.getItem('email') : null)
      }

      // When we have separate garde/sortie hours with detailed rates, save TOTALS not hourly rates
      if (confirmPreview && confirmPreview.estimated_infi !== undefined) {
        // Save the TOTAL calculated amount
        effective.remuneration_infi = confirmPreview.estimated_infi
        effective.remuneration_med = confirmPreview.estimated_med || 0
        
        // Also save sortie rates if available (for PDF to use later)
        effective.remuneration_sortie_infi = confirmPreview.rates?.detailed?.sortie_infi || null
        effective.remuneration_sortie_med = confirmPreview.rates?.detailed?.sortie_med || null
      } else if (confirmPreview) {
        // Fallback if no detailed rates: use provided estimates
        if (confirmPreview.estimated_infi !== undefined && confirmPreview.estimated_infi !== null) {
          effective.remuneration_infi = confirmPreview.estimated_infi
        }
        if (confirmPreview.estimated_med !== undefined && confirmPreview.estimated_med !== null) {
          effective.remuneration_med = confirmPreview.estimated_med
        }
      }

      console.log('[saveEdit] About to save:', {
        isNewPrestation,
        analytic_id: effective.analytic_id,
        analytic_code: effective.analytic_code,
        analytic_name: effective.analytic_name,
        date: effective.date,
        pay_type: effective.pay_type,
        user_email: effective.user_email,
        remuneration_infi: effective.remuneration_infi,
        remuneration_med: effective.remuneration_med
      })
      
      // Serialize expenses once in expenses_json (avoid sending the array + duplicates)
      const expensesArr = (effective.expenses || []).filter(e => Number(e.amount || 0) > 0)
      if (expensesArr.length > 0) {
        effective.expenses_json = JSON.stringify(expensesArr)
        effective.expense_amount = expensesArr.reduce((s, e) => s + Number(e.amount || 0), 0)
        effective.expense_comment = expensesArr.map(e => e.comment).filter(Boolean).join('; ')
        // Derived server-side from expenses_json — omit to keep payload smaller
        delete effective.proof_image
      } else {
        effective.expenses_json = JSON.stringify([])
        effective.expense_amount = null
        effective.expense_comment = null
        effective.proof_image = null
      }
      delete effective.expenses

      // Always set status to "En attente d'approbation" for non-admin/moderator users
      if ((!role || (role !== 'admin' && role !== 'moderator')) && !['Facturé', 'Payé', 'Envoyé à la facturation'].includes(editing.status)) {
        effective.status = "En attente d'approbation"
      }
      const payLower = (effective.pay_type || '').toLowerCase()
      if (payLower.includes('permanence')){
        delete effective.remuneration_infi
        delete effective.remuneration_med
      }
      
      // For Garde activities: same logic as encodage manuel (excédent sortie → heures sup)
      const effectiveDurationForSave = resolveEbrigadeDurationHours(effective)
      if (payLower.includes('garde') && effectiveDurationForSave && effective.sortie_hours !== null && effective.sortie_hours !== undefined) {
        const split = splitGardeSortieHours(effectiveDurationForSave, effective.sortie_hours)
        if (split) {
          effective.garde_hours = split.garde_hours
          effective.sortie_hours = split.sortie_hours
          effective.overtime_hours = split.overtime_hours > 0
            ? split.overtime_hours
            : (effective.overtime_hours || 0)
        }
      }

      // Ensure eBrigade data is included in the save
      // This preserves ANALYTIQUE and other eBrigade info
      if (editing.isEBrigade) {
        // Prefer explicit ebrigade_id, otherwise fall back to activity code or other known keys
        effective.ebrigade_id = editing.ebrigade_id || editing.ebrigade_activity_code || editing.activityCode || null
        effective.ebrigade_personnel_id = editing.ebrigade_personnel_id || null
        effective.ebrigade_personnel_name = editing.ebrigade_personnel_name || null
        // Keep both fields in sync when possible
        effective.ebrigade_activity_code = editing.ebrigade_activity_code || editing.activityCode || null
        effective.ebrigade_activity_name = editing.ebrigade_activity_name || editing.activity || null
        effective.ebrigade_activity_type = editing.ebrigade_activity_type || editing.activityType || null
        effective.ebrigade_duration_hours = editing.ebrigade_duration_hours || null
        effective.ebrigade_start_time = editing.ebrigade_start_time || null
        effective.ebrigade_end_time = editing.ebrigade_end_time || null
      }

      // Handle new prestation (POST) vs updating existing one (PATCH)
      let r
      // Always use admin endpoint for saving prestations
      if (isNewPrestation) {
        // Create new prestation
        r = await fetch('/api/admin/prestations', {
          method: 'POST',
          headers: {'Content-Type':'application/json'},
          body: JSON.stringify(effective)
        })
      } else {
        // Update existing prestation (skip if ID is an activity ID like "act_...")
        if (effective.id && effective.id.toString().startsWith('act_')) {
          // This is an activity - convert to POST for new prestation
          r = await fetch('/api/admin/prestations', {
            method: 'POST',
            headers: {'Content-Type':'application/json'},
            body: JSON.stringify({...effective, id: null})
          })
        } else {
          // Normal PATCH update
          r = await fetch(`/api/admin/prestations/${effective.id}`, {
            method: 'PATCH',
            headers: {'Content-Type':'application/json'},
            body: JSON.stringify(effective)
          })
        }
      }
      
      if (!r.ok) {
        if (r.status === 413) {
          throw new Error('Fichiers trop volumineux (erreur 413). Réduisez la taille des justificatifs (photo plus légère ou PDF < 4 Mo) puis réessayez.')
        }
        try {
          const errData = await r.json()
          console.error('[saveEdit] API error response:', errData)
          if (r.status === 403 && errData.code === 'DEADLINE_EXCEEDED') {
            setDeadlineModal({
              title: errData.error || 'Délai dépassé',
              detail: errData.detail || '',
              date: editing?.date || '',
              activity: editing?.ebrigade_activity_name || editing?.activity || editing?.analytic_name || '',
            })
            return
          }
          if (r.status === 409 && errData.existing_id && isNewPrestation) {
            r = await fetch(`/api/admin/prestations/${errData.existing_id}`, {
              method: 'PATCH',
              headers: {'Content-Type':'application/json'},
              body: JSON.stringify({ ...effective, id: errData.existing_id })
            })
            if (r.ok) {
              window.location.reload()
              return
            }
            const retryErr = await r.json().catch(() => ({}))
            throw new Error(`Erreur ${r.status}: ${retryErr.error || 'Échec enregistrement'}`)
          }
          if (r.status === 401 || r.status === 403) {
            throw new Error(errData.message || errData.error || 'Session expirée. Rechargez la page, vous serez reconnecté automatiquement si nécessaire.')
          }
          throw new Error(`Erreur ${r.status}: ${errData.error || 'Échec enregistrement'}`)
        } catch(parseErr) {
          if (parseErr.message && (parseErr.message.startsWith('Erreur') || parseErr.message.includes('Session'))) throw parseErr
          console.error('[saveEdit] Could not parse error response:', parseErr)
          throw new Error(`Erreur ${r.status}: Échec enregistrement`)
        }
      }
      const updated = await r.json()
      console.log('[saveEdit] Success! Updated:', updated.id)
      
      // Reload page immediately to sync everything
      console.log('[saveEdit] Reloading page now...')
      window.location.reload()
    }catch(e){
      console.error('save failed', e)
      alert(e.message || 'Erreur')
    }finally{ setSaving(false) }
  }

  // Live estimate for displaying which rate will apply per line
  const [ratePreview, setRatePreview] = useState(null)
  useEffect(()=>{
    let cancelled = false
    async function doEstimate(){
      if (!editing) return
      try{
        // For Garde type: same split as encodage manuel
        let liveGardeH = editing.garde_hours || 0
        let liveSortieH = editing.sortie_hours || 0
        let liveOvertimeH = editing.overtime_hours || 0
        const effectiveDurationForEstimate = resolveEbrigadeDurationHours(editing)
        if (editingIsGarde && effectiveDurationForEstimate != null &&
            editing.sortie_hours !== null && editing.sortie_hours !== undefined) {
          const split = splitGardeSortieHours(effectiveDurationForEstimate, editing.sortie_hours)
          if (split) {
            liveGardeH = split.garde_hours
            liveSortieH = split.sortie_hours
            liveOvertimeH = split.overtime_hours > 0 ? split.overtime_hours : (editing.overtime_hours || 0)
          }
        }
        const body = {
          garde_hours: liveGardeH,
          sortie_hours: liveSortieH,
          overtime_hours: liveOvertimeH,
          hours_actual: editing.hours_actual || 0,
          ebrigade_duration_hours: effectiveDurationForEstimate,
          ebrigade_start_time: editing.ebrigade_start_time || null,
          ebrigade_end_time: editing.ebrigade_end_time || null,
          pay_type: editing.pay_type || editing.ebrigade_activity_type || '',
          activity_id: editing.activity_id || editing.originalActivityId || null,
          analytic_id: editing.analytic_id || null,
          analytic_code: editing.analytic_code || editing.ebrigade_activity_code || null,
          analytic_name: editing.ebrigade_activity_name || editing.analytic_name || null,
          travel_allowance: editing.travel_allowance || 0,
          user_role: professionRoleOrNull(editing.user_role) || professionRoleOrNull(clientRole) || null,
          user_email: prestataireEmail(editing),
          expense_amount: (editing.expenses||[]).reduce((s,e)=>s+Number(e.amount||0),0)
        }
        const r = await fetch('/api/prestations/estimate', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) })
        if (!r.ok) return
        const data = await r.json()
        if (!cancelled) setRatePreview(data)
      }catch(e){ /* ignore */ }
    }
    doEstimate()
    return ()=>{ cancelled = true }
  }, [editing && editing.garde_hours, editing && editing.sortie_hours, editing && editing.overtime_hours, editing && editing.hours_actual, editing && editing.pay_type, editing && editing.analytic_id, editing && editing.analytic_name, editing && editing.ebrigade_duration_hours, clientRole])

  function confirmAndSave(){
    saveEdit(true)
  }

  if (loading) return <div className="card">Chargement des prestations…</div>
  if (error) return <div className="card">Erreur: {error}</div>

  return (
    <div>
      <div className="prestations-filters" style={{display:'flex',gap:12,alignItems:'center',marginBottom:12,flexWrap:'wrap'}}>
        <NativeDateRangeField
          from={dateFrom}
          to={dateTo}
          onChange={({ from, to }) => {
            setDateFrom(from || '')
            setDateTo(to || '')
          }}
          {...(role !== 'admin' && role !== 'moderateur' && role !== 'moderator' ? {
            min: (() => { const d = new Date(); return toLocalISODate(new Date(d.getFullYear(), d.getMonth() - 1, 1)) })(),
            max: (() => { const d = new Date(); return toLocalISODate(new Date(d.getFullYear(), d.getMonth() + 2, 0)) })()
          } : {})}
        />
        <label style={{display:'flex',alignItems:'center',gap:6}}>Statut
          <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} style={{padding:6,borderRadius:6,border:'1px solid #d1d5db'}}>
            <option value="">Tous</option>
            {statuses.map(s=> <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <button
          onClick={()=>setShowUpcoming(v=>!v)}
          style={{background: showUpcoming ? '#111827' : '#0366d6', color:'#fff', padding:'8px 12px', borderRadius:8, border:'none', cursor:'pointer'}}
        >
          {showUpcoming ? 'Afficher tous' : 'Prestations à venir'}
        </button>
      </div>

      <div className="card">
        <h3>Mes prestations</h3>
        {filtered.length === 0 ? (
          <div className="small-muted">Aucune prestation trouvée.</div>
        ) : (
          <div className="prestations-cards-grid" style={{display:'grid',gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',gap:12}}>
            {filtered.map((p) => (
              <div
                key={p.id}
                onClick={() => (role !== 'admin' && p.status === "En attente d'envoie") ? null : openEdit(p)}
                style={{
                  background:'var(--card)',
                  border:'2px solid #e5e7eb',
                  borderRadius:12,
                  padding:16,
                  cursor:(role !== 'admin' && p.status === "En attente d'envoie") ? 'not-allowed' : 'pointer',
                  transition:'all 0.3s ease',
                  display:'flex',
                  flexDirection:'column',
                  gap:12,
                  boxShadow:'0 1px 3px rgba(0,0,0,0.1)',
                  opacity:p.status === "En attente d'envoie" ? 0.7 : 1
                }}
                onMouseEnter={(e) => {
                  if (p.status !== "En attente d'envoie") {
                    e.currentTarget.style.borderColor = '#0366d6'
                    e.currentTarget.style.boxShadow = '0 10px 25px rgba(3, 102, 214, 0.15)'
                    e.currentTarget.style.transform = 'translateY(-4px)'
                  }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = '#e5e7eb'
                  e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)'
                  e.currentTarget.style.transform = 'translateY(0)'
                }}
              >
                {/* Header: Date et Type */}
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'start'}}>
                  <div>
                    <div style={{fontSize:12,color:'#6b7280',fontWeight:600}}>DATE</div>
                    <div style={{fontSize:18,fontWeight:700,color:'var(--text)'}}>
                      {p.date ? new Date(dateKey(p.date) + 'T12:00:00').toLocaleDateString('fr-FR', {month:'short', day:'numeric'}) : '—'}
                    </div>
                    {(p.startTime || p.ebrigade_start_time) && (
                      <div style={{fontSize:12,color:'#6b7280',marginTop:2}}>
                        {slotStart(p.startTime || p.ebrigade_start_time)}
                        {(p.endTime || p.ebrigade_end_time) ? ` → ${slotStart(p.endTime || p.ebrigade_end_time)}` : ''}
                      </div>
                    )}
                  </div>
                  <div style={{textAlign:'right'}}>
                    <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:4}}>STATUT</div>
                    {renderStatusBadge(p.status)}
                  </div>
                </div>

                {/* Type et Analytique */}
                <div>
                  <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:4}}>TYPE</div>
                  <div style={{fontSize:14,fontWeight:600,color:'var(--text)'}}>{p.pay_type || '—'}</div>
                </div>

                <div>
                  <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:4}}>ANALYTIQUE</div>
                  <div style={{fontSize:14,fontWeight:600,color:'#0366d6'}}>
                    {p.analytic_name || p.analytic_code || '—'}
                  </div>
                </div>

                {/* Heures et Montants si remplis */}
                {isFilled(p) && (
                  <div style={{padding:12,background:'#eff6ff',borderRadius:8,border:'1px solid #bfdbfe'}}>
                    <div style={{fontSize:11,color:'#0366d6',fontWeight:600,marginBottom:6}}>📋 DONNÉES SAISIES</div>
                    <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,fontSize:12}}>
                      {p.hours_actual != null && <div><div style={{color:'#6b7280'}}>Heures réelles</div><div style={{fontWeight:600,color:'var(--text)'}}>{p.hours_actual}h</div></div>}
                      {p.garde_hours != null && <div><div style={{color:'#6b7280'}}>Heures garde</div><div style={{fontWeight:600,color:'var(--text)'}}>{p.garde_hours}h</div></div>}
                      {p.sortie_hours != null && <div><div style={{color:'#6b7280'}}>Heures sortie</div><div style={{fontWeight:600,color:'var(--text)'}}>{p.sortie_hours}h</div></div>}
                      {Number(p.overtime_hours) > 0 && <div><div style={{color:'#6b7280'}}>Heures supp</div><div style={{fontWeight:600,color:'#f97316'}}>{p.overtime_hours}h</div></div>}
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div style={{display:'flex',gap:8,marginTop:'auto'}}>
                  {p.pdf_url && (
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation()
                        try {
                          await openAuthenticatedUrl(p.pdf_url)
                        } catch (err) {
                          alert(err.message || 'Impossible d\'ouvrir le PDF')
                        }
                      }}
                      style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center',gap:4,padding:'8px 12px',borderRadius:6,background:'#dbeafe',color:'#0366d6',textDecoration:'none',cursor:'pointer',fontSize:13,fontWeight:600,border:'1px solid #93c5fd',transition:'all 0.2s'}}
                      onMouseEnter={(e)=>{e.currentTarget.style.background='#bfdbfe';e.currentTarget.style.borderColor='#60a5fa'}}
                      onMouseLeave={(e)=>{e.currentTarget.style.background='#dbeafe';e.currentTarget.style.borderColor='#93c5fd'}}
                    >
                      <span>📄</span> PDF
                    </button>
                  )}
                  <button
                    onClick={(e)=>{ e.stopPropagation(); openEdit(p) }}
                    style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center',gap:4,padding:'8px 12px',borderRadius:6,background:p.isActivity ? '#dbeafe' : (p.status === "En attente d'envoie" ? '#f3f4f6' : '#e0e7ff'),color:p.isActivity ? '#0366d6' : (p.status === "En attente d'envoie" ? '#9ca3af' : '#4f46e5'),border:p.isActivity ? '1px solid #93c5fd' : (p.status === "En attente d'envoie" ? '1px solid #e5e7eb' : '1px solid #c7d2fe'),cursor:'pointer',fontSize:13,fontWeight:600,transition:'all 0.2s',opacity:p.status === "En attente d'envoie" && !p.isActivity ? 0.8 : 1}}
                    onMouseEnter={(e)=>{if(p.status !== "En attente d'envoie"){e.currentTarget.style.background=p.isActivity ? '#bfdbfe' : '#c7d2fe';e.currentTarget.style.borderColor=p.isActivity ? '#60a5fa' : '#a5b4fc'}}}
                    onMouseLeave={(e)=>{if(p.status !== "En attente d'envoie"){e.currentTarget.style.background=p.isActivity ? '#dbeafe' : '#e0e7ff';e.currentTarget.style.borderColor=p.isActivity ? '#93c5fd' : '#c7d2fe'}}}
                  >
                    <span>{p.isActivity ? '✏️' : (p.status === "En attente d'envoie" ? '👁️' : '✏️')}</span> {p.isActivity ? 'Déclarer heures' : (p.status === "En attente d'envoie" ? 'Consulter' : 'Voir')}
                  </button>
                </div>

                {/* Blocage warning */}
                {p.status === "En attente d'envoie" && <div style={{marginTop:6, fontSize:12, color:'#9ca3af', fontWeight:600, textAlign:'center'}}>🔒 En attente d'envoie</div>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit / View modal */}
      {editing && (
        <>
          {console.log('[Modal] OPENED - editing state:', {
            id: editing.id,
            pay_type: editing.pay_type,
            analytic_name: editing.analytic_name,
            ebrigade_activity_type: editing.ebrigade_activity_type,
            sortie_hours: editing.sortie_hours,
            role: role,
            isActivity: editing.isActivity,
          })}
          {console.log('[Modal] Detection results:', {
            payTypeLower: _editPayTypeLower,
            editingIsGarde: editingIsGarde,
            editingIsPermanence: editingIsPermanence,
            editingIsAPS: editingIsAPS,
          })}
        <div className="prestation-edit-overlay" style={{position:'fixed',left:0,top:0,right:0,bottom:0,background:'rgba(0,0,0,0.4)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000,padding:20}}>
          <div className="prestation-edit-panel" style={{width:'100%',maxWidth:800,background:'var(--card, #fff)',borderRadius:12,boxShadow:'0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',display:'flex',flexDirection:'column',maxHeight:'90vh',overflow:'hidden',color:'var(--text, #1f2937)'}}>
            <div className="prestation-edit-header" style={{padding:24,borderBottom:'1px solid var(--border, #e5e7eb)',flexShrink:0}}>
              <h3 style={{margin:0,fontSize:20,fontWeight:700,color:'var(--text, #1f2937)'}}>{
                (() => {
                  // For new prestations (activities)
                  if (!editing.id) return `✏️ Déclarer mes heures`
                  // Prefer showing the prestation reference (`request_ref`) as a 5-digit code when available
                  const ref = '#' + editing.id
                  if (role === 'admin') return `📋 Détails demande ${ref}`
                  if (["En attente d'envoie", "En attente d'approbation", 'Envoyé à la facturation', 'Facturé', 'Payé'].includes(editing.status)) return `👁️ Consulter prestation ${ref}`
                  return `✏️ Modifier prestation ${ref}`
                })()
              }</h3>
            </div>

            <div className="prestation-edit-body" style={{padding:24,overflow:'auto',flex:1,WebkitOverflowScrolling:'touch'}}>

            {["En attente d'envoie", "En attente d'approbation", 'Envoyé à la facturation', 'Facturé', 'Payé'].includes(editing.status) && role !== 'admin' && (
              <div style={{padding:12,background: (editing.status === 'Envoyé à la facturation' || editing.status === 'Facturé' || editing.status === 'Payé') ? '#dcfce7' : editing.status === "En attente d'approbation" ? '#ede9fe' : '#fef3c7',border:`1px solid ${(editing.status === 'Envoyé à la facturation' || editing.status === 'Facturé' || editing.status === 'Payé') ? '#86efac' : editing.status === "En attente d'approbation" ? '#c4b5fd' : '#fcd34d'}`,borderRadius:6,marginBottom:12,color: (editing.status === 'Envoyé à la facturation' || editing.status === 'Facturé' || editing.status === 'Payé') ? '#166534' : editing.status === "En attente d'approbation" ? '#5b21b6' : '#92400e',fontSize:13}}>
                <strong>{editing.status === 'Facturé' ? '✅ Cette prestation a été facturée' : editing.status === 'Payé' ? '✅ Cette prestation a été payée' : editing.status === 'Envoyé à la facturation' ? '✅ Cette prestation a été envoyée à la facturation' : editing.status === "En attente d'approbation" ? "🔒 Cette prestation est en attente d'approbation" : "🔒 Cette demande est en attente d'envoie"}</strong> — Vous pouvez consulter les informations mais vous ne pouvez plus les modifier.
              </div>
            )}

            {["En attente d'envoie", "En attente d'approbation", 'Envoyé à la facturation', 'Facturé', 'Payé'].includes(editing.status) && role !== 'admin' ? (
              // User read-only view for blocked prestations: show submitted values with styled sections
              <div className="edit-grid" style={{gridTemplateColumns:'1fr',gap:16}}>
                {console.log('[PrestationsTable] Rendering READ-ONLY view for blocked prestation. role:', role)}
                {/* User & Document Info */}
                <div style={{padding:12,border:'1px solid var(--border, #e5e7eb)',borderRadius:8,background:'var(--surface-muted, #f9fafb)'}}>
                  <div className="prestation-edit-fields" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                    <div>
                      <div style={{fontSize:12,color:'var(--muted, #6b7280)',fontWeight:600,marginBottom:6}}>UTILISATEUR</div>
                      <div style={{fontSize:15,color:'var(--text, #1f2937)'}}>{editing.user_email || editing.email || '-'}</div>
                    </div>
                    <div>
                      <div style={{fontSize:12,color:'var(--muted, #6b7280)',fontWeight:600,marginBottom:6}}>DATE</div>
                      <div style={{fontSize:15,color:'var(--text, #1f2937)'}}>{editing.date || '-'}</div>
                    </div>
                    <div>
                      <div style={{fontSize:12,color:'var(--muted, #6b7280)',fontWeight:600,marginBottom:6}}>TYPE</div>
                      <div style={{fontSize:15,color:'var(--text, #1f2937)'}}>{editing.pay_type || '-'}</div>
                    </div>
                    <div>
                      <div style={{fontSize:12,color:'var(--muted, #6b7280)',fontWeight:600,marginBottom:6}}>ANALYTIQUE</div>
                      <div style={{fontSize:15,color:'var(--text, #1f2937)'}}>{editing.analytic_name || editing.analytic_code || '-'}</div>
                    </div>
                    <div>
                      <div style={{fontSize:12,color:'var(--muted, #6b7280)',fontWeight:600,marginBottom:6}}>STATUT</div>
                      <div style={{fontSize:15,fontWeight:600,color:'#f59e0b'}}>{editing.status || '-'}</div>
                    </div>
                  </div>
                </div>

                {/* Section Heures */}
                <div style={{padding:12,border:'1px solid var(--border, #e5e7eb)',borderRadius:8,background:'var(--surface-muted, #f9fafb)'}}>
                  <div style={{fontWeight:700,marginBottom:12,fontSize:14,color:'var(--text, #1f2937)'}}>📊 Heures de travail</div>
                  <div className="prestation-edit-fields" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                    {editing.hours_actual !== null && editing.hours_actual !== undefined && (
                      <div>
                        <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>HEURES RÉELLES</div>
                        <div style={{fontSize:15,color:'var(--text)',fontWeight:500}}>{editing.hours_actual}</div>
                      </div>
                    )}
                    {editing.garde_hours !== null && editing.garde_hours !== undefined && (
                      <div>
                        <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>HEURES GARDE</div>
                        <div style={{fontSize:15,color:'var(--text)',fontWeight:500}}>{editing.garde_hours}</div>
                      </div>
                    )}
                    {editing.sortie_hours !== null && editing.sortie_hours !== undefined && (
                      <div>
                        <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>HEURES SORTIE</div>
                        <div style={{fontSize:15,color:'var(--text)',fontWeight:500}}>{editing.sortie_hours}</div>
                      </div>
                    )}
                    {Number(editing.overtime_hours) > 0 && (
                      <div>
                        <div style={{fontSize:12,color:'#f97316',fontWeight:600,marginBottom:6}}>HEURES SUPPLÉMENTAIRES</div>
                        <div style={{fontSize:15,color:'#f97316',fontWeight:600}}>{editing.overtime_hours}</div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Section Montants - affiche seulement le montant du rôle de l'utilisateur */}
                {(ratePreview?.estimated_infi || ratePreview?.estimated_med || confirmPreview?.estimated_infi || confirmPreview?.estimated_med || editing.remuneration_infi || editing.remuneration_med) && !_editPayTypeLower.includes('rmp') && (
                  <div style={{padding:12,border:'1px solid #e5e7eb',borderRadius:8,background:'var(--row-alt)'}}>
                    <div style={{fontWeight:700,marginBottom:12,fontSize:14,color:'var(--text)'}}>💶 Montants</div>
                    {(() => {
                      // Priorité au recalcul (heures supp incluses), puis au récap de saisie, puis au montant stocké.
                      const amountSource = (ratePreview?.estimated_infi != null || ratePreview?.estimated_med != null)
                        ? ratePreview
                        : confirmPreview
                      let isMed, isInfi
                      if (amountSource?.isMed !== undefined || amountSource?.isInfi !== undefined) {
                        isMed = amountSource?.isMed === true
                        isInfi = amountSource?.isInfi === true
                      } else {
                        const roleLower = (professionRoleOrNull(editing.user_role) || professionRoleOrNull(clientRole) || professionRoleOrNull(role) || '').toLowerCase()
                        isMed = roleLower.includes('med')
                        isInfi = roleLower.includes('infi')
                      }
                      const showInfi = isInfi || (!isInfi && !isMed)
                      const showMed  = isMed  || (!isInfi && !isMed)
                      const infiVal = amountSource?.estimated_infi ?? editing.remuneration_infi
                      const medVal  = amountSource?.estimated_med  ?? editing.remuneration_med
                      const otInfi = Number(amountSource?.overtime_amount_infi || 0)
                      const otMed = Number(amountSource?.overtime_amount_med || 0)
                      const otHours = Number(editing.overtime_hours || 0)
                      return (
                        <div style={{display:'grid',gridTemplateColumns:'1fr',gap:12}}>
                          {showInfi && infiVal != null && (
                            <div>
                              <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>MONTANT INFIRMIER</div>
                              <div style={{fontSize:15,fontWeight:600,color:'#10b981'}}>{infiVal} €</div>
                              {otHours > 0 && otInfi > 0 && (
                                <div style={{fontSize:12,color:'#c2410c',marginTop:4}}>dont {otHours} h supp. : {otInfi} €</div>
                              )}
                            </div>
                          )}
                          {showMed && medVal != null && (
                            <div>
                              <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>MONTANT MÉDECIN</div>
                              <div style={{fontSize:15,fontWeight:600,color:'#10b981'}}>{medVal} €</div>
                              {otHours > 0 && otMed > 0 && (
                                <div style={{fontSize:12,color:'#c2410c',marginTop:4}}>dont {otHours} h supp. : {otMed} €</div>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })()}
                  </div>
                )}

                {/* Section Commentaires */}
                {editing.comments && (
                  <div style={{padding:12,border:'1px solid #e5e7eb',borderRadius:8,background:'var(--row-alt)'}}>
                    <div style={{fontWeight:700,marginBottom:8,fontSize:14,color:'var(--text)'}}>💬 Commentaires</div>
                    <div style={{whiteSpace:'pre-wrap',fontSize:14,color:'var(--text-secondary)',lineHeight:'1.5'}}>{editing.comments}</div>
                  </div>
                )}

                {/* Section Notes de frais (view-only) */}
                {(() => {
                  const viewExpenses = editing.expenses && editing.expenses.length > 0
                    ? editing.expenses.filter(e => Number(e.amount||0) > 0)
                    : (editing.expense_amount || editing.expense_comment || editing.proof_image)
                      ? [{amount: editing.expense_amount, comment: editing.expense_comment, proof_image: editing.proof_image}]
                      : []
                  if (viewExpenses.length === 0) return null
                  return (
                    <div style={{padding:12,border:'1px solid #f59e0b',borderRadius:8,background:'var(--thead-bg)'}}>
                      <div style={{fontWeight:700,marginBottom:12,fontSize:14,color:'#92400e'}}>🧾 Notes de frais</div>
                      {viewExpenses.map((exp, idx) => (
                        <div key={idx} style={{marginBottom:10,paddingBottom:10,borderBottom: idx<viewExpenses.length-1?'1px dashed #fcd34d':'none'}}>
                          <div style={{fontSize:12,fontWeight:700,color:'#b45309',marginBottom:6}}>Note #{idx+1}</div>
                          <div style={{display:'grid',gap:8}}>
                            {exp.amount && (
                              <div>
                                <div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:4}}>MONTANT</div>
                                <div style={{fontSize:15,fontWeight:600,color:'#d97706'}}>{exp.amount} €</div>
                              </div>
                            )}
                            {exp.comment && (
                              <div>
                                <div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:4}}>COMMENTAIRE</div>
                                <div style={{fontSize:14,color:'#92400e'}}>{exp.comment}</div>
                              </div>
                            )}
                            {exp.proof_image && (
                              <div>
                                <div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:4}}>📸 JUSTIFICATIF</div>
                                <a href={exp.proof_image} target="_blank" rel="noopener noreferrer">
                                  <img src={exp.proof_image} alt="ticket" style={{maxWidth:'100%',maxHeight:220,border:'2px solid #fcd34d',borderRadius:6,display:'block',cursor:'pointer'}} />
                                </a>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                      {viewExpenses.length > 1 && (
                        <div style={{textAlign:'right',fontWeight:700,color:'#b45309',fontSize:13,marginTop:4}}>
                          Total: {viewExpenses.reduce((s,e)=>s+Number(e.amount||0),0).toFixed(2)} €
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>
            ) : (
              // existing editable form for non-admin and activities
              <div className="edit-grid" style={{gridTemplateColumns:'1fr',gap:16}}>
                {console.log('[PrestationsTable] Rendering EDITABLE view. role:', role, 'isActivity:', editing.isActivity)}
                {/* Section Heures */}
                <div style={{padding:12,border:'1px solid #e5e7eb',borderRadius:8,background:'var(--row-alt)'}}>
                  <div style={{fontWeight:700,marginBottom:12,fontSize:14,color:'var(--text)'}}>📊 Heures de travail</div>
                  
                  {/* For Garde activities: show eBrigade calculated hours and user inputs */}
                  {editingIsGarde && (
                    <div className="prestation-edit-fields" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                      {/* Read-only: Total hours from eBrigade - only if available */}
                      {resolveEbrigadeDurationHours(editing) && (
                        <div style={{padding:10,background:'#eff6ff',borderRadius:6,border:'1px solid #bfdbfe'}}>
                          <div style={{fontSize:12,color:'#0366d6',fontWeight:600,marginBottom:6}}>📅 HEURES TOTALES (eBrigade)</div>
                          <div style={{fontSize:16,fontWeight:700,color:'#0366d6'}}>{resolveEbrigadeDurationHours(editing)}h</div>
                          <div style={{fontSize:11,color:'#0366d6',marginTop:4}}>Calculé depuis {editing.ebrigade_start_time || '—'} à {editing.ebrigade_end_time || '—'}</div>
                        </div>
                      )}
                      
                      {/* User inputs for sortie hours - always show for garde */}
                      <label style={{display:'flex',flexDirection:'column'}}>
                        <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>HEURES SORTIE</div>
                        <input className="prestation-edit-input" type="number" inputMode="decimal" value={editing.sortie_hours ?? ''} onChange={e=>{ setEditing({...editing, sortie_hours: e.target.value ? Number(e.target.value) : null}); }} style={{padding:'8px 10px',borderRadius:6,border:'1px solid #d1d5db',fontSize:16}} />
                        <div style={{fontSize:11,color:'#10b981',marginTop:6,fontWeight:600,lineHeight:1.4,wordBreak:'break-word'}}>💰 {ratePreview && ratePreview.rates && ratePreview.rates.detailed ? (ratePreview.rates.detailed.sortie_infi ? ratePreview.rates.detailed.sortie_infi+' €/h (infi) • '+ratePreview.rates.detailed.sortie_med+' €/h (med)' : ratePreview.rates.infi+' €/h • '+ratePreview.rates.med+' €/h') : '—'}</div>
                      </label>
                      
                      {/* Auto-calculated garde / heures sup — même logique que l'encodage manuel */}
                      {resolveEbrigadeDurationHours(editing) && editing.sortie_hours !== null && editing.sortie_hours !== undefined && (() => {
                        const dur = resolveEbrigadeDurationHours(editing)
                        const split = splitGardeSortieHours(dur, editing.sortie_hours)
                        if (!split) return null
                        if (split.overtime_hours > 0) {
                          return (
                            <div style={{padding:10,background:'#fff7ed',borderRadius:6,border:'1px solid #fed7aa',gridColumn:'1 / -1'}}>
                              <div style={{fontSize:12,color:'#c2410c',fontWeight:600,marginBottom:6}}>⚠️ HEURES SUP (Auto)</div>
                              <div style={{fontSize:13,color:'#c2410c'}}>Sortie: {split.sortie_hours.toFixed(2)}h</div>
                              <div style={{fontSize:13,color:'#c2410c'}}>Garde: 0h</div>
                              <div style={{fontSize:15,fontWeight:700,color:'#f97316',marginTop:4}}>Supp: +{split.overtime_hours.toFixed(2)}h</div>
                              <div style={{fontSize:11,color:'#c2410c',marginTop:2}}>
                                {Number(editing.sortie_hours).toFixed(2)}h saisi = {split.sortie_hours.toFixed(2)}h sortie + {split.overtime_hours.toFixed(2)}h sup
                              </div>
                            </div>
                          )
                        }
                        return (
                          <div style={{padding:10,background:'#f0fdf4',borderRadius:6,border:'1px solid #bbf7d0'}}>
                            <div style={{fontSize:12,color:'#15803d',fontWeight:600,marginBottom:6}}>🧮 HEURES GARDE (Calculées)</div>
                            <div style={{fontSize:16,fontWeight:700,color:'#15803d'}}>{split.garde_hours.toFixed(2)}h</div>
                            <div style={{fontSize:11,color:'#15803d',marginTop:4}}>= {dur}h (total) − {split.sortie_hours}h (sortie)</div>
                          </div>
                        )
                      })()}
                    </div>
                  )}
                  
                  {/* For other activity types */}
                  {!editingIsGarde && (
                    <div className="prestation-edit-fields" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                      <label style={{display:'flex',flexDirection:'column'}}>
                        <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>HEURES RÉELLES</div>
                        <input className="prestation-edit-input" type="number" inputMode="decimal" value={editing.hours_actual ?? ''} onChange={e=>setEditing({...editing, hours_actual: e.target.value ? Number(e.target.value) : null})} style={{padding:'8px 10px',borderRadius:6,border:'1px solid #d1d5db',fontSize:16}} />
                      </label>
                      <label style={{display:'flex',flexDirection:'column'}}>
                        <div style={{fontSize:12,color:'#f97316',fontWeight:600,marginBottom:6}}>HEURES SUPPLÉMENTAIRES</div>
                        <input className="prestation-edit-input" type="number" inputMode="decimal" value={editing.overtime_hours ?? ''} onChange={e=>setEditing({...editing, overtime_hours: e.target.value ? Number(e.target.value) : null})} style={{padding:'8px 10px',borderRadius:6,border:'1px solid #fed7aa',fontSize:16}} />
                      </label>
                      {/* Forfait déplacement (activé sur l'activité ou APS historique) */}
                      {showTravelAllowance && (
                        <div style={{display:'flex',flexDirection:'column'}}>
                          <div style={{fontSize:12,color:'#0891b2',fontWeight:600,marginBottom:6}}>🚗 FORFAIT DÉPLACEMENT</div>
                          <select
                            className="prestation-edit-input"
                            value={editing.travel_zone ?? ''}
                            onChange={e => {
                              const zoneValue = e.target.value
                              const zones = [
                                { value: '', label: '— Sélectionner une zone —', amount: null },
                                { value: 'brabant_wallon', label: 'Brabant Wallon', amount: 30 },
                                { value: 'liege_hainaut_namur', label: 'Liège / Hainaut / Namur', amount: 60 },
                                { value: 'luxembourg', label: 'Luxembourg', amount: 100 },
                              ]
                              const zone = zones.find(z => z.value === zoneValue)
                              setEditing({...editing, travel_zone: zoneValue, travel_allowance: zone?.amount ?? 0})
                            }}
                            style={{padding:'8px 10px',borderRadius:6,border:'1px solid #a5f3fc',fontSize:16,background:'var(--card)',color:'#1e3a8a',fontWeight:500}}
                          >
                            <option value="">— Sélectionner une zone —</option>
                            <option value="brabant_wallon">Brabant Wallon — 30 €</option>
                            <option value="liege_hainaut_namur">Liège / Hainaut / Namur — 60 €</option>
                            <option value="luxembourg">Luxembourg — 100 €</option>
                          </select>
                          {editing.travel_zone && editing.travel_allowance > 0 && (
                            <div style={{marginTop:6,fontSize:13,color:'#1d4ed8',fontWeight:600}}>✅ Forfait déplacement : {editing.travel_allowance} €</div>
                          )}
                        </div>
                      )}
                      {/* Optional garde hours — never for simple / permanence / APS forms */}
                      {!editingIsPermanence && !editingIsSimpleForm && (
                        <label style={{display:'flex',flexDirection:'column'}}>
                          <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>HEURES GARDE (si applicable)</div>
                          <input className="prestation-edit-input" type="number" inputMode="decimal" value={editing.garde_hours ?? ''} onChange={e=>setEditing({...editing, garde_hours: e.target.value ? Number(e.target.value) : null})} style={{padding:'8px 10px',borderRadius:6,border:'1px solid #d1d5db',fontSize:16}} />
                        </label>
                      )}
                    </div>
                  )}
                </div>

                {/* Section Montants — masquée pour simple (calcul auto via estimate) */}
                { !editingIsPermanence && !editingIsGarde && !editingIsSimpleForm && !editingIsRMP && (
                  <div style={{padding:12,border:'1px solid #e5e7eb',borderRadius:8,background:'var(--row-alt)'}}>
                    <div style={{fontWeight:700,marginBottom:12,fontSize:14,color:'var(--text)'}}>💶 Montants</div>
                    <div className="prestation-edit-fields" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                      <label style={{display:'flex',flexDirection:'column'}}>
                        <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>MONTANT INFIRMIER</div>
                        <input className="prestation-edit-input" type="number" inputMode="decimal" step="0.01" value={editing.remuneration_infi ?? ''} onChange={e=>setEditing({...editing, remuneration_infi: e.target.value ? Number(e.target.value) : null})} style={{padding:'8px 10px',borderRadius:6,border:'1px solid #d1d5db',fontSize:16}} placeholder="0.00" />
                      </label>
                      <label style={{display:'flex',flexDirection:'column'}}>
                        <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>MONTANT MÉDECIN</div>
                        <input className="prestation-edit-input" type="number" inputMode="decimal" step="0.01" value={editing.remuneration_med ?? ''} onChange={e=>setEditing({...editing, remuneration_med: e.target.value ? Number(e.target.value) : null})} style={{padding:'8px 10px',borderRadius:6,border:'1px solid #d1d5db',fontSize:16}} placeholder="0.00" />
                      </label>
                    </div>
                  </div>
                )}

                {/* Section Commentaires */}
                <div style={{padding:12,border:'1px solid #e5e7eb',borderRadius:8,background:'var(--row-alt)'}}>
                  <label style={{display:'flex',flexDirection:'column'}}>
                    <div style={{fontWeight:700,marginBottom:8,fontSize:14,color:'var(--text)'}}>💬 Commentaires</div>
                    <textarea
                      value={editing.comments || ''}
                      onChange={e=>setEditing({...editing, comments: e.target.value})}
                      placeholder="Ajouter un commentaire sur cette prestation..."
                      style={{display:'block',width:'100%',minHeight:80,padding:10,border:'1px solid #d1d5db',borderRadius:6,resize:'vertical',fontFamily:'inherit',fontSize:16}}
                    />
                  </label>
                </div>

                {/* Section Notes de frais (multiple) */}
                <div style={{padding:12,border:'1px solid #f59e0b',borderRadius:8,background:'var(--thead-bg)'}}>
                  <div className="prestation-edit-expense-head" style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12,gap:10,flexWrap:'wrap'}}>
                    <div style={{fontWeight:700,fontSize:14,color:'#92400e'}}>🧾 Notes de frais (si applicable)</div>
                    <button
                      type="button"
                      className="prestation-edit-touch-btn"
                      onClick={()=>setEditing({...editing, expenses: [...(editing.expenses||[]), {amount:'', comment:'', proof_image:null}]})}
                      style={{padding:'10px 14px',background:'#f59e0b',color:'#fff',border:'none',borderRadius:8,cursor:'pointer',fontWeight:600,fontSize:14,minHeight:44}}
                    >+ Ajouter une note</button>
                  </div>

                  {(!editing.expenses || editing.expenses.length === 0) && (
                    <div style={{fontSize:13,color:'#b45309',fontStyle:'italic'}}>Aucune note de frais. Cliquez sur « + Ajouter une note » si nécessaire.</div>
                  )}

                  {(editing.expenses||[]).map((exp, idx) => (
                    <div key={idx} style={{padding:10,background:'var(--card)',borderRadius:6,border:'1px solid #fcd34d',marginBottom:10,position:'relative'}}>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8,gap:8}}>
                        <div style={{fontSize:12,fontWeight:700,color:'#92400e'}}>Note #{idx+1}</div>
                        <button
                          type="button"
                          className="prestation-edit-touch-btn"
                          onClick={()=>{
                            const next = (editing.expenses||[]).filter((_,i)=>i!==idx)
                            setEditing({...editing, expenses: next})
                          }}
                          style={{padding:'8px 12px',background:'#fee2e2',color:'#991b1b',border:'1px solid #fca5a5',borderRadius:6,cursor:'pointer',fontSize:13,fontWeight:600,minHeight:40}}
                        >✕ Supprimer</button>
                      </div>
                      <div className="prestation-edit-fields" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,marginBottom:8}}>
                        <label style={{display:'flex',flexDirection:'column'}}>
                          <div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:4}}>MONTANT (€)</div>
                          <input
                            className="prestation-edit-input"
                            type="number" step="0.01" inputMode="decimal"
                            value={exp.amount ?? ''}
                            onChange={e=>{
                              const next = (editing.expenses||[]).map((x,i)=>i===idx?{...x,amount:e.target.value?Number(e.target.value):''}:x)
                              setEditing({...editing, expenses: next})
                            }}
                            style={{padding:'8px 10px',borderRadius:6,border:'1px solid #fcd34d',fontSize:16}}
                            placeholder="0.00"
                          />
                        </label>
                        <label style={{display:'flex',flexDirection:'column'}}>
                          <div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:4}}>RAISON / COMMENTAIRE {Number(exp.amount||0)>0 && <span style={{color:'#dc2626'}}>*</span>}</div>
                          <input
                            className="prestation-edit-input"
                            value={exp.comment||''}
                            onChange={e=>{
                              const next = (editing.expenses||[]).map((x,i)=>i===idx?{...x,comment:e.target.value}:x)
                              setEditing({...editing, expenses: next})
                            }}
                            style={{padding:'8px 10px',borderRadius:6,border: Number(exp.amount||0)>0&&!exp.comment?.trim()?'1px solid #dc2626':'1px solid #fcd34d',fontSize:16}}
                            placeholder="Ex: Transport, fournitures..."
                          />
                          {Number(exp.amount||0)>0&&!exp.comment?.trim()&&<div style={{fontSize:11,color:'#dc2626',marginTop:3}}>Obligatoire</div>}
                        </label>
                      </div>
                      <div>
                        <div style={{fontWeight:600,marginBottom:4,fontSize:12,color:'#92400e'}}>📸 JUSTIFICATIF {Number(exp.amount||0)>0 && <span style={{color:'#dc2626'}}>*</span>}</div>
                        {!exp.proof_image && (
                          <input type="file" accept="image/*,application/pdf" style={{fontSize:16,width:'100%'}} onChange={async (e)=>{
                            const f = e.target.files && e.target.files[0]
                            if (!f) return
                            try {
                              const { dataUrl, name } = await readProofAsDataUrl(f)
                              const next = (editing.expenses||[]).map((x,i)=>i===idx?{...x,proof_image:dataUrl,proof_name:name}:x)
                              setEditing({...editing, expenses: next})
                            } catch (err) {
                              alert(err.message || 'Impossible de lire le fichier')
                              e.target.value = ''
                            }
                          }} />
                        )}
                        {Number(exp.amount||0)>0&&!exp.proof_image&&<div style={{fontSize:11,color:'#dc2626',marginTop:3}}>Obligatoire si montant renseigné</div>}
                        {exp.proof_image && (
                          <div style={{marginTop:6}}>
                            {exp.proof_image.startsWith('data:application/pdf') ? (
                              <div style={{padding:'10px 12px',background:'#fff7ed',border:'2px solid #fcd34d',borderRadius:6,display:'flex',alignItems:'center',gap:8,marginBottom:6}}>
                                <span style={{fontSize:20}}>📄</span>
                                <span style={{fontSize:13,color:'#92400e',fontWeight:600,wordBreak:'break-all'}}>{exp.proof_name || 'document.pdf'}</span>
                              </div>
                            ) : (
                              <img src={exp.proof_image} alt="ticket" style={{maxWidth:'100%',maxHeight:160,border:'2px solid #fcd34d',borderRadius:6,display:'block',marginBottom:6}} />
                            )}
                            <button
                              type="button"
                              className="prestation-edit-touch-btn"
                              onClick={()=>{
                                const next = (editing.expenses||[]).map((x,i)=>i===idx?{...x,proof_image:null,proof_name:null}:x)
                                setEditing({...editing, expenses: next})
                              }}
                              style={{padding:'10px 12px',background:'#fee2e2',color:'#991b1b',borderRadius:6,border:'1px solid #fca5a5',cursor:'pointer',fontWeight:600,fontSize:13,minHeight:40}}
                            >🗑️ Supprimer</button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {(editing.expenses||[]).length > 0 && (
                    <div style={{textAlign:'right',fontSize:13,fontWeight:700,color:'#b45309',marginTop:4}}>
                      Total notes de frais: {(editing.expenses||[]).reduce((s,e)=>s+Number(e.amount||0),0).toFixed(2)} €
                    </div>
                  )}
                </div>
              </div>
            )}
            </div>

            <div className="prestation-edit-footer" style={{display:'flex',justifyContent:'flex-end',gap:8,padding:'12px 24px',borderTop:'1px solid var(--border, #e5e7eb)',flexShrink:0,background:'var(--card, #fff)',flexWrap:'wrap'}}>
              {(() => {
                const locked = ["En attente d'envoie", "En attente d'approbation", 'Envoyé à la facturation', 'Facturé', 'Payé'].includes(editing.status)
                return (
                  <>
                    {role === 'admin' && editing.id && (
                      <button
                        className="prestation-edit-action"
                        onClick={async () => {
                          if (!confirm('Supprimer cette prestation ? Elle repassera au statut "À saisir" pour l\'utilisateur.')) return
                          const r = await fetch(`/api/admin/prestations/${editing.id}`, { method: 'DELETE' })
                          if (r.ok) {
                            setItems(prev => prev.filter(p => p.id !== editing.id))
                            setEditing(null)
                          } else {
                            alert('Erreur lors de la suppression')
                          }
                        }}
                        style={{marginRight:'auto',padding:'10px 14px',background:'#fee2e2',color:'#991b1b',border:'1px solid #fca5a5',borderRadius:8,cursor:'pointer',fontWeight:600,fontSize:14,minHeight:44}}
                      >🗑️ Supprimer</button>
                    )}
                    <button className="prestation-edit-action" onClick={handleCloseModal} disabled={saving} style={{padding:'10px 16px',minHeight:44,borderRadius:8,fontSize:15,fontWeight:600}}>{role === 'admin' || role === 'moderator' || locked ? 'Fermer' : 'Annuler'}</button>
                    {(role === 'admin' || role === 'moderator') && editing.id && (editing.status === "En attente d'approbation" || editing.status === "En attente d'envoie") && (
                      <button
                        className="prestation-edit-action"
                        disabled={saving}
                        onClick={async () => {
                          const nextStatus = role === 'admin' || editing.status === "En attente d'envoie"
                            ? "Envoyé à la facturation"
                            : "En attente d'envoie"
                          const msg = nextStatus === "Envoyé à la facturation"
                            ? 'Valider et envoyer à la facturation ?'
                            : 'Valider cette prestation ? Elle passera en "En attente d\'envoie".'
                          if (!confirm(msg)) return
                          setSaving(true)
                          try {
                            const r = await fetch(`/api/admin/prestations/${editing.id}`, {
                              method: 'PATCH',
                              headers: {'Content-Type':'application/json'},
                              body: JSON.stringify({ status: nextStatus })
                            })
                            if (!r.ok) throw new Error('Erreur validation')
                            window.location.reload()
                          } catch(e) {
                            alert(e.message || 'Erreur')
                            setSaving(false)
                          }
                        }}
                        style={{padding:'10px 16px',background:'#d1fae5',color:'#065f46',border:'1px solid #6ee7b7',borderRadius:8,cursor:'pointer',fontWeight:700,fontSize:14,minHeight:44}}
                      >✅ Valider</button>
                    )}
                    {role !== 'admin' && role !== 'moderator' && !locked && <button className="prestation-edit-action prestation-edit-primary" onClick={()=>saveEdit(false)} disabled={saving} style={{padding:'10px 16px',minHeight:44,borderRadius:8,fontSize:15,fontWeight:700,background:'#0366d6',color:'#fff',border:'none'}}>{saving ? 'Enregistrement...' : 'Enregistrer'}</button>}
                    {role === 'admin' && <button className="prestation-edit-action prestation-edit-primary" onClick={saveEdit} disabled={saving || locked} style={{padding:'10px 16px',minHeight:44,borderRadius:8,fontSize:15,fontWeight:700}}>{locked ? 'Non modifiable' : (saving ? 'Enregistrement...' : 'Enregistrer')}</button>}
                  </>
                )
              })()}
            </div>
          </div>
        </div>
        </>
      )}

      {/* ── Confirmation modal (separate overlay, mobile-friendly) ── */}
      {confirmOpen && confirmPreview && (
        <div style={{position:'fixed',left:0,top:0,right:0,bottom:0,background:'rgba(0,0,0,0.6)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:2000,padding:16}}>
          <style>{`@keyframes fadeUp{from{transform:translateY(24px);opacity:0}to{transform:translateY(0);opacity:1}}`}</style>
          <div style={{width:'100%',maxWidth:480,background:'var(--card)',borderRadius:16,boxShadow:'0 20px 60px rgba(0,0,0,0.3)',overflowY:'auto',maxHeight:'calc(100vh - 32px)',animation:'fadeUp 0.2s ease-out'}}>
            {/* Header */}
            <div style={{padding:'20px 20px 0 20px'}}>
              <h3 style={{margin:'0 0 4px 0',fontSize:18,fontWeight:800,color:'var(--text)',textAlign:'center'}}>✅ Récapitulatif</h3>
              <p style={{margin:'0 0 16px 0',fontSize:13,color:'#6b7280',textAlign:'center'}}>Vérifiez votre saisie avant de confirmer.</p>
            </div>

            <div style={{padding:'0 20px 20px 20px'}}>
              {/* Hours summary */}
              <div style={{background:'#f0f9ff',borderRadius:10,padding:14,marginBottom:14,border:'1px solid #bfdbfe'}}>
                <div style={{fontWeight:700,fontSize:13,color:'#1e40af',marginBottom:10,textTransform:'uppercase',letterSpacing:'0.04em'}}>Heures saisies</div>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
                  {confirmPreview.hours_actual > 0 && <div style={{fontSize:14}}><span style={{color:'#6b7280'}}>Heures réelles</span><br/><strong>{confirmPreview.hours_actual}h</strong></div>}
                  {confirmPreview.garde_hours > 0 && <div style={{fontSize:14}}><span style={{color:'#6b7280'}}>Garde</span><br/><strong>{confirmPreview.garde_hours}h</strong></div>}
                  {confirmPreview.sortie_hours > 0 && <div style={{fontSize:14}}><span style={{color:'#6b7280'}}>Sortie</span><br/><strong>{confirmPreview.sortie_hours}h</strong></div>}
                  {confirmPreview.overtime_hours > 0 && <div style={{fontSize:14}}><span style={{color:'#6b7280'}}>Heures supp.</span><br/><strong>{confirmPreview.overtime_hours}h</strong></div>}
                </div>
              </div>

              {/* Detailed breakdown — only when line rates/amounts are coherent */}
              {(() => {
                const showInfi = Number(confirmPreview.estimated_infi || 0) > 0 && (
                  Number(confirmPreview.garde_amount_infi || 0) > 0 ||
                  Number(confirmPreview.sortie_amount_infi || 0) > 0 ||
                  Number(confirmPreview.overtime_amount_infi || 0) > 0
                )
                const showMed = Number(confirmPreview.estimated_med || 0) > 0 && (
                  Number(confirmPreview.garde_amount_med || 0) > 0 ||
                  Number(confirmPreview.sortie_amount_med || 0) > 0 ||
                  Number(confirmPreview.overtime_amount_med || 0) > 0
                )
                const rateGardeInfi = confirmPreview.rates?.detailed?.garde_infi || confirmPreview.rates?.infi || 0
                const rateGardeMed = confirmPreview.rates?.detailed?.garde_med || confirmPreview.rates?.med || 0
                const rateSortieInfi = confirmPreview.rates?.detailed?.sortie_infi || rateGardeInfi || 0
                const rateSortieMed = confirmPreview.rates?.detailed?.sortie_med || rateGardeMed || 0
                return (
                  <>
                    {showInfi && (
                      <div style={{background:'#f0f9ff',borderRadius:10,padding:14,marginBottom:14,border:'1px solid #bfdbfe'}}>
                        <div style={{fontWeight:700,fontSize:13,color:'#1e40af',marginBottom:10,textTransform:'uppercase',letterSpacing:'0.04em'}}>Décomposition (infirmier)</div>
                        <div style={{fontSize:14,lineHeight:'1.8'}}>
                          {confirmPreview.garde_hours > 0 && Number(confirmPreview.garde_amount_infi || 0) > 0 && (
                            <div style={{display:'flex',justifyContent:'space-between'}}>
                              <span>Garde {confirmPreview.garde_hours}h × {rateGardeInfi}€</span>
                              <strong>{confirmPreview.garde_amount_infi}€</strong>
                            </div>
                          )}
                          {confirmPreview.sortie_hours > 0 && Number(confirmPreview.sortie_amount_infi || 0) > 0 && (
                            <div style={{display:'flex',justifyContent:'space-between'}}>
                              <span>Sortie {confirmPreview.sortie_hours}h × {rateSortieInfi}€</span>
                              <strong>{confirmPreview.sortie_amount_infi}€</strong>
                            </div>
                          )}
                          {confirmPreview.overtime_hours > 0 && Number(confirmPreview.overtime_amount_infi || 0) > 0 && (
                            <div style={{display:'flex',justifyContent:'space-between'}}>
                              <span>Supp. {confirmPreview.overtime_hours}h × {rateGardeInfi}€</span>
                              <strong>{confirmPreview.overtime_amount_infi}€</strong>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    {showMed && (
                      <div style={{background:'#fef3c7',borderRadius:10,padding:14,marginBottom:14,border:'1px solid #fde68a'}}>
                        <div style={{fontWeight:700,fontSize:13,color:'#92400e',marginBottom:10,textTransform:'uppercase',letterSpacing:'0.04em'}}>Décomposition (médecin)</div>
                        <div style={{fontSize:14,lineHeight:'1.8'}}>
                          {confirmPreview.garde_hours > 0 && Number(confirmPreview.garde_amount_med || 0) > 0 && (
                            <div style={{display:'flex',justifyContent:'space-between'}}>
                              <span>Garde {confirmPreview.garde_hours}h × {rateGardeMed}€</span>
                              <strong>{confirmPreview.garde_amount_med}€</strong>
                            </div>
                          )}
                          {confirmPreview.sortie_hours > 0 && Number(confirmPreview.sortie_amount_med || 0) > 0 && (
                            <div style={{display:'flex',justifyContent:'space-between'}}>
                              <span>Sortie {confirmPreview.sortie_hours}h × {rateSortieMed}€</span>
                              <strong>{confirmPreview.sortie_amount_med}€</strong>
                            </div>
                          )}
                          {confirmPreview.overtime_hours > 0 && Number(confirmPreview.overtime_amount_med || 0) > 0 && (
                            <div style={{display:'flex',justifyContent:'space-between'}}>
                              <span>Supp. {confirmPreview.overtime_hours}h × {rateGardeMed}€</span>
                              <strong>{confirmPreview.overtime_amount_med}€</strong>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    {!showInfi && !showMed && (
                      <div style={{background:'var(--row-alt)',borderRadius:10,padding:14,marginBottom:14,border:'1px solid #e5e7eb'}}>
                        <div style={{fontWeight:700,fontSize:13,color:'var(--text-secondary)',marginBottom:10,textTransform:'uppercase',letterSpacing:'0.04em'}}>Montants estimés</div>
                        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
                          {(confirmPreview.estimated_infi ?? 0) > 0 && <div style={{fontSize:14}}><span style={{color:'#6b7280'}}>Infirmier</span><br/><strong>{confirmPreview.estimated_infi} €</strong></div>}
                          {(confirmPreview.estimated_med ?? 0) > 0 && <div style={{fontSize:14}}><span style={{color:'#6b7280'}}>Médecin</span><br/><strong>{confirmPreview.estimated_med} €</strong></div>}
                        </div>
                      </div>
                    )}
                  </>
                )
              })()}

              {/* Expenses */}
              {(confirmPreview.expense_amount ?? 0) > 0 && (
                <div style={{background:'var(--thead-bg)',borderRadius:10,padding:14,marginBottom:14,border:'1px solid #fcd34d'}}>
                  <div style={{display:'flex',justifyContent:'space-between',fontSize:14}}>
                    <span style={{color:'#92400e',fontWeight:600}}>🧾 Notes de frais</span>
                    <strong style={{color:'#b45309'}}>{confirmPreview.expense_amount} €</strong>
                  </div>
                </div>
              )}

              {/* Total */}
              <div style={{background:'linear-gradient(135deg,#1e40af,#3b82f6)',borderRadius:12,padding:18,marginBottom:20,textAlign:'center',color:'#fff'}}>
                <div style={{fontSize:12,fontWeight:700,opacity:0.85,textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:6}}>Montant total estimé</div>
                <div style={{fontSize:32,fontWeight:900}}>{confirmPreview.estimated_total} €</div>
                <div style={{fontSize:11,opacity:0.75,marginTop:4}}>Cette estimation sera confirmée lors du traitement.</div>
              </div>

              {/* Buttons */}
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10}}>
                <button
                  onClick={()=>{ setConfirmOpen(false); setConfirmPreview(null); }}
                  disabled={saving}
                  style={{padding:'14px 0',background:'var(--row-alt)',color:'var(--text-secondary)',border:'1px solid #d1d5db',borderRadius:10,cursor:'pointer',fontWeight:700,fontSize:15}}
                >← Modifier</button>
                <button
                  onClick={confirmAndSave}
                  disabled={saving}
                  style={{padding:'14px 0',background:'linear-gradient(135deg,#059669,#10b981)',color:'#fff',border:'none',borderRadius:10,cursor:'pointer',fontWeight:700,fontSize:15,boxShadow:'0 4px 12px rgba(16,185,129,0.3)'}}
                >{saving ? '⏳ Envoi...' : '✅ Confirmer'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {deadlineModal && (
        <div style={{ position: 'fixed', left: 0, top: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2100, padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 480, background:'var(--card)', borderRadius: 16, boxShadow: '0 20px 60px rgba(0,0,0,0.3)', overflow: 'hidden' }}>
            <div style={{ padding: '24px 24px 16px' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 800, color: '#dc2626' }}>
                ⏰ {deadlineModal.title}
              </h3>
              <p style={{ margin: 0, fontSize: 14, color:'var(--text-secondary)', lineHeight: 1.6, whiteSpace: 'pre-line' }}>
                {deadlineModal.detail}
              </p>
            </div>
            <div style={{ padding: '0 24px 24px', display: 'grid', gap: 10 }}>
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.setItem('support_debloage_prefill', JSON.stringify({
                      date: deadlineModal.date || '',
                      activity: deadlineModal.activity || '',
                    }))
                  } catch { /* ignore */ }
                  setDeadlineModal(null)
                  handleCloseModal()
                  router.push('/support?type=debloage')
                }}
                style={{ padding: '14px 16px', background: 'linear-gradient(135deg,#2563eb,#1d4ed8)', color: '#fff', border: 'none', borderRadius: 10, cursor: 'pointer', fontWeight: 700, fontSize: 15 }}
              >
                📝 Demander un encodage manuel via le support
              </button>
              <button
                type="button"
                onClick={() => setDeadlineModal(null)}
                style={{ padding: '12px 16px', background:'var(--row-alt)', color:'var(--text-secondary)', border: '1px solid #d1d5db', borderRadius: 10, cursor: 'pointer', fontWeight: 600, fontSize: 14 }}
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
})

export default PrestationsTable
