import React, { useCallback, useEffect, useMemo, useState } from 'react'
import AdminHeader from '../../components/AdminHeader'
import AdminSidebar from '../../components/AdminSidebar'
import { useRouteGuard } from '../../hooks/useRouteGuard'

const ACTION_FILTERS = [
  { value: '', label: 'Toutes les actions' },
  { value: 'login', label: 'Connexion' },
  { value: 'view_garde', label: 'Planning' },
  { value: 'open_addresses', label: 'Adresses' },
  { value: 'copy', label: 'Copie' },
  { value: 'print', label: 'Impression' },
  { value: 'click_phone', label: 'Téléphone' },
  { value: 'click_maps', label: 'Google Maps' },
  { value: 'geocode', label: 'Carte' },
  { value: 'session_start', label: 'Ouverture page' },
  { value: 'accept_terms', label: 'Acceptation CGU' },
]

function displayName(row) {
  const name = [row.first_name, row.last_name].filter(Boolean).join(' ').trim()
  return name || row.email || `Utilisateur #${row.id || row.user_id || '—'}`
}

function formatWhen(value) {
  if (!value) return '—'
  return new Date(value).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function timeAgo(value) {
  if (!value) return 'jamais'
  const ms = Date.now() - new Date(value).getTime()
  if (ms < 45 * 1000) return 'à l’instant'
  const min = Math.round(ms / 60000)
  if (min < 60) return `il y a ${min} min`
  const hours = Math.round(min / 60)
  if (hours < 24) return `il y a ${hours} h`
  const days = Math.round(hours / 24)
  return `il y a ${days} j`
}

function riskStyle(risk) {
  if (risk >= 2) return { bg: '#fef2f2', fg: '#991b1b', border: '#fecaca', label: 'Alerte extraction' }
  if (risk >= 1) return { bg: '#fffbeb', fg: '#92400e', border: '#fde68a', label: 'À surveiller' }
  return { bg: '#f0fdf4', fg: '#166534', border: '#bbf7d0', label: 'Normal' }
}

function RiskBadge({ risk }) {
  const tone = riskStyle(risk)
  return (
    <span style={{
      display: 'inline-block',
      padding: '2px 8px',
      borderRadius: 999,
      fontSize: 11,
      fontWeight: 800,
      background: tone.bg,
      color: tone.fg,
      border: `1px solid ${tone.border}`,
      whiteSpace: 'nowrap',
    }}>
      {tone.label}
    </span>
  )
}

function Kpi({ icon, value, label, color }) {
  return (
    <div style={{
      background: 'var(--card, #fff)',
      border: '1px solid var(--border-strong, #e5e7eb)',
      borderRadius: 12,
      padding: '14px 16px',
    }}>
      <div style={{ fontSize: 18, marginBottom: 4 }}>{icon}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color }}>{value}</div>
      <div style={{ fontSize: 12, color: 'var(--muted, #6b7280)', marginTop: 2 }}>{label}</div>
    </div>
  )
}

export default function AdminDispatcheursPage() {
  const { ready } = useRouteGuard('admin')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedUserId, setSelectedUserId] = useState('')
  const [action, setAction] = useState('')
  const [minRisk, setMinRisk] = useState(0)
  const [hours, setHours] = useState(72)
  const [showPresence, setShowPresence] = useState(false)

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ hours: String(hours), limit: '500' })
      if (selectedUserId) params.set('user_id', selectedUserId)
      if (action) params.set('action', action)
      if (Number(minRisk) > 0) params.set('min_risk', String(minRisk))
      if (showPresence) params.set('presence', '1')
      const res = await fetch(`/api/admin/dispatcher-activity?${params}`)
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.message || json.error || `Erreur ${res.status}`)
      setData(json)
    } catch (err) {
      setError(err.message || 'Impossible de charger la surveillance')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [hours, selectedUserId, action, minRisk, showPresence])

  useEffect(() => {
    if (!ready) return
    load()
    const timer = setInterval(() => load({ silent: true }), 20000)
    return () => clearInterval(timer)
  }, [ready, load])

  const events = useMemo(() => {
    const rows = data?.events || []
    if (showPresence) return rows
    return rows.filter((row) => !['heartbeat', 'tab_hidden', 'tab_visible'].includes(row.action))
  }, [data, showPresence])

  if (!ready) return <div style={{ padding: 20 }}>Vérification des droits…</div>

  const stats = data?.stats || {}
  const dispatchers = data?.dispatchers || []
  const alerts = data?.alerts || []

  return (
    <div className="admin-page-root">
      <AdminHeader onToggleSidebar={() => setSidebarOpen((v) => !v)} />
      <AdminSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="admin-content" onClick={() => { if (sidebarOpen) setSidebarOpen(false) }}>
        <div className="admin-header">
          <h1>Surveillance dispatcheurs</h1>
          <div className="small-muted">
            Journal des accès aux données de garde (adresses, téléphones). Rafraîchi toutes les 20 secondes.
          </div>
        </div>

        <div style={{
          background: '#fef2f2',
          border: '1px solid #fecaca',
          color: '#991b1b',
          borderRadius: 12,
          padding: 14,
          marginBottom: 18,
          fontSize: 13,
          lineHeight: 1.5,
        }}>
          Données personnelles. Toute copie, extraction ou consultation hors mission doit être identifiée ici.
          Les copies presse-papiers, impressions et ouvertures massives d’adresses passent en alerte.
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 18 }}>
          <Kpi icon="🟢" value={stats.online ?? '…'} label="En ligne maintenant" color="#16a34a" />
          <Kpi icon="👤" value={stats.dispatcher_count ?? '…'} label="Comptes dispatcheur" color="#0f766e" />
          <Kpi icon="📋" value={stats.views_24h ?? '…'} label="Consultations 24 h" color="#2563eb" />
          <Kpi icon="📍" value={stats.addresses_24h ?? '…'} label="Adresses ouvertes 24 h" color="#7c3aed" />
          <Kpi icon="📋" value={stats.copies_24h ?? '…'} label="Copies / impressions 24 h" color="#dc2626" />
          <Kpi icon="🚨" value={stats.alerts_24h ?? '…'} label="Alertes 24 h" color="#b91c1c" />
        </div>

        {error && (
          <div className="admin-card card" style={{ padding: 16, color: '#991b1b', marginBottom: 16 }}>
            {error}
          </div>
        )}

        {alerts.length > 0 && (
          <div className="admin-card card" style={{ marginBottom: 16, overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border, #e5e7eb)', fontWeight: 800 }}>
              Alertes extraction — 24 h ({alerts.length})
            </div>
            <div style={{ maxHeight: 280, overflow: 'auto' }}>
              {alerts.map((row) => (
                <div key={row.id} style={{
                  padding: '10px 16px',
                  borderBottom: '1px solid var(--border, #e5e7eb)',
                  display: 'grid',
                  gridTemplateColumns: 'minmax(140px, 1fr) minmax(160px, 1.4fr) auto',
                  gap: 10,
                  alignItems: 'center',
                }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{displayName(row)}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted, #6b7280)' }}>{row.email}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{row.action_label}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>{row.summary}</div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 12, color: 'var(--muted, #6b7280)', whiteSpace: 'nowrap' }}>
                    <div>{formatWhen(row.created_at)}</div>
                    <div style={{ fontFamily: 'monospace' }}>{row.ip_address || '—'}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="admin-card card" style={{ marginBottom: 16, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border, #e5e7eb)', display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
            <strong>Dispatcheurs</strong>
            <button type="button" className="secondary" onClick={() => load()} disabled={loading}>
              {loading ? 'Chargement…' : 'Rafraîchir'}
            </button>
          </div>
          {loading && !data ? (
            <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>Chargement…</div>
          ) : dispatchers.length === 0 ? (
            <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>Aucun compte dispatcheur</div>
          ) : (
            <div style={{ overflow: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--row-alt, #f8fafc)' }}>
                    {['Personne', 'CGU', 'Présence', 'Dernière action', 'IP', '24 h', ''].map((h) => (
                      <th key={h} style={{ textAlign: 'left', padding: '10px 14px', fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dispatchers.map((person) => {
                    const selected = String(selectedUserId) === String(person.id)
                    return (
                      <tr
                        key={person.id}
                        onClick={() => setSelectedUserId(selected ? '' : String(person.id))}
                        style={{
                          borderTop: '1px solid var(--border, #e5e7eb)',
                          cursor: 'pointer',
                          background: selected ? 'rgba(15,118,110,0.08)' : person.online ? 'rgba(22,163,74,0.08)' : 'transparent',
                        }}
                      >
                        <td style={{ padding: '10px 14px' }}>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{displayName(person)}</div>
                          <div style={{ fontSize: 11, color: 'var(--muted, #6b7280)' }}>{person.email}</div>
                        </td>
                        <td style={{ padding: '10px 14px', fontSize: 12 }}>
                          {person.accepted_terms ? (
                            <span style={{ color: '#166534', fontWeight: 800 }}>Acceptées</span>
                          ) : (
                            <span style={{ color: '#991b1b', fontWeight: 800 }}>En attente</span>
                          )}
                        </td>
                        <td style={{ padding: '10px 14px', fontSize: 12 }}>
                          <div style={{ fontWeight: 800, color: person.online ? '#16a34a' : '#64748b' }}>
                            {person.online ? 'En ligne' : 'Hors ligne'}
                          </div>
                          <div style={{ color: 'var(--muted, #6b7280)' }}>{timeAgo(person.last_seen_at)}</div>
                        </td>
                        <td style={{ padding: '10px 14px', fontSize: 12 }}>
                          {person.last_action_label || '—'}
                          {person.last_risk > 0 ? (
                            <div style={{ marginTop: 4 }}><RiskBadge risk={person.last_risk} /></div>
                          ) : null}
                        </td>
                        <td style={{ padding: '10px 14px', fontFamily: 'monospace', fontSize: 12 }}>{person.last_ip || '—'}</td>
                        <td style={{ padding: '10px 14px', fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>
                          {person.views_24h} planning · {person.addresses_24h} adresses
                          {person.copies_24h > 0 ? ` · ${person.copies_24h} copie(s)` : ''}
                          {person.alerts_24h > 0 ? (
                            <div style={{ color: '#991b1b', fontWeight: 800 }}>{person.alerts_24h} alerte(s)</div>
                          ) : null}
                        </td>
                        <td style={{ padding: '10px 14px', fontSize: 12, color: '#0f766e', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {selected ? 'Filtre actif' : 'Voir le journal'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="admin-card card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border, #e5e7eb)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <strong>Journal d’activité ({events.length})</strong>
              <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" checked={showPresence} onChange={(e) => setShowPresence(e.target.checked)} />
                Afficher les battements de présence
              </label>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              <select value={action} onChange={(e) => setAction(e.target.value)} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-strong, #d1d5db)' }}>
                {ACTION_FILTERS.map((opt) => (
                  <option key={opt.value || 'all'} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              <select value={String(minRisk)} onChange={(e) => setMinRisk(Number(e.target.value))} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-strong, #d1d5db)' }}>
                <option value="0">Tous les niveaux</option>
                <option value="1">À surveiller et alertes</option>
                <option value="2">Alertes uniquement</option>
              </select>
              <select value={String(hours)} onChange={(e) => setHours(Number(e.target.value))} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-strong, #d1d5db)' }}>
                <option value="24">24 heures</option>
                <option value="72">3 jours</option>
                <option value="168">7 jours</option>
                <option value="720">30 jours</option>
              </select>
              {selectedUserId ? (
                <button type="button" className="secondary" onClick={() => setSelectedUserId('')}>
                  Tous les dispatcheurs
                </button>
              ) : null}
            </div>
          </div>
          {events.length === 0 ? (
            <div style={{ padding: 24, color: '#6b7280', textAlign: 'center' }}>
              Aucune activité enregistrée pour ces filtres. Le journal commence à se remplir dès qu’un dispatcheur ouvre la garde du jour.
            </div>
          ) : (
            <div style={{ overflow: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--row-alt, #f8fafc)' }}>
                    {['Quand', 'Dispatcheur', 'Action', 'Détail', 'Risque', 'IP'].map((h) => (
                      <th key={h} style={{ textAlign: 'left', padding: '10px 14px', fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {events.map((row) => (
                    <tr key={row.id} style={{
                      borderTop: '1px solid var(--border, #e5e7eb)',
                      background: row.risk >= 2 ? 'rgba(220,38,38,0.06)' : row.risk >= 1 ? 'rgba(245,158,11,0.08)' : 'transparent',
                    }}>
                      <td style={{ padding: '9px 14px', fontSize: 12, whiteSpace: 'nowrap', color: 'var(--muted, #6b7280)' }}>
                        {formatWhen(row.created_at)}
                      </td>
                      <td style={{ padding: '9px 14px' }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{displayName(row)}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted, #6b7280)' }}>{row.email}</div>
                      </td>
                      <td style={{ padding: '9px 14px', fontSize: 13, fontWeight: 700 }}>{row.action_label}</td>
                      <td style={{ padding: '9px 14px', fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>{row.summary}</td>
                      <td style={{ padding: '9px 14px' }}><RiskBadge risk={row.risk} /></td>
                      <td style={{ padding: '9px 14px', fontFamily: 'monospace', fontSize: 12 }}>{row.ip_address || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
