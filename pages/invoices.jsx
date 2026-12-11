import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import AdminHeader from '../components/AdminHeader'
import UserSidebar from '../components/UserSidebar'
import { openAuthenticatedUrl } from '../hooks/useAuthenticatedBlobUrl'

const MONTHS_FR = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]

function parseInvoiceDay(raw) {
  if (!raw) return null
  const s = String(raw).slice(0, 10)
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (m) {
    return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) }
  }
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return null
  return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() }
}

/**
 * 2 facturations / mois :
 * - prestations en 1re quinzaine (générées en cours / début de période) → « Début [mois] »
 * - prestations en 2e quinzaine (générées en début du mois suivant) → « Fin [mois] »
 */
function getInvoicePeriodLabel(inv) {
  const prest = parseInvoiceDay(inv?.date_min || inv?.date)
  if (prest) {
    if (prest.day <= 15) return `Début ${MONTHS_FR[prest.month]}`
    return `Fin ${MONTHS_FR[prest.month]}`
  }

  // Fallback archives disque : date = timestamp fichier ≈ génération
  const created = parseInvoiceDay(inv?.created_at)
  if (!created) return null
  if (created.day <= 12) {
    const prevMonth = created.month === 0 ? 11 : created.month - 1
    return `Fin ${MONTHS_FR[prevMonth]}`
  }
  return `Début ${MONTHS_FR[created.month]}`
}

function InvoicePdfActions({ pdfUrl, compact = false }) {
  const [busy, setBusy] = useState(false)

  async function handle(action) {
    if (!pdfUrl || busy) return
    setBusy(true)
    try {
      await openAuthenticatedUrl(pdfUrl, {
        download: action === 'download',
        filename: 'facture.pdf',
      })
    } catch (e) {
      alert(e.message || 'Impossible d\'ouvrir la facture')
    } finally {
      setBusy(false)
    }
  }

  const btnBase = compact
    ? { padding: '6px 10px', borderRadius: 4, border: 'none', cursor: busy ? 'wait' : 'pointer', textDecoration: 'none', display: 'inline-block', fontSize: 12, fontWeight: 600, opacity: busy ? 0.7 : 1 }
    : { padding: '6px 10px', borderRadius: 6, border: 'none', cursor: busy ? 'wait' : 'pointer', textDecoration: 'none', display: 'inline-block', opacity: busy ? 0.7 : 1 }

  return (
    <div style={{ display: 'flex', gap: compact ? 6 : 8 }}>
      <button type="button" onClick={() => handle('view')} disabled={busy} style={{ ...btnBase, background: '#0366d6', color: '#fff' }}>
        {busy ? '…' : (compact ? 'Voir' : 'Voir PDF')}
      </button>
      <button type="button" onClick={() => handle('download')} disabled={busy} style={{ ...btnBase, background: compact ? '#6b7280' : '#fff', color: compact ? '#fff' : '#111', border: compact ? 'none' : '1px solid #d1d5db' }}>
        Télécharger
      </button>
    </div>
  )
}

export default function InvoicesPage() {
  const router = useRouter()
  const [sidebarOpen, setSidebarOpen] = React.useState(false)
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading] = useState(true)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [role, setRole] = useState(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('tous')
  const [analyticFilter, setAnalyticFilter] = useState('')
  const [filterDateFrom, setFilterDateFrom] = useState('')
  const [filterDateTo, setFilterDateTo] = useState('')
  const [analytics, setAnalytics] = useState([])
  const [userEmail, setUserEmail] = useState('')

  // Check user status: onboarding > pending validation > full access
  useEffect(() => {
    const storedRole = typeof window !== 'undefined' ? localStorage.getItem('role') : null
    if (storedRole === 'dispatcheur') {
      router.replace('/dispatcheur')
      return
    }
    const email = typeof window !== 'undefined' ? localStorage.getItem('email') : null
    if (email) {
      setUserEmail(email)
      
      async function checkStatus() {
        try {
          const res = await fetch('/api/user/me')
          if (!res.ok) return
          const data = await res.json()
          const me = data.user
          if (!me) return
          
          const mustCompleteRoles = ['INFI', 'MED', 'dispatcheur', 'infirmier', 'medecin']
          if (me.must_complete_profile && mustCompleteRoles.some(r => me.role?.includes(r))) {
            router.push('/profile')
          }
          else if (!me.is_active) {
            router.push('/account-pending')
          }
        } catch (err) {
          console.error('Failed to check user status', err)
        }
      }
      
      checkStatus()
    }
  }, [router])

  useEffect(()=>{
    async function load(){
      setLoading(true)
      try{
        const rRole = typeof window !== 'undefined' ? localStorage.getItem('role') : null
        setRole(rRole)

        // Comptabilité users: show all invoices with a PDF
        if (rRole === 'comptabilite') {
          const res = await fetch('/api/admin/invoices')
          if (!res.ok) throw new Error('Échec récupération')
          const data = await res.json()
          // Normalize db wrapper response: some endpoints return [rows, meta]
          let rows = []
          if (Array.isArray(data)) {
            if (Array.isArray(data[0])) rows = data[0]
            else rows = data
          } else if (data && Array.isArray(data.invoices)) {
            rows = data.invoices
          } else {
            rows = []
          }
          setInvoices(rows)
          return
        }

        // Factures : API unifiée (base + legacy + archives disque)
        const email = typeof window !== 'undefined' ? localStorage.getItem('email') : null
        if (!email) {
          setInvoices([])
          return
        }

        const apiRes = await fetch(`/api/user/invoices?email=${encodeURIComponent(email)}`)
        if (!apiRes.ok) throw new Error('Échec récupération factures')
        const data = await apiRes.json()
        const rows = (data.invoices || []).map((inv) => ({
          id: inv.id,
          date: inv.date,
          date_min: inv.date_min || null,
          created_at: inv.created_at || null,
          pdf_url: inv.pdf_url,
          invoice_number: inv.invoice_number || null,
          analytic_name: inv.analytic_name || null,
          analytic_code: inv.analytic_code || null,
          status: inv.status || '',
          amount: parseFloat(inv.amount) || 0,
          expense_amount: parseFloat(inv.expense_amount) || 0,
          total: (parseFloat(inv.amount) || 0) + (parseFloat(inv.expense_amount) || 0),
          prestation_ids: inv.prestation_ids,
          source: inv.source,
        }))
        setInvoices(rows)
      }catch(e){ console.error(e); setInvoices([]) }
      finally{ setLoading(false) }
    }
    load()
  }, [])

  // load analytics list for filters when role becomes comptabilite
  useEffect(()=>{
    if (role !== 'comptabilite') return
    let cancelled = false
    async function loadAnalytics(){
      try{
        const r = await fetch('/api/analytics')
        if (!r.ok) return
        const d = await r.json()
        if (cancelled) return
        setAnalytics(d.items || d || [])
      }catch(e){ /* ignore */ }
    }
    loadAnalytics()
    return () => { cancelled = true }
  }, [role])

  return (
    <div className="admin-page-root">
      <AdminHeader onToggleSidebar={() => setSidebarOpen(v=>!v)} />
      <UserSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="admin-content" onClick={() => { if (sidebarOpen) setSidebarOpen(false) }}>
        <div className="admin-header">
          <h1>Factures</h1>
          <div className="small-muted">Toutes les factures générées pour votre compte</div>
        </div>

        <div style={{display:'grid',gridTemplateColumns:'1fr',gap:12}}>
          <div className="admin-card card">
            {loading ? (
              <div className="small-muted">Chargement des factures…</div>
            ) : invoices.length === 0 ? (
              <div className="small-muted">Aucune facture trouvée.</div>
              ) : (
                // If comptabilite role, show table of invoices from invoices table
                role === 'comptabilite' ? (
                  <div>
                    <div style={{marginBottom:12,display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
                      <input placeholder="Rechercher (n° facture, client)" value={search} onChange={e=>setSearch(e.target.value)} style={{padding:8,borderRadius:6,border:'1px solid #e5e7eb',minWidth:220}} />
                      <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} style={{padding:8,borderRadius:6,border:'1px solid #e5e7eb'}}>
                        <option value="tous">Tous statuts</option>
                        <option value="Envoyé à la facturation">À facturer</option>
                        <option value="payé">Payée</option>
                        <option value="En attente">En attente</option>
                        <option value="rejeté">Rejetée</option>
                      </select>
                      <select value={analyticFilter} onChange={e=>setAnalyticFilter(e.target.value)} style={{padding:8,borderRadius:6,border:'1px solid #e5e7eb'}}>
                        <option value="">Tous analytiques</option>
                        {analytics.map(a => <option key={a.id} value={String(a.id)}>{a.name}</option>)}
                      </select>
                      <label style={{display:'flex',alignItems:'center',gap:6}}>Du
                        <input type="date" value={filterDateFrom} onChange={e=>setFilterDateFrom(e.target.value)} style={{padding:6,borderRadius:6,border:'1px solid #d1d5db'}} />
                      </label>
                      <label style={{display:'flex',alignItems:'center',gap:6}}>Au
                        <input type="date" value={filterDateTo} onChange={e=>setFilterDateTo(e.target.value)} style={{padding:6,borderRadius:6,border:'1px solid #d1d5db'}} />
                      </label>
                      <button onClick={()=>{ setSearch(''); setStatusFilter('tous'); setAnalyticFilter(''); setFilterDateFrom(''); setFilterDateTo('') }} style={{padding:'8px 12px',borderRadius:6,border:'none',background:'#e5e7eb',cursor:'pointer'}}>Réinitialiser</button>
                    </div>
                    <div style={{overflowX: 'auto'}}>
                      <table style={{width: '100%', borderCollapse: 'collapse'}}>
                        <thead>
                          <tr style={{background: '#f3f4f6', borderBottom: '2px solid #e5e7eb'}}>
                            <th style={{padding: 12, textAlign: 'left'}}>N° Facture</th>
                            <th style={{padding: 12, textAlign: 'left'}}>Analytique</th>
                            <th style={{padding: 12, textAlign: 'left'}}>Client</th>
                            <th style={{padding: 12, textAlign: 'left'}}>Montant</th>
                            <th style={{padding: 12, textAlign: 'left'}}>Date</th>
                            <th style={{padding: 12, textAlign: 'left'}}>Statut</th>
                            <th style={{padding: 12, textAlign: 'center'}}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {invoices.filter(Boolean).filter(inv => {
                            if (statusFilter !== 'tous' && inv.status !== statusFilter) return false
                            if (analyticFilter && String(inv.analytic_id) !== analyticFilter) return false
                            if (filterDateFrom && (inv.date || '').slice(0,10) < filterDateFrom) return false
                            if (filterDateTo && (inv.date || '').slice(0,10) > filterDateTo) return false
                            if (search) {
                              const q = search.toLowerCase()
                              const name = `${inv.first_name||''} ${inv.last_name||""}`.toLowerCase()
                              if (!name.includes(q) && !(inv.invoice_number||'').toLowerCase().includes(q) && !(inv.analytic_name||'').toLowerCase().includes(q)) return false
                            }
                            return true
                          }).map((inv, idx) => (
                            <tr key={inv.id || idx} style={{borderBottom: '1px solid #e5e7eb'}}>
                              <td style={{padding: 12, fontWeight: 700}}>{inv.invoice_number || '-'}</td>
                              <td style={{padding:12}}>{inv.analytic_name || '-'}</td>
                              <td style={{padding: 12}}>
                                <div style={{fontWeight:500}}>{inv.user_name || `${inv.first_name || ''} ${inv.last_name || ''}`}</div>
                              </td>
                              <td style={{padding:12}}>{(() => { const a = parseFloat(inv.amount)||0; const e = parseFloat(inv.expense_amount)||0; const total = a+e; return total > 0 ? total.toFixed(2)+' €' : '-' })()}</td>
                              <td style={{padding:12}}>{inv.created_at ? new Date(inv.created_at).toLocaleDateString('fr-FR') : '-'}</td>
                              <td style={{padding:12}}><StatusBadge status={inv.status} /></td>
                              <td style={{padding:12, textAlign:'center'}}>
                                {inv.pdf_url ? <InvoicePdfActions pdfUrl={inv.pdf_url} compact /> : <span style={{color:'#9ca3af'}}>—</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  // Default user view (cards) - keep original behaviour
                  <div>
                    <div style={{display:'flex',gap:12,alignItems:'center',marginBottom:12}}>
                      <label style={{display:'flex',alignItems:'center',gap:6}}>Du
                        <input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)} style={{padding:6,borderRadius:6,border:'1px solid #d1d5db'}} />
                      </label>
                      <label style={{display:'flex',alignItems:'center',gap:6}}>Au
                        <input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)} style={{padding:6,borderRadius:6,border:'1px solid #d1d5db'}} />
                      </label>
                      <button onClick={()=>{ setDateFrom(''); setDateTo('') }} style={{padding:'8px 12px',borderRadius:6,border:'none',background:'#e5e7eb',cursor:'pointer'}}>Réinitialiser</button>
                    </div>
                    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(260px,1fr))',gap:12}}>
                      {invoices
                        .filter(inv => {
                          if (!inv.date) return true
                          if (dateFrom && inv.date < dateFrom) return false
                          if (dateTo && inv.date > dateTo) return false
                          return true
                        })
                        .map((inv, idx) => {
                          const periodLabel = getInvoicePeriodLabel(inv)
                          return (
                          <div key={inv.invoice_number || inv.id || `inv-${idx}`} className="card" style={{padding:12,display:'flex',flexDirection:'column',gap:8,justifyContent:'space-between'}}>
                            <div>
                              <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:8}}>
                                <div style={{minWidth:0,flex:1}}>
                                  <div style={{fontWeight:700,fontSize:16,color:'var(--text)'}}>{inv.invoice_number || ('#' + inv.id)}</div>
                                  {inv.analytic_name ? (
                                    <div style={{
                                      marginTop: 6,
                                      display: 'inline-block',
                                      padding: '4px 10px',
                                      borderRadius: 6,
                                      background: 'var(--accent-soft, #eef2ff)',
                                      border: '1px solid var(--border, #c7d2fe)',
                                      fontSize: 13,
                                      fontWeight: 700,
                                      color: 'var(--text)',
                                    }}>
                                      {inv.analytic_name}
                                    </div>
                                  ) : null}
                                  {periodLabel ? (
                                    <div style={{marginTop:6,fontSize:12,color:'var(--muted)'}}>
                                      {periodLabel}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                            <div style={{display:'flex',justifyContent:'flex-end',alignItems:'center',gap:8}}>
                              {inv.pdf_url ? (
                                <InvoicePdfActions pdfUrl={inv.pdf_url} />
                              ) : (
                                <div style={{fontSize:12,color:'#92400e',fontWeight:600}}>PDF individuel indisponible</div>
                              )}
                            </div>
                          </div>
                          )
                      })}
                    </div>
                  </div>
                )
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

function StatusBadge({ status }) {
  const statusConfig = {
    'Envoyé à la facturation': { bg: '#dbeafe', color: '#1e40af', label: '📤 Envoyé à la facturation' },
    'En attente d\'envoie': { bg: '#fef3c7', color: '#92400e', label: '⏳ En attente d\'envoi' },
    'En attente': { bg: '#fef3c7', color: '#92400e', label: '⏳ En attente' },
    'payé': { bg: '#dcfce7', color: '#166534', label: '✅ Payée' },
    'Payé': { bg: '#dcfce7', color: '#166534', label: '✅ Payée' },
    'rejeté': { bg: '#fee2e2', color: '#991b1b', label: '❌ Rejetée' },
    'Rejeté': { bg: '#fee2e2', color: '#991b1b', label: '❌ Rejetée' },
    'Validé': { bg: '#dcfce7', color: '#166534', label: '✅ Validé' },
    'pending': { bg: '#fef3c7', color: '#92400e', label: '⏳ En attente' },
    'paid': { bg: '#dcfce7', color: '#166534', label: '✅ Payée' },
  }
  const config = statusConfig[status] || { bg: '#f3f4f6', color: '#374151', label: status || '—' }
  return (
    <span style={{background: config.bg, color: config.color, padding: '4px 8px', borderRadius: 4, fontSize: 12, fontWeight: 600}}>{config.label}</span>
  )
}
