import React, { useCallback, useEffect, useState } from 'react'

function StatCard({ label, value, color }) {
  return (
    <div className="support-stat-card" style={{ borderTopColor: color || '#2563eb' }}>
      <div className="support-stat-value">{value ?? '—'}</div>
      <div className="support-stat-label">{label}</div>
    </div>
  )
}

function formatMonth(monthStr) {
  if (!monthStr) return ''
  const [y, m] = monthStr.split('-')
  const months = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc']
  return `${months[Number(m) - 1]} ${y}`
}

export default function SupportStatsPanel() {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [userFilter, setUserFilter] = useState('all')

  const loadStats = useCallback(() => {
    setLoading(true)
    const params = new URLSearchParams({ stats: '1' })
    if (userFilter && userFilter !== 'all') params.set('user_id', userFilter)
    fetch(`/api/admin/support?${params}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => setStats(d))
      .catch(() => setStats(null))
      .finally(() => setLoading(false))
  }, [userFilter])

  useEffect(() => { loadStats() }, [loadStats])

  if (loading && !stats) return <div className="small-muted">Chargement des statistiques…</div>
  if (!stats) return <div className="support-error">Impossible de charger les statistiques.</div>

  const { totals, by_status, by_category, by_month, by_user, users, filtered_user, avg_response_hours } = stats
  const maxMonth = Math.max(...(by_month || []).map(m => m.count), 1)
  const userOptions = stats.users || users || []

  return (
    <div className="support-stats">
      <div className="support-stats-toolbar">
        <label htmlFor="support-stats-user-filter">Filtrer par utilisateur</label>
        <select
          id="support-stats-user-filter"
          value={userFilter}
          onChange={e => setUserFilter(e.target.value)}
          disabled={loading}
        >
          <option value="all">Tous les utilisateurs</option>
          {userOptions.map(u => (
            <option key={u.user_id} value={u.user_id}>
              {u.user_name} ({u.user_email})
            </option>
          ))}
        </select>
        {loading && <span className="small-muted">Mise à jour…</span>}
      </div>

      {filtered_user && (
        <div className="support-stats-filter-banner">
          Statistiques pour <strong>{filtered_user.user_name}</strong> ({filtered_user.user_email})
        </div>
      )}

      <div className="support-stats-cards">
        <StatCard label="Total demandes" value={totals.total} color="#2563eb" />
        <StatCard label="Actives" value={totals.active} color="#d97706" />
        <StatCard label="En attente admin" value={totals.awaiting_admin} color="#dc2626" />
        <StatCard label="Fermées" value={totals.closed} color="#6b7280" />
        <StatCard
          label="Délai moyen de réponse"
          value={avg_response_hours != null ? `${avg_response_hours}h` : '—'}
          color="#059669"
        />
      </div>

      <div className="support-stats-grid">
        <div className="support-stats-section">
          <h4>Par statut</h4>
          <table className="support-stats-table">
            <thead>
              <tr><th>Statut</th><th>Nombre</th></tr>
            </thead>
            <tbody>
              {(by_status || []).map(row => (
                <tr key={row.status}>
                  <td>{row.label}</td>
                  <td><strong>{row.count}</strong></td>
                </tr>
              ))}
              {(!by_status || by_status.length === 0) && (
                <tr><td colSpan={2} className="small-muted">Aucune donnée</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="support-stats-section">
          <h4>Par catégorie</h4>
          <table className="support-stats-table">
            <thead>
              <tr><th>Catégorie</th><th>Nombre</th></tr>
            </thead>
            <tbody>
              {(by_category || []).map(row => (
                <tr key={row.category}>
                  <td>{row.label}</td>
                  <td><strong>{row.count}</strong></td>
                </tr>
              ))}
              {(!by_category || by_category.length === 0) && (
                <tr><td colSpan={2} className="small-muted">Aucune donnée</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {userFilter === 'all' && (
        <div className="support-stats-section">
          <h4>Par utilisateur</h4>
          <table className="support-stats-table">
            <thead>
              <tr>
                <th>Utilisateur</th>
                <th>Email</th>
                <th>Total</th>
                <th>Actives</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {(by_user || []).map(row => (
                <tr key={row.user_id}>
                  <td>{row.user_name}</td>
                  <td className="small-muted">{row.user_email}</td>
                  <td><strong>{row.count}</strong></td>
                  <td>{row.active_count}</td>
                  <td>
                    <button
                      type="button"
                      className="secondary btn-sm"
                      onClick={() => setUserFilter(String(row.user_id))}
                    >
                      Filtrer
                    </button>
                  </td>
                </tr>
              ))}
              {(!by_user || by_user.length === 0) && (
                <tr><td colSpan={5} className="small-muted">Aucune demande enregistrée</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="support-stats-section">
        <h4>Demandes par mois (12 derniers mois)</h4>
        {(by_month || []).length === 0 ? (
          <p className="small-muted">Aucune demande enregistrée.</p>
        ) : (
          <div className="support-month-chart">
            {(by_month || []).map(row => (
              <div key={row.month} className="support-month-bar-row">
                <span className="support-month-label">{formatMonth(row.month)}</span>
                <div className="support-month-bar-track">
                  <div
                    className="support-month-bar-fill"
                    style={{ width: `${(row.count / maxMonth) * 100}%` }}
                  />
                </div>
                <span className="support-month-count">{row.count}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
