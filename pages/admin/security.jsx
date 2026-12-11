import React, { useState, useEffect } from 'react'
import AdminHeader from '../../components/AdminHeader'
import AdminSidebar from '../../components/AdminSidebar'

export default function SecurityPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [tab, setTab] = useState('ips') // 'ips' | 'invitations' | 'emails' | 'connexions' | 'alertes' | 'monitoring'

  // --- Login history ---
  const [loginHistory, setLoginHistory] = useState([])
  const [loginStats, setLoginStats] = useState(null)
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginSearch, setLoginSearch] = useState('')

  // --- IP blocking ---
  const [blockedIps, setBlockedIps] = useState([])
  const [ipLoading, setIpLoading] = useState(true)
  const [newIp, setNewIp] = useState('')
  const [newReason, setNewReason] = useState('')
  const [ipBusy, setIpBusy] = useState(false)
  const [myIp, setMyIp] = useState('')

  // --- Invitation exclusions (users with profile) ---
  const [users, setUsers] = useState([])
  const [usersLoading, setUsersLoading] = useState(true)
  const [userSearch, setUserSearch] = useState('')
  const [toggling, setToggling] = useState({})

  // --- Excluded emails (no profile yet) ---
  const [excludedEmails, setExcludedEmails] = useState([])
  const [emailsLoading, setEmailsLoading] = useState(true)
  const [newExcEmail, setNewExcEmail] = useState('')
  const [newExcReason, setNewExcReason] = useState('')
  const [emailBusy, setEmailBusy] = useState(false)

  // --- Security alerts (traps / probes) ---
  const [securityEvents, setSecurityEvents] = useState([])
  const [securityStats, setSecurityStats] = useState(null)
  const [alertsLoading, setAlertsLoading] = useState(false)
  const [alertsSearch, setAlertsSearch] = useState('')
  const [reportBusy, setReportBusy] = useState(false)
  const [abuseConfigured, setAbuseConfigured] = useState(null)
  const [abuseKeyModal, setAbuseKeyModal] = useState(false)
  const [abuseKeyInput, setAbuseKeyInput] = useState('')
  const [abuseKeyBusy, setAbuseKeyBusy] = useState(false)
  const [reportableCount, setReportableCount] = useState(null)
  const [isDark, setIsDark] = useState(false)
  const [monitoring, setMonitoring] = useState(null)
  const [monitoringLoading, setMonitoringLoading] = useState(false)
  const [monitoringError, setMonitoringError] = useState(null)

  useEffect(() => {
    function syncTheme() {
      setIsDark(document.documentElement.getAttribute('data-theme') === 'dark')
    }
    syncTheme()
    window.addEventListener('fenix-theme-change', syncTheme)
    const obs = new MutationObserver(syncTheme)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      window.removeEventListener('fenix-theme-change', syncTheme)
      obs.disconnect()
    }
  }, [])

  useEffect(() => {
    fetchBlockedIps()
    fetchUsers()
    fetchExcludedEmails()
    fetch('/api/admin/my-ip').then(r => r.json()).then(d => setMyIp(d.ip || '')).catch(() => {})
  }, [])

  useEffect(() => {
    if (tab === 'connexions') fetchLoginHistory()
    if (tab === 'alertes') fetchSecurityEvents()
    if (tab === 'monitoring') fetchMonitoring()
  }, [tab])

  async function fetchMonitoring() {
    setMonitoringLoading(true)
    setMonitoringError(null)
    try {
      const r = await fetch('/api/admin/monitoring')
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.message || d.error || 'Erreur monitoring')
      setMonitoring(d)
    } catch (e) {
      setMonitoring(null)
      setMonitoringError(e.message || 'Erreur')
    } finally {
      setMonitoringLoading(false)
    }
  }

  async function fetchSecurityEvents() {
    setAlertsLoading(true)
    try {
      const r = await fetch('/api/admin/security-events?limit=300')
      const d = await r.json()
      setSecurityEvents(Array.isArray(d.rows) ? d.rows : [])
      setSecurityStats(d.stats || null)
    } catch (e) {
      setSecurityEvents([])
      setSecurityStats(null)
    } finally {
      setAlertsLoading(false)
    }
    try {
      const r2 = await fetch('/api/admin/security-events/report-ips?hours=24')
      const d2 = await r2.json().catch(() => ({}))
      if (r2.ok) {
        setAbuseConfigured(!!d2.abuseipdb_configured)
        setReportableCount(typeof d2.count === 'number' ? d2.count : null)
      }
    } catch (_) { /* ignore */ }
  }

  async function exportScannerIpsCsv() {
    try {
      const r = await fetch('/api/admin/security-events/report-ips?hours=24&format=csv')
      if (!r.ok) throw new Error('Export impossible')
      const blob = await r.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `fenix-scanner-ips-24h.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (e) {
      alert(e.message || 'Erreur export')
    }
  }

  async function saveAbuseIpdbKeyFromUi() {
    if (abuseKeyBusy) return
    const key = abuseKeyInput.trim()
    if (key.length < 20) {
      alert('Colle la clé API AbuseIPDB (compte gratuit).')
      return
    }
    setAbuseKeyBusy(true)
    try {
      const r = await fetch('/api/admin/security-events/report-ips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save_key', api_key: key }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || d.message || 'Enregistrement impossible')
      setAbuseConfigured(true)
      setAbuseKeyModal(false)
      setAbuseKeyInput('')
      alert('Clé enregistrée. Tu peux maintenant cliquer sur « Signaler à la communauté ».')
    } catch (e) {
      alert(e.message || 'Erreur')
    } finally {
      setAbuseKeyBusy(false)
    }
  }

  async function reportScannerIpsToAbuseIpdb() {
    if (reportBusy) return
    if (abuseConfigured === false) {
      setAbuseKeyModal(true)
      return
    }
    if (!confirm(
      `Envoyer le signalement des IP scanners (24 h${reportableCount != null ? ` — ${reportableCount} IP` : ''}) à AbuseIPDB ?\n\nUn clic = envoi automatique.`
    )) return
    setReportBusy(true)
    try {
      const r = await fetch('/api/admin/security-events/report-ips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hours: 24, limit: 25 }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) {
        if (d.needs_key) {
          setAbuseConfigured(false)
          setAbuseKeyModal(true)
          return
        }
        throw new Error(d.message || d.error || 'Échec du signalement')
      }
      alert(
        `Signalement envoyé.\n` +
        `OK : ${d.reported || 0} / tentées : ${d.attempted || 0}` +
        (d.available > d.attempted ? `\n(encore ${d.available - d.attempted} IP — reclique plus tard pour la suite)` : '')
      )
      setReportableCount(typeof d.available === 'number' ? d.available : reportableCount)
    } catch (e) {
      alert(e.message || 'Erreur signalement')
    } finally {
      setReportBusy(false)
    }
  }

  async function blockIpFromAlert(ip) {
    if (!ip) return
    if (ip === '127.0.0.1' || ip === '::1') {
      alert('Cette IP est locale (127.0.0.1) — elle ne correspond pas à un attaquant distant.')
      return
    }
    if (!confirm(`Bloquer l'IP ${ip} ?`)) return
    try {
      const r = await fetch('/api/admin/blocked-ips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip_address: ip, reason: 'Bloquée depuis les alertes de sécurité' })
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d.error || d.message || `HTTP ${r.status}`)
      }
      await fetchBlockedIps()
      alert(`IP ${ip} bloquée.`)
    } catch (e) {
      alert('Erreur: ' + e.message)
    }
  }

  const eventTypeLabel = {
    honeypot: 'Piège (bloqué)',
    scanner_probe: 'Scan (bloqué)',
    api_unauthorized: 'API sans auth (bloqué)',
    api_forbidden: 'Accès refusé (bloqué)',
    login_failed: 'Login échoué',
    breach_success: 'Intrusion réussie',
    unauthorized_success: 'Accès non autorisé réussi',
    privilege_abuse: 'Abus de privilège',
    data_exfiltration: 'Exfiltration de données',
    account_takeover: 'Prise de compte',
  }

  function isCriticalAlert(row) {
    const t = row.event_type || ''
    const outcome = row.extra?.outcome || ''
    if (['breach_success', 'unauthorized_success', 'privilege_abuse', 'data_exfiltration', 'account_takeover'].includes(t)) return true
    if (outcome === 'success') return true
    if (Number(row.severity) >= 3 && !['honeypot', 'scanner_probe', 'api_unauthorized', 'api_forbidden', 'login_failed'].includes(t)) return true
    return false
  }

  async function fetchLoginHistory() {
    setLoginLoading(true)
    try {
      const r = await fetch('/api/admin/login-history')
      const d = await r.json()
      if (d && d.rows) {
        setLoginHistory(d.rows)
        setLoginStats(d.stats || null)
      } else {
        setLoginHistory(Array.isArray(d) ? d : [])
      }
    } catch (e) { setLoginHistory([]) }
    finally { setLoginLoading(false) }
  }

  // ---- IP functions ----
  async function fetchBlockedIps() {
    setIpLoading(true)
    try {
      const r = await fetch('/api/admin/blocked-ips')
      const d = await r.json()
      setBlockedIps(Array.isArray(d) ? d : [])
    } catch (e) { setBlockedIps([]) }
    finally { setIpLoading(false) }
  }

  async function addIp() {
    if (!newIp.trim()) return
    setIpBusy(true)
    try {
      const r = await fetch('/api/admin/blocked-ips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip_address: newIp.trim(), reason: newReason.trim() || null })
      })
      if (!r.ok) { const d = await r.json(); throw new Error(d.error || 'Erreur') }
      setNewIp(''); setNewReason('')
      await fetchBlockedIps()
    } catch (e) { alert('Erreur: ' + e.message) }
    finally { setIpBusy(false) }
  }

  async function removeIp(ip) {
    if (!confirm(`Débloquer l'IP ${ip} ?`)) return
    try {
      const r = await fetch('/api/admin/blocked-ips', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip_address: ip })
      })
      if (!r.ok) throw new Error('Erreur')
      await fetchBlockedIps()
    } catch (e) { alert('Erreur: ' + e.message) }
  }

  // ---- User exclusion functions ----
  async function fetchUsers() {
    setUsersLoading(true)
    try {
      const r = await fetch('/api/admin/users')
      const d = await r.json()
      setUsers(Array.isArray(d) ? d : (d.users || []))
    } catch (e) { setUsers([]) }
    finally { setUsersLoading(false) }
  }

  async function toggleExclusion(user) {
    setToggling(prev => ({ ...prev, [user.id]: true }))
    try {
      const r = await fetch(`/api/admin/users/${user.id}/toggle-invitation-excluded`, { method: 'POST' })
      if (!r.ok) throw new Error('Erreur')
      const d = await r.json()
      setUsers(prev => prev.map(u => u.id === user.id ? { ...u, invitation_excluded: d.invitation_excluded } : u))
    } catch (e) { alert('Erreur: ' + e.message) }
    finally { setToggling(prev => ({ ...prev, [user.id]: false })) }
  }

  // ---- Excluded email functions ----
  async function fetchExcludedEmails() {
    setEmailsLoading(true)
    try {
      const r = await fetch('/api/admin/excluded-emails')
      const d = await r.json()
      setExcludedEmails(Array.isArray(d) ? d : [])
    } catch (e) { setExcludedEmails([]) }
    finally { setEmailsLoading(false) }
  }

  async function addExcludedEmail() {
    if (!newExcEmail.trim() || !newExcEmail.includes('@')) return
    setEmailBusy(true)
    try {
      const r = await fetch('/api/admin/excluded-emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newExcEmail.trim(), reason: newExcReason.trim() || null })
      })
      if (!r.ok) { const d = await r.json(); throw new Error(d.error || 'Erreur') }
      setNewExcEmail(''); setNewExcReason('')
      await fetchExcludedEmails()
    } catch (e) { alert('Erreur: ' + e.message) }
    finally { setEmailBusy(false) }
  }

  async function removeExcludedEmail(email) {
    if (!confirm(`Réautoriser les invitations pour ${email} ?`)) return
    try {
      const r = await fetch('/api/admin/excluded-emails', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      })
      if (!r.ok) throw new Error('Erreur')
      await fetchExcludedEmails()
    } catch (e) { alert('Erreur: ' + e.message) }
  }

  const filteredUsers = users.filter(u => {
    const q = userSearch.toLowerCase()
    return !q || (u.first_name || '').toLowerCase().includes(q) ||
      (u.last_name || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q)
  })

  const tabs = [
    { key: 'ips', label: '🚫 IPs bloquées' },
    { key: 'alertes', label: '🪤 Alertes' },
    { key: 'invitations', label: '📧 Exclusions (avec compte)' },
    { key: 'emails', label: '✉️ Exclusions (sans compte)' },
    { key: 'connexions', label: '🔐 Connexions' },
    { key: 'monitoring', label: '📡 Monitoring' },
  ]

  const now = new Date()
  const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000)
  const filteredLogin = loginHistory.filter(row => {
    const q = loginSearch.toLowerCase()
    if (!q) return true
    return (row.email || '').toLowerCase().includes(q) ||
      (row.first_name || '').toLowerCase().includes(q) ||
      (row.last_name || '').toLowerCase().includes(q) ||
      (row.ip_address || '').includes(q)
  })
  const recentlyConnected = loginHistory.filter(r => new Date(r.logged_in_at) > oneDayAgo)

  const filteredAlerts = securityEvents.filter(row => {
    const q = alertsSearch.toLowerCase()
    if (!q) return true
    return (row.ip_address || '').includes(q) ||
      (row.path || '').toLowerCase().includes(q) ||
      (row.user_agent || '').toLowerCase().includes(q) ||
      (row.event_type || '').toLowerCase().includes(q) ||
      (row.email_attempted || '').toLowerCase().includes(q)
  })

  const kpiTone = (lightBg, darkBg) => (isDark ? darkBg : lightBg)

  return (
    <div className="admin-page-root">
      <AdminHeader onToggleSidebar={() => setSidebarOpen(v => !v)} />
      <AdminSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="admin-content" onClick={() => { if (sidebarOpen) setSidebarOpen(false) }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24, color: 'var(--text)' }}>🔒 Sécurité</h1>

          {/* Tabs */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 24, borderBottom: '2px solid var(--border-strong)', paddingBottom: 0, flexWrap: 'wrap', rowGap: 4 }}>
            {tabs.map(t => (
              <button key={t.key} onClick={() => setTab(t.key)} style={{
                padding: '10px 20px', border: 'none', background: 'none', cursor: 'pointer',
                fontWeight: tab === t.key ? 700 : 400,
                color: tab === t.key ? 'var(--accent)' : 'var(--muted)',
                borderBottom: tab === t.key ? '2px solid var(--accent)' : '2px solid transparent',
                marginBottom: -2, fontSize: 14
              }}>{t.label}</button>
            ))}
          </div>

          {/* ===== IPs bloquées ===== */}
          {tab === 'ips' && (
            <div>
              {myIp && (
                <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: '10px 16px', marginBottom: 16, fontSize: 13, color: '#1d4ed8', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span>🌐 Votre adresse IP actuelle :</span>
                  <code style={{ fontWeight: 700, fontSize: 14 }}>{myIp}</code>
                  <button onClick={() => setNewIp(myIp)} style={{ marginLeft: 8, padding: '3px 10px', background: '#dbeafe', border: '1px solid #93c5fd', borderRadius: 4, cursor: 'pointer', fontSize: 12, color: '#1e40af' }}>Copier dans le formulaire</button>
                </div>
              )}
              <div style={{ background:'var(--card)', border: '1px solid #e5e7eb', borderRadius: 8, padding: 20, marginBottom: 20 }}>
                <div style={{ fontWeight: 600, marginBottom: 12 }}>Bloquer une adresse IP</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <div>
                    <label style={{ fontSize: 12, color: '#6b7280', display: 'block', marginBottom: 4 }}>Adresse IP *</label>
                    <input
                      value={newIp} onChange={e => setNewIp(e.target.value)}
                      placeholder="ex: 192.168.1.1"
                      style={{ padding: '8px 12px', border: '1px solid #d1d5db', borderRadius: 6, width: 200 }}
                      onKeyDown={e => e.key === 'Enter' && addIp()}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: '#6b7280', display: 'block', marginBottom: 4 }}>Raison (optionnel)</label>
                    <input
                      value={newReason} onChange={e => setNewReason(e.target.value)}
                      placeholder="ex: Tentative de brute force"
                      style={{ padding: '8px 12px', border: '1px solid #d1d5db', borderRadius: 6, width: 260 }}
                      onKeyDown={e => e.key === 'Enter' && addIp()}
                    />
                  </div>
                  <button onClick={addIp} disabled={ipBusy || !newIp.trim()} style={{
                    padding: '8px 20px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 6,
                    fontWeight: 600, cursor: ipBusy || !newIp.trim() ? 'not-allowed' : 'pointer',
                    opacity: !newIp.trim() ? 0.5 : 1
                  }}>
                    {ipBusy ? '…' : '🚫 Bloquer'}
                  </button>
                </div>
              </div>
              <div style={{ background:'var(--card)', border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid #e5e7eb', fontWeight: 600, fontSize: 14 }}>
                  IPs bloquées ({blockedIps.length})
                </div>
                {ipLoading ? (
                  <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>Chargement…</div>
                ) : blockedIps.length === 0 ? (
                  <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>✅ Aucune IP bloquée</div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background:'var(--row-alt)', borderBottom: '1px solid #e5e7eb' }}>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 13, fontWeight: 600 }}>IP</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 13, fontWeight: 600 }}>Raison</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 13, fontWeight: 600 }}>Date</th>
                        <th style={{ padding: '10px 16px', textAlign: 'center', fontSize: 13, fontWeight: 600 }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {blockedIps.map(ip => (
                        <tr key={ip.ip_address} style={{ borderBottom: '1px solid #f3f4f6' }}>
                          <td style={{ padding: '10px 16px', fontFamily: 'monospace', fontSize: 14, fontWeight: 600, color: '#dc2626' }}>{ip.ip_address}</td>
                          <td style={{ padding: '10px 16px', color:'var(--text-secondary)', fontSize: 13 }}>{ip.reason || '—'}</td>
                          <td style={{ padding: '10px 16px', color: '#6b7280', fontSize: 12 }}>
                            {ip.created_at ? new Date(ip.created_at).toLocaleDateString('fr-FR') : '—'}
                          </td>
                          <td style={{ padding: '10px 16px', textAlign: 'center' }}>
                            <button onClick={() => removeIp(ip.ip_address)} style={{
                              padding: '5px 12px', background: '#fef2f2', color: '#dc2626',
                              border: '1px solid #fca5a5', borderRadius: 4, cursor: 'pointer', fontSize: 12, fontWeight: 600
                            }}>Débloquer</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* ===== EXCLUSIONS D'INVITATION (avec compte) ===== */}
          {tab === 'invitations' && (
            <div>
              <div style={{ background:'var(--thead-bg)', border: '1px solid #fde68a', borderRadius: 8, padding: 14, marginBottom: 20, fontSize: 13, color: '#92400e' }}>
                ⚠️ Les utilisateurs marqués "Exclu" ne recevront plus d'invitation eBrigade ni manuelle tant que leur exclusion est active.
              </div>
              <div style={{ marginBottom: 16 }}>
                <input
                  value={userSearch} onChange={e => setUserSearch(e.target.value)}
                  placeholder="Rechercher un utilisateur…"
                  style={{ padding: '8px 14px', border: '1px solid #d1d5db', borderRadius: 6, width: 300, fontSize: 14 }}
                />
              </div>
              <div style={{ background:'var(--card)', border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid #e5e7eb', fontWeight: 600, fontSize: 14 }}>
                  Utilisateurs ({filteredUsers.length})
                </div>
                {usersLoading ? (
                  <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>Chargement…</div>
                ) : filteredUsers.length === 0 ? (
                  <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>Aucun utilisateur trouvé</div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background:'var(--row-alt)', borderBottom: '1px solid #e5e7eb' }}>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 13, fontWeight: 600 }}>Utilisateur</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 13, fontWeight: 600 }}>Rôle</th>
                        <th style={{ padding: '10px 16px', textAlign: 'center', fontSize: 13, fontWeight: 600 }}>Statut invitation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map(u => (
                        <tr key={u.id} style={{
                          borderBottom: '1px solid #f3f4f6',
                          background: u.invitation_excluded ? '#fef2f2' : 'transparent'
                        }}>
                          <td style={{ padding: '10px 16px' }}>
                            <div style={{ fontWeight: 600, fontSize: 14 }}>{u.first_name || ''} {u.last_name || ''}</div>
                            <div style={{ fontSize: 12, color: '#6b7280' }}>{u.email}</div>
                          </td>
                          <td style={{ padding: '10px 16px', fontSize: 13, color:'var(--text-secondary)' }}>{u.role || '—'}</td>
                          <td style={{ padding: '10px 16px', textAlign: 'center' }}>
                            <button
                              onClick={() => toggleExclusion(u)}
                              disabled={!!toggling[u.id]}
                              style={{
                                padding: '6px 14px',
                                background: u.invitation_excluded ? '#fee2e2' : '#f0fdf4',
                                color: u.invitation_excluded ? '#dc2626' : '#16a34a',
                                border: `1px solid ${u.invitation_excluded ? '#fca5a5' : '#bbf7d0'}`,
                                borderRadius: 6, cursor: 'pointer', fontWeight: 600, fontSize: 12,
                                opacity: toggling[u.id] ? 0.5 : 1
                              }}
                            >
                              {toggling[u.id] ? '…' : (u.invitation_excluded ? '🚫 Exclu' : '✅ Inclus')}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* ===== EMAILS EXCLUS (sans profil) ===== */}
          {tab === 'emails' && (
            <div>
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: 14, marginBottom: 20, fontSize: 13, color: '#1e40af' }}>
                ℹ️ Ajoutez ici les adresses email de personnes qui n'ont pas encore de compte mais ne doivent pas recevoir d'invitation (ni via eBrigade, ni manuellement).
              </div>
              {/* Add form */}
              <div style={{ background:'var(--card)', border: '1px solid #e5e7eb', borderRadius: 8, padding: 20, marginBottom: 20 }}>
                <div style={{ fontWeight: 600, marginBottom: 12 }}>Exclure une adresse email</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <div>
                    <label style={{ fontSize: 12, color: '#6b7280', display: 'block', marginBottom: 4 }}>Adresse email *</label>
                    <input
                      value={newExcEmail} onChange={e => setNewExcEmail(e.target.value)}
                      placeholder="ex: jean.dupont@example.com"
                      type="email"
                      style={{ padding: '8px 12px', border: '1px solid #d1d5db', borderRadius: 6, width: 260 }}
                      onKeyDown={e => e.key === 'Enter' && addExcludedEmail()}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, color: '#6b7280', display: 'block', marginBottom: 4 }}>Raison (optionnel)</label>
                    <input
                      value={newExcReason} onChange={e => setNewExcReason(e.target.value)}
                      placeholder="ex: Déjà parti / Ne souhaite pas"
                      style={{ padding: '8px 12px', border: '1px solid #d1d5db', borderRadius: 6, width: 260 }}
                      onKeyDown={e => e.key === 'Enter' && addExcludedEmail()}
                    />
                  </div>
                  <button onClick={addExcludedEmail} disabled={emailBusy || !newExcEmail.includes('@')} style={{
                    padding: '8px 20px', background: '#f97316', color: '#fff', border: 'none', borderRadius: 6,
                    fontWeight: 600, cursor: emailBusy || !newExcEmail.includes('@') ? 'not-allowed' : 'pointer',
                    opacity: !newExcEmail.includes('@') ? 0.5 : 1
                  }}>
                    {emailBusy ? '…' : '🚫 Exclure'}
                  </button>
                </div>
              </div>
              {/* List */}
              <div style={{ background:'var(--card)', border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid #e5e7eb', fontWeight: 600, fontSize: 14 }}>
                  Emails exclus ({excludedEmails.length})
                </div>
                {emailsLoading ? (
                  <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>Chargement…</div>
                ) : excludedEmails.length === 0 ? (
                  <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>✅ Aucun email exclu</div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background:'var(--row-alt)', borderBottom: '1px solid #e5e7eb' }}>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 13, fontWeight: 600 }}>Email</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 13, fontWeight: 600 }}>Raison</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 13, fontWeight: 600 }}>Date</th>
                        <th style={{ padding: '10px 16px', textAlign: 'center', fontSize: 13, fontWeight: 600 }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {excludedEmails.map(row => (
                        <tr key={row.email} style={{ borderBottom: '1px solid #f3f4f6' }}>
                          <td style={{ padding: '10px 16px', fontFamily: 'monospace', fontSize: 14 }}>{row.email}</td>
                          <td style={{ padding: '10px 16px', color:'var(--text-secondary)', fontSize: 13 }}>{row.reason || '—'}</td>
                          <td style={{ padding: '10px 16px', color: '#6b7280', fontSize: 12 }}>
                            {row.created_at ? new Date(row.created_at).toLocaleDateString('fr-FR') : '—'}
                          </td>
                          <td style={{ padding: '10px 16px', textAlign: 'center' }}>
                            <button onClick={() => removeExcludedEmail(row.email)} style={{
                              padding: '5px 12px', background: '#fff7ed', color: '#f97316',
                              border: '1px solid #fed7aa', borderRadius: 4, cursor: 'pointer', fontSize: 12, fontWeight: 600
                            }}>Réautoriser</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* ===== CONNEXIONS ===== */}
          {tab === 'connexions' && (
            <div>
              {/* Stats cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 20 }}>
                {[
                  { label: 'Total connexions', value: loginStats ? Number(loginStats.total).toLocaleString('fr-FR') : '…', color: isDark ? '#93c5fd' : '#3b82f6', bg: kpiTone('#eff6ff', 'rgba(59,130,246,0.18)'), icon: '🔐' },
                  { label: 'Dernières 24h', value: loginStats ? Number(loginStats.last_24h).toLocaleString('fr-FR') : '…', color: isDark ? '#86efac' : '#16a34a', bg: kpiTone('#f0fdf4', 'rgba(22,163,74,0.18)'), icon: '🟢' },
                  { label: '7 derniers jours', value: loginStats ? Number(loginStats.last_7d).toLocaleString('fr-FR') : '…', color: isDark ? '#c4b5fd' : '#7c3aed', bg: kpiTone('#f5f3ff', 'rgba(124,58,237,0.18)'), icon: '📅' },
                  { label: '30 derniers jours', value: loginStats ? Number(loginStats.last_30d).toLocaleString('fr-FR') : '…', color: isDark ? '#fdba74' : '#ea580c', bg: kpiTone('#fff7ed', 'rgba(234,88,12,0.18)'), icon: '📆' },
                  { label: 'Utilisateurs uniques', value: loginStats ? Number(loginStats.unique_users).toLocaleString('fr-FR') : '…', color: isDark ? '#67e8f9' : '#0891b2', bg: kpiTone('#ecfeff', 'rgba(8,145,178,0.18)'), icon: '👤' },
                  { label: 'Uniques 24h', value: loginStats ? Number(loginStats.unique_24h).toLocaleString('fr-FR') : '…', color: isDark ? '#86efac' : '#16a34a', bg: kpiTone('#f0fdf4', 'rgba(22,163,74,0.18)'), icon: '👥' },
                  { label: 'IP distinctes', value: loginStats ? Number(loginStats.unique_ips).toLocaleString('fr-FR') : '…', color: isDark ? '#f9a8d4' : '#be185d', bg: kpiTone('#fdf2f8', 'rgba(190,24,93,0.18)'), icon: '🌐' },
                  { label: 'Heure de pointe', value: loginStats?.peak_hour || '—', color: isDark ? '#fcd34d' : '#b45309', bg: kpiTone('#fffbeb', 'rgba(180,83,9,0.18)'), icon: '⏰' },
                ].map(c => (
                  <div key={c.label} style={{ background: c.bg, border: `1px solid ${c.color}40`, borderRadius: 10, padding: '14px 16px' }}>
                    <div style={{ fontSize: 20, marginBottom: 4 }}>{c.icon}</div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: c.color }}>{c.value}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{c.label}</div>
                  </div>
                ))}
              </div>

              {/* Full history */}
              <div style={{ background:'var(--card)', border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>Historique récent ({loginHistory.length} dernières entrées)</span>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      value={loginSearch} onChange={e => setLoginSearch(e.target.value)}
                      placeholder="Filtrer…"
                      style={{ padding: '6px 12px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 13, width: 200 }}
                    />
                    <button onClick={fetchLoginHistory} style={{ padding: '6px 14px', background:'var(--row-alt)', border: '1px solid #d1d5db', borderRadius: 6, cursor: 'pointer', fontSize: 13 }}>↻ Rafraîchir</button>
                  </div>
                </div>
                {loginLoading ? (
                  <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>Chargement…</div>
                ) : filteredLogin.length === 0 ? (
                  <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>Aucune connexion enregistrée</div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background:'var(--row-alt)', borderBottom: '1px solid #e5e7eb' }}>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color:'var(--text-secondary)' }}>Utilisateur</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color:'var(--text-secondary)' }}>Rôle</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color:'var(--text-secondary)' }}>IP</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color:'var(--text-secondary)' }}>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLogin.map(row => {
                        const isRecent = new Date(row.logged_in_at) > oneDayAgo
                        return (
                          <tr key={row.id} style={{ borderBottom: '1px solid var(--border)', background: isRecent ? (isDark ? 'rgba(22,163,74,0.14)' : '#f0fdf4') : 'transparent' }}>
                            <td style={{ padding: '9px 16px' }}>
                              <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>{row.first_name} {row.last_name}</div>
                              <div style={{ fontSize: 11, color: 'var(--muted)' }}>{row.email}</div>
                            </td>
                            <td style={{ padding: '9px 16px', fontSize: 12, color:'var(--text-secondary)' }}>{row.role || '—'}</td>
                            <td style={{ padding: '9px 16px', fontFamily: 'monospace', fontSize: 12, color:'var(--text-secondary)' }}>{row.ip_address || '—'}</td>
                            <td style={{ padding: '9px 16px', fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                              {new Date(row.logged_in_at).toLocaleString('fr-FR')}
                              {isRecent && <span style={{ marginLeft: 6, color: '#16a34a', fontWeight: 600, fontSize: 10 }}>● récent</span>}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* ===== ALERTES SÉCURITÉ ===== */}
          {tab === 'alertes' && (
            <div>
              <div style={{ background: isDark ? 'rgba(220,38,38,0.14)' : '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 14, marginBottom: 20, fontSize: 13, color: isDark ? '#fecaca' : '#991b1b' }}>
                🪤 Journal de sécurité — les <strong>suspectes</strong> sont des tentatives bloquées (scans, pièges, accès refusés).
                Les <strong>critiques</strong> sont réservées aux cas où une intrusion ou une manipulation a <strong>réellement abouti</strong>.
                <br />
                Une IP qui touche une <strong>fausse route admin</strong> (piège) est <strong>bloquée automatiquement dès la 1ʳᵉ tentative</strong>.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 20 }}>
                {[
                  { label: 'Total alertes', value: securityStats ? Number(securityStats.total).toLocaleString('fr-FR') : '…', color: isDark ? '#fca5a5' : '#dc2626', bg: kpiTone('#fef2f2', 'rgba(220,38,38,0.18)'), icon: '🪤' },
                  { label: 'Dernières 24h', value: securityStats ? Number(securityStats.last_24h).toLocaleString('fr-FR') : '…', color: isDark ? '#fdba74' : '#ea580c', bg: kpiTone('#fff7ed', 'rgba(234,88,12,0.18)'), icon: '⏱️' },
                  { label: '7 derniers jours', value: securityStats ? Number(securityStats.last_7d).toLocaleString('fr-FR') : '…', color: isDark ? '#c4b5fd' : '#7c3aed', bg: kpiTone('#f5f3ff', 'rgba(124,58,237,0.18)'), icon: '📅' },
                  { label: 'Suspectes (bloquées)', value: securityStats ? Number(securityStats.suspicious ?? 0).toLocaleString('fr-FR') : '…', color: isDark ? '#fdba74' : '#c2410c', bg: kpiTone('#fff7ed', 'rgba(194,65,12,0.18)'), icon: '🟠' },
                  { label: 'Critiques (abouties)', value: securityStats ? Number(securityStats.critical ?? 0).toLocaleString('fr-FR') : '…', color: isDark ? '#fca5a5' : '#b91c1c', bg: kpiTone('#fee2e2', 'rgba(185,28,28,0.18)'), icon: '🔴' },
                  { label: 'IP distinctes', value: securityStats ? Number(securityStats.unique_ips).toLocaleString('fr-FR') : '…', color: isDark ? '#67e8f9' : '#0891b2', bg: kpiTone('#ecfeff', 'rgba(8,145,178,0.18)'), icon: '🌐' },
                ].map(c => (
                  <div key={c.label} style={{ background: c.bg, border: `1px solid ${c.color}40`, borderRadius: 10, padding: '14px 16px' }}>
                    <div style={{ fontSize: 20, marginBottom: 4 }}>{c.icon}</div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: c.color }}>{c.value}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{c.label}</div>
                  </div>
                ))}
              </div>

              <div style={{ background:'var(--card)', border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid #e5e7eb', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>Journal des alertes ({securityEvents.length})</span>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      value={alertsSearch} onChange={e => setAlertsSearch(e.target.value)}
                      placeholder="Filtrer IP, chemin, outil…"
                      style={{ padding: '6px 12px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 13, width: 220 }}
                    />
                    <button type="button" onClick={exportScannerIpsCsv}
                      style={{ padding: '6px 12px', background: '#ecfeff', color: '#0e7490', border: '1px solid #a5f3fc', borderRadius: 6, cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                      📤 Export CSV
                    </button>
                    {abuseConfigured === false && (
                      <button type="button" onClick={() => setAbuseKeyModal(true)}
                        style={{ padding: '6px 12px', background: '#fff7ed', color: '#c2410c', border: '1px solid #fdba74', borderRadius: 6, cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                        🔑 Configurer (1 fois)
                      </button>
                    )}
                    <button type="button" onClick={reportScannerIpsToAbuseIpdb} disabled={reportBusy}
                      style={{
                        padding: '8px 14px',
                        background: reportBusy ? '#9ca3af' : '#dc2626',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        cursor: reportBusy ? 'default' : 'pointer',
                        fontSize: 13,
                        fontWeight: 800,
                      }}>
                      {reportBusy
                        ? '⏳ Envoi…'
                        : `🌍 Signaler à la communauté${reportableCount != null ? ` (${reportableCount})` : ''}`}
                    </button>
                    <button onClick={fetchSecurityEvents} style={{ padding: '6px 14px', background:'var(--row-alt)', border: '1px solid #d1d5db', borderRadius: 6, cursor: 'pointer', fontSize: 13 }}>↻ Rafraîchir</button>
                  </div>
                </div>
                {alertsLoading ? (
                  <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>Chargement…</div>
                ) : filteredAlerts.length === 0 ? (
                  <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>✅ Aucune alerte enregistrée</div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background:'var(--row-alt)', borderBottom: '1px solid #e5e7eb' }}>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600 }}>Date</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600 }}>Type</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600 }}>IP</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600 }}>Requête</th>
                        <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600 }}>Outil / UA</th>
                        <th style={{ padding: '10px 16px', textAlign: 'center', fontSize: 12, fontWeight: 600 }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAlerts.map(row => {
                        const critical = isCriticalAlert(row)
                        const sev = Number(row.severity) || 1
                        const sevColor = critical ? '#dc2626' : sev >= 2 ? '#ea580c' : '#ca8a04'
                        const sevBg = critical
                          ? (isDark ? 'rgba(220,38,38,0.16)' : '#fef2f2')
                          : sev >= 2
                            ? (isDark ? 'rgba(234,88,12,0.16)' : '#fff7ed')
                            : (isDark ? 'rgba(202,138,4,0.14)' : '#fefce8')
                        return (
                          <tr key={row.id} style={{ borderBottom: '1px solid var(--border)', background: sevBg }}>
                            <td style={{ padding: '9px 16px', fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                              {new Date(row.created_at).toLocaleString('fr-FR')}
                            </td>
                            <td style={{ padding: '9px 16px' }}>
                              <span style={{ fontSize: 11, fontWeight: 700, color: sevColor, background:'var(--card)', border: `1px solid ${sevColor}55`, borderRadius: 4, padding: '2px 8px' }}>
                                {eventTypeLabel[row.event_type] || row.event_type}
                              </span>
                              {critical && (
                                <div style={{ fontSize: 10, fontWeight: 700, color: '#dc2626', marginTop: 4 }}>CRITIQUE — a abouti</div>
                              )}
                              {!critical && sev >= 2 && (
                                <div style={{ fontSize: 10, fontWeight: 600, color: '#c2410c', marginTop: 4 }}>suspecte — bloquée</div>
                              )}
                              {row.email_attempted && (
                                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{row.email_attempted}</div>
                              )}
                            </td>
                            <td style={{ padding: '9px 16px', fontFamily: 'monospace', fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>{row.ip_address || '—'}</td>
                            <td style={{ padding: '9px 16px', fontSize: 12 }}>
                              <div style={{ fontFamily: 'monospace', color:'var(--text-secondary)' }}>{row.method} {row.path}</div>
                              {row.query_string && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>?{row.query_string}</div>}
                            </td>
                            <td style={{ padding: '9px 16px', fontSize: 11, color:'var(--text-secondary)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }} title={row.user_agent || ''}>
                              {row.user_agent || '—'}
                            </td>
                            <td style={{ padding: '9px 16px', textAlign: 'center' }}>
                              {row.ip_address && (
                                <button onClick={() => blockIpFromAlert(row.ip_address)} style={{
                                  padding: '5px 10px', background: '#fef2f2', color: '#dc2626',
                                  border: '1px solid #fca5a5', borderRadius: 4, cursor: 'pointer', fontSize: 11, fontWeight: 600
                                }}>Bloquer IP</button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* ===== MONITORING ===== */}
          {tab === 'monitoring' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>État de la plateforme</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    Base PostgreSQL, disque, exports PDF et compteurs métier
                    {monitoring?.checked_at ? ` — maj ${new Date(monitoring.checked_at).toLocaleString('fr-FR')}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={fetchMonitoring}
                  disabled={monitoringLoading}
                  style={{ padding: '8px 14px', background: 'var(--row-alt)', border: '1px solid var(--border-strong)', borderRadius: 6, cursor: monitoringLoading ? 'default' : 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--text)' }}
                >
                  {monitoringLoading ? 'Chargement…' : '↻ Rafraîchir'}
                </button>
              </div>

              {monitoringError && (
                <div style={{ background: isDark ? 'rgba(220,38,38,0.14)' : '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 14, marginBottom: 16, color: isDark ? '#fecaca' : '#991b1b', fontSize: 13 }}>
                  {monitoringError}
                </div>
              )}

              {monitoringLoading && !monitoring && (
                <div style={{ padding: 32, textAlign: 'center', color: 'var(--muted)' }}>Collecte des indicateurs…</div>
              )}

              {monitoring && (() => {
                const level = monitoring.status?.level || 'ok'
                const statusColor = level === 'ok' ? '#16a34a' : level === 'warn' ? '#ea580c' : '#dc2626'
                const statusBg = level === 'ok'
                  ? kpiTone('#f0fdf4', 'rgba(22,163,74,0.16)')
                  : level === 'warn'
                    ? kpiTone('#fff7ed', 'rgba(234,88,12,0.16)')
                    : kpiTone('#fef2f2', 'rgba(220,38,38,0.16)')
                const statusLabel = level === 'ok' ? 'OK' : level === 'warn' ? 'Attention' : 'Critique'
                const db = monitoring.database || {}
                const disk = monitoring.disk?.root || {}
                const exp = monitoring.exports || {}
                const biz = monitoring.business || {}
                const mem = monitoring.app?.memory || {}
                const conn = db.connections || {}

                const cards = [
                  { label: 'Statut global', value: statusLabel, color: statusColor, bg: statusBg, icon: level === 'ok' ? '✅' : level === 'warn' ? '⚠️' : '🔴' },
                  { label: 'Taille DB', value: db.size_label || '—', color: isDark ? '#93c5fd' : '#2563eb', bg: kpiTone('#eff6ff', 'rgba(37,99,235,0.16)'), icon: '🗄️' },
                  { label: 'Ping SQL', value: db.ping_ms != null ? `${db.ping_ms} ms` : '—', color: isDark ? '#86efac' : '#16a34a', bg: kpiTone('#f0fdf4', 'rgba(22,163,74,0.16)'), icon: '⚡' },
                  { label: 'Disque utilisé', value: disk.used_pct != null ? `${disk.used_pct}%` : '—', color: isDark ? '#fdba74' : '#ea580c', bg: kpiTone('#fff7ed', 'rgba(234,88,12,0.16)'), icon: '💾' },
                  { label: 'Disque libre', value: disk.free_label || '—', color: isDark ? '#67e8f9' : '#0891b2', bg: kpiTone('#ecfeff', 'rgba(8,145,178,0.16)'), icon: '📦' },
                  { label: 'Exports PDF', value: exp.size_label || '—', color: isDark ? '#c4b5fd' : '#7c3aed', bg: kpiTone('#f5f3ff', 'rgba(124,58,237,0.16)'), icon: '📄' },
                  { label: 'Fichiers exports', value: exp.files != null ? Number(exp.files).toLocaleString('fr-FR') : '—', color: isDark ? '#f9a8d4' : '#be185d', bg: kpiTone('#fdf2f8', 'rgba(190,24,93,0.16)'), icon: '📁' },
                  { label: 'Connexions PG', value: conn.total != null ? `${conn.total}${conn.max ? ` / ${conn.max}` : ''}` : '—', color: isDark ? '#fcd34d' : '#b45309', bg: kpiTone('#fffbeb', 'rgba(180,83,9,0.16)'), icon: '🔌' },
                ]

                return (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 20 }}>
                      {cards.map(c => (
                        <div key={c.label} style={{ background: c.bg, border: `1px solid ${c.color}40`, borderRadius: 10, padding: '14px 16px' }}>
                          <div style={{ fontSize: 18, marginBottom: 4 }}>{c.icon}</div>
                          <div style={{ fontSize: 20, fontWeight: 800, color: c.color }}>{c.value}</div>
                          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{c.label}</div>
                        </div>
                      ))}
                    </div>

                    {(monitoring.status?.warnings || []).length > 0 && (
                      <div style={{ background: statusBg, border: `1px solid ${statusColor}55`, borderRadius: 8, padding: 12, marginBottom: 16, fontSize: 13, color: statusColor }}>
                        Alertes : {(monitoring.status.warnings || []).join(', ')}
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginBottom: 16 }}>
                      <div style={{ background: 'var(--card)', border: '1px solid var(--border-strong)', borderRadius: 8, overflow: 'hidden' }}>
                        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-strong)', fontWeight: 700, fontSize: 14 }}>Base de données</div>
                        <div style={{ padding: 16, fontSize: 13, color: 'var(--text-secondary)', display: 'grid', gap: 8 }}>
                          <div><strong style={{ color: 'var(--text)' }}>Nom :</strong> {db.name || '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Taille :</strong> {db.size_label || '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Ping :</strong> {db.ping_ms != null ? `${db.ping_ms} ms` : '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Sessions :</strong> {conn.total != null ? `${conn.total} (actives ${conn.active || 0}, idle ${conn.idle || 0})` : '—'}</div>
                          {!db.ok && <div style={{ color: '#dc2626' }}>Erreur : {db.error}</div>}
                        </div>
                      </div>

                      <div style={{ background: 'var(--card)', border: '1px solid var(--border-strong)', borderRadius: 8, overflow: 'hidden' }}>
                        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-strong)', fontWeight: 700, fontSize: 14 }}>Disque & application</div>
                        <div style={{ padding: 16, fontSize: 13, color: 'var(--text-secondary)', display: 'grid', gap: 8 }}>
                          <div><strong style={{ color: 'var(--text)' }}>Disque :</strong> {disk.used_label || '—'} / {disk.total_label || '—'} ({disk.used_pct != null ? `${disk.used_pct}%` : '—'})</div>
                          <div><strong style={{ color: 'var(--text)' }}>Libre :</strong> {disk.free_label || '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Exports :</strong> {exp.path || '—'}{exp.truncated ? ' (échantillon)' : ''}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Node :</strong> {monitoring.app?.node || '—'} · uptime {monitoring.app?.uptime_sec != null ? `${Math.floor(monitoring.app.uptime_sec / 3600)}h` : '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Mémoire RSS :</strong> {mem.rss_label || '—'} (heap {mem.heap_used_label || '—'})</div>
                        </div>
                      </div>

                      <div style={{ background: 'var(--card)', border: '1px solid var(--border-strong)', borderRadius: 8, overflow: 'hidden' }}>
                        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-strong)', fontWeight: 700, fontSize: 14 }}>Compteurs métier</div>
                        <div style={{ padding: 16, fontSize: 13, color: 'var(--text-secondary)', display: 'grid', gap: 8 }}>
                          <div><strong style={{ color: 'var(--text)' }}>Utilisateurs :</strong> {biz.users_active ?? '—'} actifs / {biz.users_total ?? '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Prestations en attente :</strong> {biz.prestations_pending ?? '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Prestations total :</strong> {biz.prestations_total ?? '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Factures :</strong> {biz.invoices_total ?? '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Connexions 24h :</strong> {biz.login_24h ?? '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Alertes sécu 24h :</strong> {biz.security_alerts_24h ?? '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>IPs bloquées :</strong> {biz.blocked_ips ?? '—'}</div>
                          <div><strong style={{ color: 'var(--text)' }}>Support ouverts :</strong> {biz.support_open ?? '—'}</div>
                        </div>
                      </div>
                    </div>

                    <div style={{ background: 'var(--card)', border: '1px solid var(--border-strong)', borderRadius: 8, overflow: 'hidden' }}>
                      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-strong)', fontWeight: 700, fontSize: 14 }}>
                        Tables les plus volumineuses
                      </div>
                      {!db.tables?.length ? (
                        <div style={{ padding: 20, color: 'var(--muted)', textAlign: 'center' }}>Aucune donnée table</div>
                      ) : (
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                          <thead>
                            <tr style={{ background: 'var(--row-alt)', borderBottom: '1px solid var(--border-strong)' }}>
                              <th style={{ padding: '10px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600 }}>Table</th>
                              <th style={{ padding: '10px 16px', textAlign: 'right', fontSize: 12, fontWeight: 600 }}>Taille</th>
                              <th style={{ padding: '10px 16px', textAlign: 'right', fontSize: 12, fontWeight: 600 }}>Lignes (approx.)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {db.tables.map(t => (
                              <tr key={t.name} style={{ borderBottom: '1px solid var(--border)' }}>
                                <td style={{ padding: '9px 16px', fontFamily: 'monospace', fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{t.name}</td>
                                <td style={{ padding: '9px 16px', textAlign: 'right', fontSize: 13, color: 'var(--text-secondary)' }}>{t.total_label}</td>
                                <td style={{ padding: '9px 16px', textAlign: 'right', fontSize: 13, color: 'var(--muted)' }}>{Number(t.approx_rows || 0).toLocaleString('fr-FR')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>

                    {(monitoring.errors || []).length > 0 && (
                      <div style={{ marginTop: 12, fontSize: 12, color: 'var(--muted)' }}>
                        Certains indicateurs partiels : {monitoring.errors.map(e => e.section).join(', ')}
                      </div>
                    )}
                  </>
                )
              })()}
            </div>
          )}

          {abuseKeyModal && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 2400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
              onClick={() => !abuseKeyBusy && setAbuseKeyModal(false)}>
              <div style={{ background:'var(--card)', borderRadius: 12, width: '100%', maxWidth: 480, padding: 22, boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}
                onClick={e => e.stopPropagation()}>
                <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800, color:'var(--text)' }}>Configurer le signalement (1 fois)</h3>
                <p style={{ margin: '0 0 14px', fontSize: 13, color:'var(--text-secondary)', lineHeight: 1.45 }}>
                  Crée un compte gratuit sur{' '}
                  <a href="https://www.abuseipdb.com/account/api" target="_blank" rel="noreferrer" style={{ color: '#2563eb', fontWeight: 700 }}>
                    AbuseIPDB → API
                  </a>
                  , copie ta clé, colle-la ici. Ensuite un seul bouton envoie tous les signalements.
                </p>
                <input
                  type="password"
                  value={abuseKeyInput}
                  onChange={e => setAbuseKeyInput(e.target.value)}
                  placeholder="Clé API AbuseIPDB"
                  style={{ width: '100%', padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 14, boxSizing: 'border-box', marginBottom: 14 }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" disabled={abuseKeyBusy} onClick={() => setAbuseKeyModal(false)}
                    style={{ padding: '9px 14px', background:'var(--row-alt)', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13 }}>
                    Annuler
                  </button>
                  <button type="button" disabled={abuseKeyBusy} onClick={saveAbuseIpdbKeyFromUi}
                    style={{ padding: '9px 14px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
                    {abuseKeyBusy ? 'Enregistrement…' : 'Enregistrer la clé'}
                  </button>
                </div>
              </div>
            </div>
          )}

      </main>
    </div>
  )
}
