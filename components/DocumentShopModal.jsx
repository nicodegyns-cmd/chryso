import React, { useEffect, useState } from 'react'

function modeLabel(mode) {
  return mode === 'drawn' ? 'Signature manuscrite' : 'Bouton Valider'
}

function catalogState(item) {
  if (item.request_status === 'pending') return 'requested'
  if (item.assignment_status === 'signed') return 'signed'
  if (item.assignment_id) return 'assigned'
  return 'available'
}

export default function DocumentShopModal({ onClose, onRequested }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetch('/api/user/document-catalog')
      .then(async (r) => {
        const data = await r.json()
        if (!r.ok) throw new Error(data.message || 'Impossible de charger la boutique')
        if (!cancelled) setItems(data.items || [])
      })
      .catch((err) => { if (!cancelled) setError(err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const filtered = items.filter((item) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    return String(item.name || '').toLowerCase().includes(q)
  })

  function openAssigned(item) {
    if (!item.assignment_id || item.assignment_status === 'signed') return
    onRequested?.({
      kind: 'assignment',
      id: item.assignment_id,
      status: item.assignment_status,
      template_id: item.id,
      name: item.name,
      signature_mode: item.signature_mode,
      signature_when: item.signature_when,
    })
  }

  async function requestDoc(item) {
    setBusyId(item.id)
    setError('')
    try {
      const r = await fetch('/api/user/document-catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId: item.id }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.message || 'Demande impossible')
      onRequested?.(data.item)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 820, width: '100%' }}>
        <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <strong>Boutique de documents</strong>
          <button type="button" className="secondary" onClick={onClose}>Fermer</button>
        </div>
        <div className="modal-body">
          <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 12 }}>
            Vous pouvez demander un nouveau exemplaire même si vous en avez déjà un. Un administrateur validera chaque demande.
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un document…"
            style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 8, border: '1px solid #d1d5db', marginBottom: 14 }}
          />
          {error && (
            <div style={{ padding: 10, background: '#fee2e2', color: '#991b1b', borderRadius: 8, marginBottom: 12 }}>{error}</div>
          )}
          {loading ? (
            <div style={{ padding: 28, textAlign: 'center', color: '#6b7280' }}>Chargement…</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', color: '#6b7280' }}>
              {items.length === 0
                ? 'Aucun document n’est disponible à la demande pour le moment.'
                : 'Aucun document ne correspond à la recherche.'}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 10 }}>
              {filtered.map((item) => {
                const state = catalogState(item)
                const statusColor = state === 'signed' ? '#166534' : state === 'assigned' ? '#92400e' : state === 'requested' ? '#1d4ed8' : '#1d4ed8'
                const statusLabel = state === 'signed'
                  ? 'Déjà reçu / signé'
                  : state === 'assigned'
                    ? 'Un exemplaire à signer'
                    : state === 'requested'
                      ? 'Demande en cours'
                      : 'Disponible'
                const canOpen = state === 'assigned'
                return (
                  <div
                    key={item.id}
                    style={{
                      border: '1px solid #e5e7eb',
                      borderRadius: 10,
                      padding: '12px 12px 10px',
                      background: state === 'signed' ? '#f0fdf4' : state === 'requested' ? '#eff6ff' : '#fff',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: 15, lineHeight: 1.3 }}>{item.name}</div>
                    <div style={{ fontSize: 12, color: '#6b7280' }}>{modeLabel(item.signature_mode)}</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: statusColor }}>{statusLabel}</div>
                    <div style={{ marginTop: 'auto', display: 'grid', gap: 6 }}>
                      {canOpen && (
                        <button
                          type="button"
                          className="secondary"
                          disabled={!!busyId}
                          onClick={() => openAssigned(item)}
                        >
                          Ouvrir
                        </button>
                      )}
                      <button
                        type="button"
                        className="primary"
                        disabled={!!busyId}
                        onClick={() => requestDoc(item)}
                      >
                        {busyId === item.id
                          ? 'Envoi…'
                          : state === 'available'
                            ? 'Demander'
                            : 'Demander à nouveau'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
