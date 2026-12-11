import React, { useEffect, useState, useMemo } from 'react'
import { openAuthenticatedUrl } from '../hooks/useAuthenticatedBlobUrl'
import { normalizeGardeSortieBreakdown } from '../lib/gardeHours'

/** Pages visibles : 1 … courant±2 … dernière (évite 100+ boutons). */
function buildPaginationPages(current, total, siblingCount = 2) {
  if (total <= 1) return [1]
  if (total <= siblingCount * 2 + 5) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }
  const pages = new Set([1, total])
  for (let p = current - siblingCount; p <= current + siblingCount; p++) {
    if (p >= 1 && p <= total) pages.add(p)
  }
  const sorted = [...pages].sort((a, b) => a - b)
  const out = []
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('…')
    out.push(sorted[i])
  }
  return out
}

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

function inferDurationHours(prestation) {
  const explicit = Number(prestation?.ebrigade_duration_hours || 0)
  if (explicit > 0) return explicit

  const start = parseTimeToMinutes(prestation?.ebrigade_start_time)
  const end = parseTimeToMinutes(prestation?.ebrigade_end_time)
  if (start != null && end != null) {
    const delta = end >= start ? (end - start) : ((end + 24 * 60) - start)
    if (delta > 0) return delta / 60
  }

  const text = String(prestation?.ebrigade_activity_name || prestation?.analytic_name || '')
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

function normalizeBreakdown(prestation) {
  return normalizeGardeSortieBreakdown({
    durationHours: inferDurationHours(prestation),
    garde_hours: prestation?.garde_hours,
    sortie_hours: prestation?.sortie_hours,
    overtime_hours: prestation?.overtime_hours,
    hours_actual: prestation?.hours_actual,
  })
}

export default function AdminPrestationsSummary({ limit = 8, filterAnalyticIds = null }){
  const formatDate = (dateStr) => {
    if (!dateStr) return '-'
    const d = new Date(dateStr)
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  const formatDateTime = (dateStr) => {
    if (!dateStr) return '-'
    const d = new Date(dateStr)
    if (Number.isNaN(d.getTime())) return '-'
    return d.toLocaleString('fr-FR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [savingIds, setSavingIds] = useState({})
  const [statusFilter, setStatusFilter] = useState("En attente d'approbation")
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [userFilter, setUserFilter] = useState('')
  const [refusingId, setRefusingId] = useState(null)
  const [refusalReason, setRefusalReason] = useState('')
  const [estimatedAmounts, setEstimatedAmounts] = useState({})
  const [loadedIds, setLoadedIds] = useState(new Set())
  const [activityRates, setActivityRates] = useState({})
  const [activityNames, setActivityNames] = useState({})
  const [currentPage, setCurrentPage] = useState(1)
  const statuses = ["", "A saisir", "En attente d'approbation", "En attente d'envoie", "Envoyé à la facturation", "Facturé", "Annulé"]
  const [viewing, setViewing] = useState(null)
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false)
  const [bulkValidating, setBulkValidating] = useState(false)

  // Load activity rates when viewing a prestation
  useEffect(() => {
    if (viewing && !activityRates[viewing.id]) {
      loadActivityRates(viewing)
    }
  }, [viewing, activityRates])

  useEffect(()=>{ fetchItems() }, [])

  async function loadActivityRates(p) {
    try {
      const normalized = normalizeBreakdown(p)
      const r = await fetch('/api/prestations/estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hours_actual: p.hours_actual || 0,
          garde_hours: normalized.garde_hours,
          sortie_hours: normalized.sortie_hours,
          overtime_hours: normalized.overtime_hours,
          ebrigade_duration_hours: p.ebrigade_duration_hours || null,
          ebrigade_start_time: p.ebrigade_start_time || null,
          ebrigade_end_time: p.ebrigade_end_time || null,
          pay_type: p.pay_type,
          analytic_id: p.analytic_id,
          analytic_code: p.analytic_code || null,
          analytic_name: p.ebrigade_activity_name || p.analytic_name || null,
          user_email: p.user_email,
          expense_amount: p.expense_amount || 0
        })
      })
      if (r.ok) {
        const d = await r.json()
        setActivityRates(s => ({...s, [p.id]: d.rates}))
        setActivityNames(s => ({...s, [p.id]: d.activity_name}))
      }
    } catch (e) {
      console.error('load activity rates failed for', p.id, e)
    }
  }

  async function loadEstimatedAmounts(prestations) {
    setEstimatedAmounts(prev => {
      const newEstimates = { ...prev }
      prestations.forEach(async p => {
        if (!loadedIds.has(p.id)) {
          try {
            const normalized = normalizeBreakdown(p)
            const r = await fetch('/api/prestations/estimate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                hours_actual: p.hours_actual || 0,
                garde_hours: normalized.garde_hours,
                sortie_hours: normalized.sortie_hours,
                overtime_hours: normalized.overtime_hours,
                ebrigade_duration_hours: p.ebrigade_duration_hours || null,
                ebrigade_start_time: p.ebrigade_start_time || null,
                ebrigade_end_time: p.ebrigade_end_time || null,
                pay_type: p.pay_type,
                analytic_id: p.analytic_id,
                analytic_code: p.analytic_code || null,
                analytic_name: p.ebrigade_activity_name || p.analytic_name || null,
                user_email: p.user_email,
                expense_amount: p.expense_amount || 0,
                travel_allowance: p.travel_allowance || 0
              })
            })
            if (r.ok) {
              const d = await r.json()
              setEstimatedAmounts(s => ({...s, [p.id]: d.estimated_total}))
              setLoadedIds(s => new Set([...s, p.id]))
            }
          } catch (e) {
            console.error('load estimate failed for', p.id, e)
          }
        }
      })
      return newEstimates
    })
  }

  async function fetchItems(){
    setLoading(true)
    try{
      const r = await fetch('/api/admin/prestations')
      if (!r.ok) throw new Error('failed')
      const d = await r.json()
      setItems(d.items || [])
    }catch(e){ console.error('fetch prestations failed', e); setItems([]) }
    setLoading(false)
  }

  async function updateStatus(id, status){
    if (savingIds[id]) return
    setSavingIds(prev=>({...prev, [id]: true}))
    try{
      const validatedById = typeof window !== 'undefined' ? localStorage.getItem('userId') : null
      const validatedByEmail = typeof window !== 'undefined' ? localStorage.getItem('email') : null
      const validationPayload = status === "Envoyé à la facturation"
        ? { status, validated_by_id: validatedById ? Number(validatedById) : null, validated_by_email: validatedByEmail }
        : { status, validated_by_email: validatedByEmail }
      const r = await fetch(`/api/admin/prestations/${id}`, { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify(validationPayload) })
      if (!r.ok) throw new Error('update failed')
      const updated = await r.json()
      setItems(prev => prev.map(p => p.id === updated.id ? updated : p))
      // Show success notification
      if (status === "Envoyé à la facturation") {
        alert(`✅ Prestation envoyée à la comptabilité!\nFacture: ${updated.invoice_number || 'N/A'}\nLa comptabilité peut maintenant traiter le dossier.`)
      }
    }catch(e){ console.error('update status failed', e); alert('Erreur lors de la mise à jour') }
    finally{ setSavingIds(prev => { const c = {...prev}; delete c[id]; return c }) }
  }

  async function refusePrestation(id, reason){
    if (savingIds[id]) return
    setSavingIds(prev=>({...prev, [id]: true}))
    try{
      const r = await fetch(`/api/admin/prestations/${id}`, { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ status: 'Annulé', refusalReason: reason }) })
      if (!r.ok) throw new Error('update failed')
      const updated = await r.json()
      setItems(prev => prev.map(p => p.id === updated.id ? updated : p))
      setRefusingId(null)
      setRefusalReason('')
    }catch(e){ console.error('refuse prestation failed', e); alert('Erreur lors du refus') }
    finally{ setSavingIds(prev => { const c = {...prev}; delete c[id]; return c }) }
  }

  async function bulkValidate() {
    setBulkValidating(true)
    const validatedById = typeof window !== 'undefined' ? localStorage.getItem('userId') : null
    const validatedByEmail = typeof window !== 'undefined' ? localStorage.getItem('email') : null
    let successCount = 0
    let failCount = 0
    for (const p of eligibleForBulk) {
      try {
        const r = await fetch(`/api/admin/prestations/${p.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: "Envoyé à la facturation",
            validated_by_id: validatedById ? Number(validatedById) : null,
            validated_by_email: validatedByEmail
          })
        })
        if (r.ok) {
          const updated = await r.json()
          setItems(prev => prev.map(item => item.id === updated.id ? updated : item))
          successCount++
        } else {
          failCount++
        }
      } catch (e) {
        console.error('bulk validate failed for', p.id, e)
        failCount++
      }
    }
    setBulkValidating(false)
    setBulkConfirmOpen(false)
    alert(`✅ Validation en masse terminée :\n${successCount} prestation(s) validée(s)${failCount > 0 ? `\n⚠️ ${failCount} échec(s)` : ''}`)
  }

  const filtered = useMemo(() => {
    return items.filter(it => {
      // analytic filter for moderators
      if (filterAnalyticIds && filterAnalyticIds.length > 0) {
        const aid = String(it.analytic_id || '')
        if (!filterAnalyticIds.includes(aid)) return false
      }
      // user filter (search by firstName, lastName, email)
      if (userFilter) {
        const fullName = ((it.user_firstName || '') + ' ' + (it.user_lastName || '')).toLowerCase().trim()
        const email = (it.user_email || '').toLowerCase()
        const searchTerm = userFilter.toLowerCase()
        if (!fullName.includes(searchTerm) && !email.includes(searchTerm)) return false
      }
      // status
      if (statusFilter && (it.status || '') !== statusFilter) return false
      // date compare on YYYY-MM-DD
      const d = it.date ? String(it.date).slice(0,10) : ''
      if (dateFrom && (!d || d < dateFrom)) return false
      if (dateTo && (!d || d > dateTo)) return false
      return true
    })
  }, [items, statusFilter, dateFrom, dateTo, userFilter])

  const totalPages = Math.ceil((filtered?.length || 0) / limit)
  const startIdx = (currentPage - 1) * limit
  const endIdx = startIdx + limit

  const displayed = useMemo(() => (filtered || []).slice(startIdx, endIdx), [filtered, limit, currentPage, startIdx, endIdx])

  // Prestations éligibles pour la validation en masse :
  // - status "En attente d'approbation"
  // - durée eBrigade connue
  // - pas de sortie_hours > 0
  // - heures saisies = durée eBrigade (tolérance 0.01h pour floating point)
  const eligibleForBulk = useMemo(() => {
    return items.filter(p => {
      if (p.status !== "En attente d'approbation") return false
      if (filterAnalyticIds && filterAnalyticIds.length > 0) {
        const aid = String(p.analytic_id || '')
        if (!filterAnalyticIds.includes(aid)) return false
      }
      // Exclure les prestations avec une note de frais (vérification manuelle requise)
      if (Number(p.expense_amount || 0) > 0) return false
      // Exclure les prestations avec heures supplémentaires (vérification manuelle requise)
      if (normalizeBreakdown(p).overtime_hours > 0) return false
      const duration = inferDurationHours(p)
      if (!duration || duration <= 0) return false
      const sortie = Number(p.sortie_hours ?? -1)
      if (sortie > 0) return false
      // sortie_hours = 0 explicitement → garde couvre toute la durée eBrigade → éligible
      if (p.sortie_hours !== null && p.sortie_hours !== undefined && sortie === 0) return true
      const garde = Number(p.garde_hours || 0)
      const actual = Number(p.hours_actual || 0)
      const totalHours = garde > 0 ? garde : actual
      if (Math.abs(totalHours - duration) < 0.01) return true
      // Fallback: accept if hours match the start/end derived duration
      // (ebrigade_duration_hours may be incorrect while start/end times are right)
      const st = parseTimeToMinutes(p.ebrigade_start_time)
      const en = parseTimeToMinutes(p.ebrigade_end_time)
      if (st != null && en != null) {
        const delta = en >= st ? (en - st) : ((en + 24 * 60) - st)
        const startEndDuration = delta / 60
        if (startEndDuration > 0 && Math.abs(totalHours - startEndDuration) < 0.01) return true
      }
      return false
    })
  }, [items, filterAnalyticIds])

  useEffect(() => {
    setCurrentPage(1)
  }, [statusFilter, dateFrom, dateTo, userFilter])

  useEffect(() => {
    if (filtered && filtered.length > 0) {
      loadEstimatedAmounts(filtered)
    }
  }, [filtered])

  function amountLabel(it) {
    const rc = (it.role_codes || '').toUpperCase()
    const isInfi = rc.includes('INFI')
    const isMed = rc.includes('MED') && !isInfi
    const amt = isMed ? it.remuneration_med : it.remuneration_infi
    const travelAmt = Number(it.travel_allowance || 0)
    if (estimatedAmounts[it.id]) return `${estimatedAmounts[it.id]} \u20ac`
    if (amt != null && amt > 0) return `${Math.round((Number(amt) + travelAmt + Number.EPSILON) * 100) / 100}\u20ac`
    return '-'
  }

  function userLabel(it) {
    return it.user_firstname && it.user_lastname
      ? `${it.user_firstname} ${it.user_lastname}`
      : (it.user_email || '-')
  }

  function analyticLabel(it) {
    return it.analytic_name || it.ebrigade_activity_name || it.ebrigade_activity_type || it.analytic_code || null
  }

  function statusBadge(it) {
    return (
      <span style={{
        padding:'4px 10px',
        borderRadius:6,
        fontSize:12,
        fontWeight:600,
        display:'inline-block',
        background: it.status === "En attente d'envoie" ? '#fef3c7' :
                    it.status === "Envoyé à la facturation" ? '#dcfce7' :
                    it.status === "Facturé" ? '#bbf7d0' :
                    it.status === "Annulé" ? '#fee2e2' :
                    it.status === "A saisir" ? '#fecaca' : '#e0e7ff',
        color: it.status === "En attente d'envoie" ? '#92400e' :
               it.status === "Envoyé à la facturation" ? '#166534' :
               it.status === "Facturé" ? '#14532d' :
               it.status === "Annulé" ? '#991b1b' :
               it.status === "A saisir" ? '#b91c1c' : '#3730a3'
      }}>
        {it.status || '-'}
      </span>
    )
  }

  function rowActions(it, { stacked = false } = {}) {
    const wrapStyle = stacked
      ? { display:'flex', flexDirection:'column', gap:8, marginTop:10 }
      : { display:'flex', gap:6, flexWrap:'wrap' }
    const btnExtra = stacked ? { width:'100%', minHeight:44, justifyContent:'center' } : {}
    return (
      <div style={wrapStyle} className={stacked ? 'fenix-mobile-actions' : undefined}>
        <button disabled={!!savingIds[it.id]} onClick={()=>setViewing(it)} style={{padding:'6px 12px',borderRadius:6,border:'1px solid #d1d5db',background:'#e0e7ff',color:'#3730a3',cursor:'pointer',fontWeight:600,fontSize:13,...btnExtra}}>👁️ Voir</button>
        {it.pdf_url && (
          <button
            type="button"
            onClick={async () => {
              try {
                await openAuthenticatedUrl(it.pdf_url, { download: true, filename: 'facture.pdf' })
              } catch (e) {
                alert(e.message || 'Impossible d\'ouvrir la facture')
              }
            }}
            style={{padding:'6px 12px',borderRadius:6,border:'1px solid #c7d2fe',background:'#e0e7ff',color:'#3730a3',cursor:'pointer',fontWeight:600,fontSize:13,display:'inline-flex',alignItems:'center',...btnExtra}}
          >
            📄 Facture
          </button>
        )}
        {it.status === "Envoyé à la facturation" && (
          <button
            disabled={!!savingIds[it.id]}
            onClick={()=>{ if(confirm('Marquer cette prestation comme Facturé ? Cette action est irréversible.')) updateStatus(it.id, 'Facturé') }}
            style={{padding:'6px 12px',borderRadius:6,border:'1px solid #6ee7b7',background:'#d1fae5',color:'#065f46',cursor: savingIds[it.id] ? 'not-allowed' : 'pointer',fontWeight:600,fontSize:13,...btnExtra}}
          >✅ Marquer Facturé</button>
        )}
        {it.status === "En attente d'approbation" || it.status === "En attente d'envoie" ? (
          <>
            <button
              disabled={!!savingIds[it.id]}
              onClick={()=>updateStatus(it.id, "Envoyé à la facturation")}
              style={{padding:'6px 12px',borderRadius:6,border:'1px solid #fcd34d',background: savingIds[it.id] ? '#fde68a' : '#fef3c7',color:'#92400e',cursor: savingIds[it.id] ? 'not-allowed' : 'pointer',fontWeight:600,fontSize:13,display:'flex',alignItems:'center',gap:6,minWidth:100,justifyContent:'center',...btnExtra}}
            >
              {savingIds[it.id] ? (
                <>
                  <span style={{display:'inline-block',width:13,height:13,border:'2px solid #92400e',borderTopColor:'transparent',borderRadius:'50%',animation:'spin 0.7s linear infinite',flexShrink:0}} />
                  Génération…
                </>
              ) : (it.status === "En attente d'envoie" ? '✓ Envoyer à la facturation' : '✓ Valider')}
            </button>
            {it.status === "En attente d'approbation" && (
              <button disabled={!!savingIds[it.id]} onClick={()=>setRefusingId(it.id)} style={{padding:'6px 12px',borderRadius:6,border:'1px solid #fca5a5',background:'#fee2e2',color:'#991b1b',cursor: savingIds[it.id] ? 'not-allowed' : 'pointer',fontWeight:600,fontSize:13,opacity: savingIds[it.id] ? 0.5 : 1,...btnExtra}}>✕ Refuser</button>
            )}
          </>
        ) : null}
        <button
          disabled={!!savingIds[it.id]}
          onClick={async () => {
            if (!confirm('Supprimer cette prestation ? Elle repassera au statut "À saisir" pour l\'utilisateur.')) return
            setSavingIds(prev => ({...prev, [it.id]: true}))
            try {
              const r = await fetch(`/api/admin/prestations/${it.id}`, { method: 'DELETE' })
              if (r.ok) {
                setItems(prev => prev.filter(p => p.id !== it.id))
              } else {
                alert('Erreur lors de la suppression')
              }
            } finally {
              setSavingIds(prev => {const n={...prev}; delete n[it.id]; return n})
            }
          }}
          style={{padding:'6px 12px',borderRadius:6,border:'1px solid #fca5a5',background:'#fee2e2',color:'#991b1b',cursor: savingIds[it.id] ? 'not-allowed' : 'pointer',fontWeight:600,fontSize:13,opacity: savingIds[it.id] ? 0.5 : 1,...btnExtra}}
        >🗑️ Supprimer</button>
      </div>
    )
  }

  const emptyState = (
    <div className="cell-muted" style={{marginBottom:10, textAlign:'center', padding:16}}>
      <div style={{marginBottom:10}}>
        {statusFilter || dateFrom || dateTo || userFilter
          ? `Aucune demande pour le filtre actuel.`
          : 'Aucune demande'}
      </div>
      {(statusFilter || dateFrom || dateTo || userFilter) && (
        <button
          type="button"
          className="fenix-btn-ghost"
          onClick={() => { setDateFrom(''); setDateTo(''); setStatusFilter(''); setUserFilter('') }}
          style={{borderColor:'var(--accent)',color:'var(--accent)'}}
        >
          Voir toutes les demandes
        </button>
      )}
    </div>
  )

  return (
    <div className="card fenix-table-wrap">
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      <h2 style={{marginTop:0,color:'var(--text)'}}>Demandes de prestations</h2>
      <div className="fenix-filters" style={{display:'flex',gap:12,alignItems:'center',marginBottom:12,flexWrap:'wrap'}}>
        <label className="fenix-filter-label" style={{display:'flex',alignItems:'center',gap:6}}>
          <span style={{fontSize:13,color:'var(--muted)',fontWeight:600}}>Du</span>
          <input type="date" className="fenix-filter-input" value={dateFrom} onChange={e=>setDateFrom(e.target.value)} />
        </label>
        <label className="fenix-filter-label" style={{display:'flex',alignItems:'center',gap:6}}>
          <span style={{fontSize:13,color:'var(--muted)',fontWeight:600}}>Au</span>
          <input type="date" className="fenix-filter-input" value={dateTo} onChange={e=>setDateTo(e.target.value)} />
        </label>
        <label className="fenix-filter-label fenix-filter-grow" style={{display:'flex',alignItems:'center',gap:6}}>
          <span style={{fontSize:13,color:'var(--muted)',fontWeight:600}}>Utilisateur</span>
          <input type="text" className="fenix-filter-input" value={userFilter} onChange={e=>setUserFilter(e.target.value)} placeholder="Nom, prénom ou email..." style={{minWidth:200}} />
        </label>
        <label className="fenix-filter-label" style={{display:'flex',alignItems:'center',gap:6}}>
          <span style={{fontSize:13,color:'var(--muted)',fontWeight:600}}>Statut</span>
          <select className="fenix-filter-select" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
            {statuses.map(s => <option key={s} value={s}>{s || 'Tous'}</option>)}
          </select>
        </label>
        <button
          type="button"
          className="fenix-btn-ghost"
          onClick={() => { setDateFrom(''); setDateTo(''); setStatusFilter("En attente d'approbation"); setUserFilter('') }}
        >🔄 Réinitialiser</button>
        {eligibleForBulk.length > 0 && (
          <button
            type="button"
            onClick={() => setBulkConfirmOpen(true)}
            style={{padding:'6px 14px',borderRadius:6,border:'1px solid #16a34a',background:'#dcfce7',color:'#15803d',cursor:'pointer',fontWeight:700,fontSize:13,marginLeft:8}}
          >⚡ Valider en masse ({eligibleForBulk.length})</button>
        )}
      </div>
      {loading ? <div className="small-muted">Chargement...</div> : (
        <>
        <div className="fenix-desktop-only">
        <table className="fenix-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Utilisateur</th>
              <th>Date prestation</th>
              <th>Demande le</th>
              <th>Type</th>
              <th>Analytique</th>
              <th>Montant</th>
              <th>Statut</th>
              <th>Validé par</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {displayed.length === 0 && (
              <tr className="row-alt">
                <td colSpan={10} style={{padding:24,textAlign:'center'}}>
                  {emptyState}
                </td>
              </tr>
            )}
            {displayed.map((it, idx) => (
              <tr
                key={it.id}
                className={[
                  idx % 2 === 1 ? 'row-alt' : '',
                  savingIds[it.id] ? 'row-saving' : '',
                ].filter(Boolean).join(' ')}
              >
                <td><strong>#{it.id}</strong></td>
                <td>
                  <div style={{fontWeight:500}}>{userLabel(it)}</div>
                </td>
                <td>{formatDate(it.date)}</td>
                <td className="cell-muted">{formatDateTime(it.created_at)}</td>
                <td>{it.pay_type || '-'}</td>
                <td>
                  {analyticLabel(it) ? (
                    <span style={{display:'inline-block',padding:'3px 8px',borderRadius:4,background:'#ede9fe',color:'#5b21b6',fontWeight:600,fontSize:12}}>
                      {analyticLabel(it)}
                    </span>
                  ) : <span className="cell-muted">-</span>}
                </td>
                <td style={{fontWeight:600,color:'#10b981'}}>{amountLabel(it)}</td>
                <td>{statusBadge(it)}</td>
                <td className="cell-muted">
                  {it.validated_at ? (
                    <div>
                      <div style={{fontWeight:500,color:'var(--text)'}}>
                        {it.validated_by_first_name && it.validated_by_last_name
                          ? `${it.validated_by_first_name} ${it.validated_by_last_name}`
                          : (it.validated_by_email || '-')}
                      </div>
                      <div style={{fontSize:12,color:'var(--muted)'}}>
                        {new Date(it.validated_at).toLocaleDateString('fr-FR', {year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}
                      </div>
                    </div>
                  ) : (
                    <span className="cell-muted">-</span>
                  )}
                </td>
                <td>{rowActions(it)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>

        <div className="fenix-mobile-only fenix-mobile-list">
          {displayed.length === 0 ? emptyState : displayed.map((it) => (
            <article
              key={it.id}
              className={`fenix-mobile-card${savingIds[it.id] ? ' row-saving' : ''}`}
            >
              <div className="fenix-mobile-card-top">
                <strong>#{it.id}</strong>
                {statusBadge(it)}
              </div>
              <div className="fenix-mobile-card-title">{userLabel(it)}</div>
              <div className="fenix-mobile-card-meta">
                <span>{formatDate(it.date)}</span>
                <span className="cell-muted">{formatDateTime(it.created_at)}</span>
              </div>
              <div className="fenix-mobile-card-meta">
                <span>{it.pay_type || '-'}</span>
                {analyticLabel(it) && (
                  <span style={{display:'inline-block',padding:'2px 8px',borderRadius:4,background:'#ede9fe',color:'#5b21b6',fontWeight:600,fontSize:12}}>
                    {analyticLabel(it)}
                  </span>
                )}
                <span style={{fontWeight:700,color:'#10b981',marginLeft:'auto'}}>{amountLabel(it)}</span>
              </div>
              {rowActions(it, { stacked: true })}
            </article>
          ))}
        </div>
        </>
      )}
      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{display:'flex',justifyContent:'center',alignItems:'center',gap:6,marginTop:16,flexWrap:'wrap'}}>
          <button
            type="button"
            className="fenix-page-btn"
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            style={{padding:'6px 12px',minWidth:'auto'}}
          >← Précédent</button>
          {buildPaginationPages(currentPage, totalPages).map((pageNum, idx) => (
            pageNum === '…' ? (
              <span key={`ellipsis-${idx}`} style={{padding:'6px 4px',color:'var(--muted)',fontWeight:700,fontSize:13,userSelect:'none'}}>…</span>
            ) : (
              <button
                type="button"
                key={pageNum}
                className={`fenix-page-btn${pageNum === currentPage ? ' active' : ''}`}
                onClick={() => setCurrentPage(pageNum)}
              >{pageNum}</button>
            )
          ))}
          <button
            type="button"
            className="fenix-page-btn"
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            style={{padding:'6px 12px',minWidth:'auto'}}
          >Suivant →</button>
          <span style={{fontSize:12,color:'var(--muted)',marginLeft:8}}>Page {currentPage} sur {totalPages}</span>
        </div>
      )}
      {/* Modal confirmation validation en masse */}
      {bulkConfirmOpen && (
        <div style={{position:'fixed',left:0,top:0,right:0,bottom:0,background: 'rgba(0,0,0,0.5)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1100,padding:20}}>
          <div style={{width:'100%',maxWidth:640,background:'var(--card)',color:'var(--text)',borderRadius:12,boxShadow:'var(--shadow)',overflow:'auto',maxHeight:'80vh'}}>
            <div style={{padding:20,borderBottom:'1px solid var(--border-strong)',background:'#f0fdf4'}}>
              <h3 style={{margin:0,fontSize:18,fontWeight:700,color:'#15803d'}}>⚡ Validation en masse — {eligibleForBulk.length} prestation(s)</h3>
              <p style={{margin:'6px 0 0',fontSize:13,color:'var(--text-secondary)'}}>Les prestations suivantes correspondent exactement à la durée eBrigade, sans heures de sortie.</p>
            </div>
            <div style={{padding:16,overflowY:'auto',maxHeight:'45vh'}}>
              <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
                <thead>
                  <tr style={{background:'var(--row-alt)',borderBottom:'2px solid #e5e7eb'}}>
                    <th style={{padding:'8px 10px',textAlign:'left',color:'var(--text-secondary)',fontWeight:700}}>ID</th>
                    <th style={{padding:'8px 10px',textAlign:'left',color:'var(--text-secondary)',fontWeight:700}}>Utilisateur</th>
                    <th style={{padding:'8px 10px',textAlign:'left',color:'var(--text-secondary)',fontWeight:700}}>Date</th>
                    <th style={{padding:'8px 10px',textAlign:'left',color:'var(--text-secondary)',fontWeight:700}}>Analytique</th>
                  </tr>
                </thead>
                <tbody>
                  {eligibleForBulk.map((p, i) => (
                    <tr key={p.id} style={{borderBottom:'1px solid #f3f4f6',background: i % 2 === 0 ? 'var(--card)' : 'var(--row-alt)'}}>
                      <td style={{padding:'8px 10px',fontWeight:600}}>#{p.id}</td>
                      <td style={{padding:'8px 10px'}}>{p.user_firstname && p.user_lastname ? `${p.user_firstname} ${p.user_lastname}` : (p.user_email || '-')}</td>
                      <td style={{padding:'8px 10px'}}>{formatDate(p.date)}</td>
                      <td style={{padding:'8px 10px',color:'#5b21b6',fontWeight:500}}>{p.ebrigade_activity_name || p.analytic_name || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{padding:16,borderTop:'1px solid #e5e7eb',display:'flex',gap:10,justifyContent:'flex-end',background:'var(--row-alt)'}}>
              <button
                onClick={() => setBulkConfirmOpen(false)}
                disabled={bulkValidating}
                style={{padding:'8px 18px',borderRadius:6,border:'1px solid #d1d5db',background:'var(--card)',color:'var(--text-secondary)',cursor:'pointer',fontWeight:600,fontSize:14}}
              >Annuler</button>
              <button
                onClick={bulkValidate}
                disabled={bulkValidating}
                style={{padding:'8px 18px',borderRadius:6,border:'1px solid #16a34a',background: bulkValidating ? '#dcfce7' : '#16a34a',color:'#fff',cursor: bulkValidating ? 'not-allowed' : 'pointer',fontWeight:700,fontSize:14,display:'flex',alignItems:'center',gap:8}}
              >
                {bulkValidating ? (
                  <><span style={{display:'inline-block',width:14,height:14,border:'2px solid #fff',borderTopColor:'transparent',borderRadius:'50%',animation:'spin 0.7s linear infinite'}} />Validation en cours…</>
                ) : `✓ Confirmer (${eligibleForBulk.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
      {viewing && (
        <div style={{position:'fixed',left:0,top:0,right:0,bottom:0,background:'rgba(0,0,0,0.4)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000,padding:20}}>
          <div style={{width:'100%',maxWidth:800,background:'var(--card)',borderRadius:12,boxShadow:'0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',overflow:'auto',maxHeight:'90vh'}}>
            <div style={{padding:24,borderBottom:'1px solid #e5e7eb'}}>
              <h3 style={{margin:0,fontSize:20,fontWeight:700,color:'var(--text)'}}>
                📋 {viewing.ebrigade_activity_name || viewing.analytic_name ? `${viewing.ebrigade_activity_name || viewing.analytic_name} - ` : ''}Détails demande #{viewing.id}
              </h3>
            </div>

            <div style={{padding:24}}>
              {/* User & Document Info */}
              <div style={{padding:12,border:'1px solid #e5e7eb',borderRadius:8,background:'var(--row-alt)',marginBottom:16}}>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                  <div>
                    <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>UTILISATEUR</div>
                    <div style={{fontSize:15,color:'var(--text)',fontWeight:500}}>{viewing.user_firstname && viewing.user_lastname ? `${viewing.user_firstname} ${viewing.user_lastname}` : (viewing.user_email || '-')}</div>
                  </div>
                    <div>
                      <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>DATE PRESTATION</div>
                      <div style={{fontSize:15,color:'var(--text)'}}>{formatDate(viewing.date)}</div>
                    </div>
                  <div>
                    <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>DEMANDE LE</div>
                    <div style={{fontSize:15,color:'var(--text)'}}>{formatDateTime(viewing.created_at)}</div>
                  </div>
                  <div>
                    <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>TYPE</div>
                    <div style={{fontSize:15,color:'var(--text)'}}>{viewing.pay_type || '-'}</div>
                  </div>
                  <div>
                    <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>ANALYTIQUE</div>
                    <div style={{fontSize:15,color:'var(--text)'}}>
                      {viewing.ebrigade_activity_name || viewing.ebrigade_activity_type || viewing.analytic_name || viewing.analytic_code || '-'}
                    </div>
                  </div>
                  <div>
                    <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>ID EBRIGADE</div>
                    <div style={{fontSize:15,color:'var(--text)'}}>{viewing.ebrigade_activity_code || '-'}</div>
                  </div>
                  <div>
                    <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>STATUT</div>
                    <div style={{fontSize:15,fontWeight:600,color:viewing.status === "En attente d'envoie" ? '#f59e0b' : viewing.status === "Envoyé à la facturation" ? '#10b981' : '#991b1b'}}>{viewing.status || '-'}</div>
                  </div>
                </div>
              </div>

              {/* Section Heures */}
              <div style={{padding:12,border:'1px solid #e5e7eb',borderRadius:8,background:'var(--row-alt)',marginBottom:16}}>
                <div style={{fontWeight:700,marginBottom:12,fontSize:14,color:'var(--text)'}}>📊 Heures de travail</div>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                  {viewing.hours_actual !== null && viewing.hours_actual !== undefined && (
                    <div>
                      <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>HEURES RÉELLES</div>
                      <div style={{fontSize:15,color:'var(--text)',fontWeight:500}}>{normalizeBreakdown(viewing).hours_actual}</div>
                    </div>
                  )}
                  {viewing.pay_type !== 'APS' && viewing.garde_hours !== null && viewing.garde_hours !== undefined && (
                    <div>
                      <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>HEURES GARDE</div>
                      <div style={{fontSize:15,color:'var(--text)',fontWeight:500}}>{normalizeBreakdown(viewing).garde_hours}</div>
                    </div>
                  )}
                  {viewing.sortie_hours !== null && viewing.sortie_hours !== undefined && (
                    <div>
                      <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>HEURES SORTIE</div>
                      <div style={{fontSize:15,color:'var(--text)',fontWeight:500}}>{normalizeBreakdown(viewing).sortie_hours}</div>
                    </div>
                  )}
                  {normalizeBreakdown(viewing).overtime_hours > 0 && (
                    <div>
                      <div style={{fontSize:12,color:'#f97316',fontWeight:600,marginBottom:6}}>HEURES SUPPLÉMENTAIRES</div>
                      <div style={{fontSize:15,color:'#f97316',fontWeight:500}}>{normalizeBreakdown(viewing).overtime_hours}</div>
                    </div>
                  )}
                </div>
              </div>



              {/* Section Tarifs & Calcul de l'activité locale */}
              {activityRates[viewing.id] && (() => {
                // Combine role_codes (from user_roles table) and user_role (from users.role column)
                const roleSrc = viewing.role_codes || ''
                const userRoleSrc = (() => {
                  const r = viewing.user_role || ''
                  if (Array.isArray(r)) return r.join(',')
                  try { const p = JSON.parse(r); return Array.isArray(p) ? p.join(',') : r } catch { return r }
                })()
                const rc = (roleSrc + ',' + userRoleSrc).toUpperCase()
                const isInfi = rc.includes('INFI')
                const isMed = rc.includes('MED') && !isInfi
                const d = activityRates[viewing.id].detailed || {}
                const hasRole = isInfi || isMed
                const normalizedViewing = normalizeBreakdown(viewing)
                // If role is known: show only that role's calc; if unknown: show both
                const showInfiDetail = !hasRole || !isMed
                const showMedDetail = !hasRole || !isInfi
                return (
                <div style={{padding:12,border:'1px solid #d97706',borderRadius:8,background:'var(--thead-bg)',marginBottom:16}}>
                  <div style={{fontWeight:700,marginBottom:12,fontSize:14,color:'#92400e'}}>📍 Tarifs de l'activité locale</div>
                  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:12}}>
                    {!isMed && d.garde_infi != null && (
                      <div>
                        <div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:6}}>GARDE - INFIRMIER</div>
                        <div style={{fontSize:14,fontWeight:600,color:'#d97706'}}>{d.garde_infi} €/h</div>
                      </div>
                    )}
                    {!isInfi && d.garde_med != null && (
                      <div>
                        <div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:6}}>GARDE - MÉDECIN</div>
                        <div style={{fontSize:14,fontWeight:600,color:'#d97706'}}>{d.garde_med} €/h</div>
                      </div>
                    )}
                    {!isMed && d.sortie_infi != null && (
                      <div>
                        <div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:6}}>SORTIE - INFIRMIER</div>
                        <div style={{fontSize:14,fontWeight:600,color:'#d97706'}}>{d.sortie_infi} €/h</div>
                      </div>
                    )}
                    {!isInfi && d.sortie_med != null && (
                      <div>
                        <div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:6}}>SORTIE - MÉDECIN</div>
                        <div style={{fontSize:14,fontWeight:600,color:'#d97706'}}>{d.sortie_med} €/h</div>
                      </div>
                    )}
                  </div>

                  {/* Detailed calculation breakdown - only for user's role */}
                  {(normalizedViewing.garde_hours || normalizedViewing.sortie_hours || normalizedViewing.hours_actual || viewing.expense_amount) && d && (
                    <div style={{fontSize:11,color:'#92400e',padding:10,background:'var(--card)',borderRadius:6,border:'1px solid #fcd34d',fontFamily:'monospace',lineHeight:'1.6'}}>
                      <div style={{fontWeight:700,marginBottom:8,color:'#b45309'}}>Calcul détaillé:</div>
                      {showInfiDetail && d.garde_infi != null && (
                        <div>
                          {normalizedViewing.garde_hours || normalizedViewing.sortie_hours ? (
                            <>
                              <div>Infirmier: ({normalizedViewing.garde_hours || 0}h × {d.garde_infi}€) + ({normalizedViewing.sortie_hours || 0}h × {d.sortie_infi || 0}€) {normalizedViewing.overtime_hours ? `+ (${normalizedViewing.overtime_hours}h × ${!normalizedViewing.garde_hours ? (d.sortie_infi || d.garde_infi) : d.garde_infi}€)` : ''}</div>
                              <div style={{fontWeight:600,color:'#d97706',marginTop:4}}>= {(() => {
                                const garde = (normalizedViewing.garde_hours || 0) * (d.garde_infi || 0)
                                const sortie = (normalizedViewing.sortie_hours || 0) * (d.sortie_infi || 0)
                                const otRate = !normalizedViewing.garde_hours ? (d.sortie_infi || d.garde_infi || 0) : (d.garde_infi || 0)
                                const ot = (normalizedViewing.overtime_hours || 0) * otRate
                                return Math.round((garde + sortie + ot + Number.EPSILON) * 100) / 100
                              })()} €</div>
                            </>
                          ) : (
                            <>
                              <div>Infirmier: ({normalizedViewing.hours_actual || 0}h × {d.garde_infi}€){normalizedViewing.overtime_hours ? ` + (${normalizedViewing.overtime_hours}h × ${d.garde_infi}€)` : ''}</div>
                              <div style={{fontWeight:600,color:'#d97706',marginTop:4}}>= {(() => {
                                const total = (normalizedViewing.hours_actual || 0) * (d.garde_infi || 0)
                                const ot = (normalizedViewing.overtime_hours || 0) * (d.garde_infi || 0)
                                return Math.round((total + ot + Number.EPSILON) * 100) / 100
                              })()} €</div>
                            </>
                          )}
                        </div>
                      )}
                      {showMedDetail && d.garde_med != null && (
                        <div style={{marginTop:6}}>
                          {normalizedViewing.garde_hours || normalizedViewing.sortie_hours ? (
                            <>
                              <div>Médecin: ({normalizedViewing.garde_hours || 0}h × {d.garde_med}€) + ({normalizedViewing.sortie_hours || 0}h × {d.sortie_med || 0}€) {normalizedViewing.overtime_hours ? `+ (${normalizedViewing.overtime_hours}h × ${!normalizedViewing.garde_hours ? (d.sortie_med || d.garde_med) : d.garde_med}€)` : ''}</div>
                              <div style={{fontWeight:600,color:'#d97706',marginTop:4}}>= {(() => {
                                const garde = (normalizedViewing.garde_hours || 0) * (d.garde_med || 0)
                                const sortie = (normalizedViewing.sortie_hours || 0) * (d.sortie_med || 0)
                                const otRate = !normalizedViewing.garde_hours ? (d.sortie_med || d.garde_med || 0) : (d.garde_med || 0)
                                const ot = (normalizedViewing.overtime_hours || 0) * otRate
                                return Math.round((garde + sortie + ot + Number.EPSILON) * 100) / 100
                              })()} €</div>
                            </>
                          ) : (
                            <>
                              <div>Médecin: ({normalizedViewing.hours_actual || 0}h × {d.garde_med}€){normalizedViewing.overtime_hours ? ` + (${normalizedViewing.overtime_hours}h × ${d.garde_med}€)` : ''}</div>
                              <div style={{fontWeight:600,color:'#d97706',marginTop:4}}>= {(() => {
                                const total = (normalizedViewing.hours_actual || 0) * (d.garde_med || 0)
                                const ot = (normalizedViewing.overtime_hours || 0) * (d.garde_med || 0)
                                return Math.round((total + ot + Number.EPSILON) * 100) / 100
                              })()} €</div>
                            </>
                          )}
                        </div>
                      )}
                      {(viewing.expense_amount > 0 || Number(viewing.travel_allowance || 0) > 0) && (
                        <div style={{marginTop:6,paddingTop:6,borderTop:'1px dashed #fcd34d'}}>
                          {viewing.expense_amount > 0 && (
                            <div>Note de frais: {Number(viewing.expense_amount)} €{viewing.expense_comment ? ` (${viewing.expense_comment})` : ''}</div>
                          )}
                          {Number(viewing.travel_allowance || 0) > 0 && (
                            <div>Forfait déplacement: {Number(viewing.travel_allowance)} €{viewing.travel_zone ? ` (${viewing.travel_zone})` : ''}</div>
                          )}
                          <div style={{fontWeight:700,color:'#b45309',marginTop:4,borderTop:'1px solid #fcd34d',paddingTop:4}}>= Total: {(() => {
                            const exp = Number(viewing.expense_amount || 0)
                            const travel = Number(viewing.travel_allowance || 0)
                            if (showInfiDetail && d.garde_infi != null) {
                              if (normalizedViewing.garde_hours || normalizedViewing.sortie_hours) {
                                const garde = (normalizedViewing.garde_hours || 0) * (d.garde_infi || 0)
                                const sortie = (normalizedViewing.sortie_hours || 0) * (d.sortie_infi || 0)
                                const otRate = !normalizedViewing.garde_hours ? (d.sortie_infi || d.garde_infi || 0) : (d.garde_infi || 0)
                                const ot = (normalizedViewing.overtime_hours || 0) * otRate
                                return Math.round((garde + sortie + ot + exp + travel + Number.EPSILON) * 100) / 100
                              } else {
                                const total = (normalizedViewing.hours_actual || 0) * (d.garde_infi || 0)
                                const ot = (normalizedViewing.overtime_hours || 0) * (d.garde_infi || 0)
                                return Math.round((total + ot + exp + travel + Number.EPSILON) * 100) / 100
                              }
                            } else if (showMedDetail && d.garde_med != null) {
                              if (normalizedViewing.garde_hours || normalizedViewing.sortie_hours) {
                                const garde = (normalizedViewing.garde_hours || 0) * (d.garde_med || 0)
                                const sortie = (normalizedViewing.sortie_hours || 0) * (d.sortie_med || 0)
                                const otRate = !normalizedViewing.garde_hours ? (d.sortie_med || d.garde_med || 0) : (d.garde_med || 0)
                                const ot = (normalizedViewing.overtime_hours || 0) * otRate
                                return Math.round((garde + sortie + ot + exp + travel + Number.EPSILON) * 100) / 100
                              } else {
                                const total = (normalizedViewing.hours_actual || 0) * (d.garde_med || 0)
                                const ot = (normalizedViewing.overtime_hours || 0) * (d.garde_med || 0)
                                return Math.round((total + ot + exp + travel + Number.EPSILON) * 100) / 100
                              }
                            }
                            return exp + travel
                          })()} €</div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
              })()}

              {/* Section Commentaires */}
              {viewing.comments && (
                <div style={{padding:12,border:'1px solid #e5e7eb',borderRadius:8,background:'var(--row-alt)',marginBottom:16}}>
                  <div style={{fontWeight:700,marginBottom:8,fontSize:14,color:'var(--text)'}}>💬 Commentaires</div>
                  <div style={{whiteSpace:'pre-wrap',fontSize:14,color:'var(--text-secondary)',lineHeight:'1.5'}}>{viewing.comments}</div>
                </div>
              )}

              {/* Section Forfait déplacement + Notes de frais */}
              {(() => {
                let viewExpenses = []
                if (viewing.expenses_json) {
                  try {
                    const parsed = typeof viewing.expenses_json === 'string' ? JSON.parse(viewing.expenses_json) : viewing.expenses_json
                    if (Array.isArray(parsed) && parsed.length > 0) viewExpenses = parsed.filter(e => Number(e.amount||0) > 0)
                  } catch(e) {}
                }
                if (viewExpenses.length === 0 && (viewing.expense_amount || viewing.expense_comment || viewing.proof_image)) {
                  viewExpenses = [{amount: viewing.expense_amount, comment: viewing.expense_comment, proof_image: viewing.proof_image}]
                }
                if (viewExpenses.length === 0) return null
                const travelExp = viewExpenses.filter(e => e.is_travel_zone || (e.comment && e.comment.startsWith('Forfait déplacement')))
                const regularExp = viewExpenses.filter(e => !e.is_travel_zone && !(e.comment && e.comment.startsWith('Forfait déplacement')))
                return (
                  <>
                    {travelExp.length > 0 && (
                      <div style={{padding:12,border:'2px solid #93c5fd',borderRadius:8,background:'#eff6ff',marginBottom:8}}>
                        <div style={{fontWeight:700,marginBottom:8,fontSize:14,color:'#1e40af'}}>🚗 Forfait déplacement</div>
                        {travelExp.map((exp, idx) => {
                          const zonePart = exp.comment ? exp.comment.replace(/^Forfait d.placement\s*-\s*/i, '') : ''
                          return (
                            <div key={idx} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 8px',background:'#dbeafe',borderRadius:6,marginBottom:4}}>
                              <span style={{fontSize:13,color:'#1d4ed8',fontWeight:600}}>{zonePart || exp.comment || '—'}</span>
                              <span style={{fontSize:15,fontWeight:700,color:'#1e40af'}}>{exp.amount} €</span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                    {regularExp.length > 0 && (
                  <div style={{padding:12,border:'1px solid #f59e0b',borderRadius:8,background:'var(--thead-bg)',marginBottom:16}}>
                    <div style={{fontWeight:700,marginBottom:12,fontSize:14,color:'#92400e'}}>🧾 Notes de frais</div>
                    {regularExp.map((exp, idx) => (
                      <div key={idx} style={{marginBottom:10,paddingBottom:10,borderBottom:idx<regularExp.length-1?'1px dashed #fcd34d':'none'}}>
                        {regularExp.length > 1 && <div style={{fontSize:12,fontWeight:700,color:'#b45309',marginBottom:6}}>Note #{idx+1}</div>}
                        <div style={{display:'grid',gap:8}}>
                          {exp.amount && <div><div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:4}}>MONTANT</div><div style={{fontSize:15,fontWeight:600,color:'#d97706'}}>{exp.amount} €</div></div>}
                          {exp.comment && <div><div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:4}}>COMMENTAIRE</div><div style={{fontSize:14,color:'#92400e'}}>{exp.comment}</div></div>}
                          {exp.proof_image && (
                            <div>
                              <div style={{fontSize:12,color:'#92400e',fontWeight:600,marginBottom:4}}>� JUSTIFICATIF</div>
                              {exp.proof_image.startsWith('data:application/pdf') ? (
                                <a href={exp.proof_image} download={exp.proof_name || 'justificatif.pdf'} target="_blank" rel="noopener noreferrer"
                                  style={{display:'inline-flex',alignItems:'center',gap:8,padding:'10px 14px',background:'#fff7ed',border:'2px solid #fcd34d',borderRadius:6,textDecoration:'none',color:'#92400e',fontWeight:600,fontSize:13}}>
                                  <span style={{fontSize:20}}>📄</span>
                                  <span style={{wordBreak:'break-all'}}>{exp.proof_name || 'document.pdf'}</span>
                                  <span style={{fontSize:11,opacity:0.7}}>↓ Télécharger</span>
                                </a>
                              ) : (
                                <a href={exp.proof_image} target="_blank" rel="noopener noreferrer">
                                  <img src={exp.proof_image} alt="ticket" style={{maxWidth:'100%',maxHeight:250,border:'2px solid #fcd34d',borderRadius:6,display:'block',cursor:'pointer'}} />
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                    {regularExp.length > 1 && (
                      <div style={{textAlign:'right',fontWeight:700,color:'#b45309',fontSize:13,marginTop:4}}>
                        Total: {regularExp.reduce((s,e)=>s+Number(e.amount||0),0).toFixed(2)} €
                      </div>
                    )}
                  </div>
                    )}
                  </>
                )
              })()}
            </div>

            <div style={{padding:24,borderTop:'1px solid #e5e7eb',display:'flex',justifyContent:'flex-end',gap:8}}>
              <button onClick={()=>setViewing(null)} style={{padding:'8px 16px',borderRadius:6,border:'1px solid #d1d5db',background:'var(--card)',color:'var(--text)',cursor:'pointer',fontWeight:600,fontSize:14}}>Fermer</button>
            </div>
          </div>
        </div>
      )}

      {/* Refusal Modal */}
      {refusingId && (
        <div style={{position:'fixed',left:0,top:0,right:0,bottom:0,background:'rgba(0,0,0,0.4)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1001,padding:20}}>
          <div style={{width:'100%',maxWidth:500,background:'var(--card)',borderRadius:12,boxShadow:'0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',overflow:'auto'}}>
            <div style={{padding:24,borderBottom:'1px solid #e5e7eb'}}>
              <h3 style={{margin:0,fontSize:20,fontWeight:700,color:'var(--text)'}}>⚠️ Refuser cette demande</h3>
            </div>

            <div style={{padding:24}}>
              <label style={{display:'flex',flexDirection:'column',gap:8}}>
                <div style={{fontSize:14,fontWeight:600,color:'var(--text)'}}>Raison du refus</div>
                <textarea
                  value={refusalReason}
                  onChange={e=>setRefusalReason(e.target.value)}
                  placeholder="Expliquez pourquoi cette demande est refusée..."
                  style={{minHeight:120,padding:12,borderRadius:6,border:'1px solid #d1d5db',fontSize:14,fontFamily:'inherit',resize:'vertical'}}
                />
              </label>
            </div>

            <div style={{padding:24,borderTop:'1px solid #e5e7eb',display:'flex',justifyContent:'flex-end',gap:8}}>
              <button onClick={()=>{ setRefusingId(null); setRefusalReason('') }} style={{padding:'8px 16px',borderRadius:6,border:'1px solid #d1d5db',background:'var(--card)',color:'var(--text)',cursor:'pointer',fontWeight:600,fontSize:14}}>Annuler</button>
              <button onClick={()=>refusePrestation(refusingId, refusalReason)} disabled={!refusalReason.trim() || !!savingIds[refusingId]} style={{padding:'8px 16px',borderRadius:6,border:'1px solid #fca5a5',background:'#fee2e2',color:'#991b1b',cursor:'pointer',fontWeight:600,fontSize:14,opacity: !refusalReason.trim() ? 0.5 : 1}}>Confirmer le refus</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
