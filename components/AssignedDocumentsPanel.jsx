import React, { useEffect, useMemo, useState } from 'react'
import DocumentSignModal from './DocumentSignModal'
import DocumentShopModal from './DocumentShopModal'
import { openAuthenticatedUrl } from '../hooks/useAuthenticatedBlobUrl'

const TABS = [
  { id: 'todo', label: 'À signer' },
  { id: 'request', label: 'Demandes' },
  { id: 'signed', label: 'Signés' },
  { id: 'all', label: 'Tous' },
]

function whenLabel(item) {
  if (item.signature_when === 'login') return 'Obligatoire à la connexion'
  return item.signature_mode === 'drawn' ? 'Signature manuscrite' : 'Validation à la demande'
}

function formatDate(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('fr-BE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function statusMeta(kind, item) {
  if (kind === 'request') {
    return { label: 'En attente admin', bg: '#dbeafe', color: '#1d4ed8', border: '#93c5fd' }
  }
  if (kind === 'pending' && item.signature_when === 'login' && item.blocking !== false) {
    return { label: 'À signer (bloquant)', bg: '#ffedd5', color: '#9a3412', border: '#fdba74' }
  }
  if (kind === 'pending') {
    return { label: 'À signer', bg: '#fef3c7', color: '#92400e', border: '#fcd34d' }
  }
  return { label: 'Signé', bg: '#dcfce7', color: '#166534', border: '#86efac' }
}

function TabBtn({ active, onClick, children, count }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        border: `1px solid ${active ? '#2563eb' : 'var(--border-strong, #e5e7eb)'}`,
        background: active ? '#eff6ff' : 'var(--card, #fff)',
        color: active ? '#1d4ed8' : 'var(--text, #111)',
        borderRadius: 999,
        padding: '6px 12px',
        fontSize: 12,
        fontWeight: 700,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
      }}
    >
      {children}
      <span style={{
        minWidth: 18,
        height: 18,
        padding: '0 6px',
        borderRadius: 999,
        background: active ? '#2563eb' : 'var(--row-alt, #f3f4f6)',
        color: active ? '#fff' : 'var(--text-secondary, #6b7280)',
        fontSize: 11,
        lineHeight: '18px',
        textAlign: 'center',
      }}
      >
        {count}
      </span>
    </button>
  )
}

export default function AssignedDocumentsPanel() {
  const [items, setItems] = useState([])
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [active, setActive] = useState(null)
  const [shopOpen, setShopOpen] = useState(false)
  const [info, setInfo] = useState('')
  const [tab, setTab] = useState('todo')
  const [query, setQuery] = useState('')
  const [tabTouched, setTabTouched] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const mq = window.matchMedia('(max-width: 720px)')
    const apply = () => setIsMobile(!!mq.matches)
    apply()
    if (mq.addEventListener) mq.addEventListener('change', apply)
    else mq.addListener(apply)
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', apply)
      else mq.removeListener(apply)
    }
  }, [])

  async function load() {
    setLoading(true)
    try {
      const r = await fetch('/api/user/assigned-documents')
      const data = await r.json()
      setItems(data.items || [])
      setRequests(data.requests || [])
    } catch {
      setItems([])
      setRequests([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    const onSigned = () => load()
    window.addEventListener('fenix-document-signed', onSigned)
    return () => window.removeEventListener('fenix-document-signed', onSigned)
  }, [])

  const pending = items.filter((i) => i.status === 'pending')
  const signed = items.filter((i) => i.status === 'signed')
  const blockingActive = active?.signature_when === 'login' && active?.status !== 'signed'

  const rows = useMemo(() => [
    ...pending.map((item) => ({
      key: `asg-${item.id}`,
      kind: 'pending',
      name: item.name,
      date: item.created_at,
      extra: whenLabel(item),
      item,
    })),
    ...requests.map((item) => ({
      key: `req-${item.id}`,
      kind: 'request',
      name: item.name,
      date: item.created_at,
      extra: 'Demande envoyée — en attente de validation admin',
      item,
    })),
    ...signed.map((item) => ({
      key: `sig-${item.id}`,
      kind: 'signed',
      name: item.name,
      date: item.signed_at || item.created_at,
      extra: item.signed_at ? `Signé le ${new Date(item.signed_at).toLocaleString('fr-BE')}` : 'Signé',
      item,
    })),
  ], [pending, requests, signed])

  useEffect(() => {
    if (tabTouched || loading) return
    if (pending.length) setTab('todo')
    else if (requests.length) setTab('request')
    else if (signed.length) setTab('signed')
    else setTab('all')
  }, [loading, pending.length, requests.length, signed.length, tabTouched])

  const counts = {
    todo: pending.length,
    request: requests.length,
    signed: signed.length,
    all: rows.length,
  }

  const visible = rows.filter((row) => {
    if (tab === 'todo' && row.kind !== 'pending') return false
    if (tab === 'request' && row.kind !== 'request') return false
    if (tab === 'signed' && row.kind !== 'signed') return false
    const q = query.trim().toLowerCase()
    if (!q) return true
    return String(row.name || '').toLowerCase().includes(q)
  })

  const empty = items.length === 0 && requests.length === 0

  function openRow(row) {
    if (row.kind === 'pending' || row.kind === 'signed') setActive(row.item)
  }

  async function downloadPdf(item) {
    try {
      await openAuthenticatedUrl(`/api/user/assigned-documents/${item.id}/pdf`, {
        download: true,
        filename: `${String(item.name || 'document').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'document'}-signe.pdf`,
      })
    } catch (err) {
      setInfo(err.message || 'Impossible d’ouvrir le PDF.')
    }
  }

  return (
    <div className="admin-card card" style={{ padding: 16, marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 800 }}>Documents à signer</div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary, #6b7280)', marginTop: 2 }}>
            Demandez un document : un administrateur le valide, puis vous pourrez le signer.
          </div>
        </div>
        <button type="button" className="primary" onClick={() => setShopOpen(true)}>
          Demande de document
        </button>
      </div>

      {info && (
        <div style={{ padding: '8px 10px', background: '#eff6ff', color: '#1e40af', borderRadius: 8, marginTop: 10, fontSize: 13 }}>
          {info}
        </div>
      )}

      {loading ? (
        <div style={{ padding: '16px 0', color: 'var(--text-secondary, #6b7280)' }}>Chargement…</div>
      ) : empty ? (
        <div style={{ padding: '14px 0 2px', color: 'var(--text-secondary, #6b7280)', fontSize: 13 }}>
          Aucun document à signer. Cliquez sur « Demande de document » pour ouvrir la boutique.
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 14 }}>
            {TABS.map((item) => (
              <TabBtn
                key={item.id}
                active={tab === item.id}
                count={counts[item.id]}
                onClick={() => {
                  setTabTouched(true)
                  setTab(item.id)
                }}
              >
                {item.label}
              </TabBtn>
            ))}
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher…"
              style={{
                marginLeft: 'auto',
                minWidth: 180,
                flex: '1 1 180px',
                maxWidth: 280,
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid var(--input-border, #d1d5db)',
                background: 'var(--input-bg, #fff)',
                color: 'var(--text, #111)',
                fontSize: 13,
              }}
            />
          </div>

          <div style={{ marginTop: 12, border: '1px solid var(--border-strong, #e5e7eb)', borderRadius: 10, overflow: 'hidden' }}>
            {isMobile ? (
              <div style={{ display: 'grid', gap: 10, padding: 10 }}>
                {visible.length === 0 ? (
                  <div style={{ padding: 16, color: 'var(--text-secondary, #6b7280)', textAlign: 'center' }}>
                    Aucun document dans cet onglet.
                  </div>
                ) : visible.map((row) => {
                  const st = statusMeta(row.kind, row.item)
                  const canOpen = row.kind === 'pending' || row.kind === 'signed'
                  return (
                    <div
                      key={row.key}
                      style={{
                        border: '1px solid var(--border-strong, #e5e7eb)',
                        borderRadius: 10,
                        padding: 12,
                        background: 'var(--card, #fff)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                        <div style={{ fontWeight: 800, lineHeight: 1.3, flex: 1 }}>{row.name}</div>
                        <span style={{
                          flexShrink: 0,
                          fontSize: 11,
                          fontWeight: 700,
                          color: st.color,
                          background: st.bg,
                          border: `1px solid ${st.border}`,
                          borderRadius: 999,
                          padding: '3px 8px',
                        }}
                        >
                          {st.label}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary, #6b7280)', marginTop: 6 }}>{row.extra}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary, #6b7280)', marginTop: 2 }}>{formatDate(row.date)}</div>
                      {canOpen ? (
                        <button
                          type="button"
                          className="primary"
                          onClick={() => openRow(row)}
                          style={{ width: '100%', marginTop: 10, minHeight: 44 }}
                        >
                          Ouvrir
                        </button>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            ) : (
              <div style={{ maxHeight: 420, overflow: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: 'var(--thead-bg, #f9fafb)', textAlign: 'left' }}>
                      <th style={{ padding: '9px 12px', fontWeight: 700, position: 'sticky', top: 0, background: 'var(--thead-bg, #f9fafb)', zIndex: 1 }}>Document</th>
                      <th style={{ padding: '9px 12px', fontWeight: 700, whiteSpace: 'nowrap', position: 'sticky', top: 0, background: 'var(--thead-bg, #f9fafb)', zIndex: 1 }}>Statut</th>
                      <th style={{ padding: '9px 12px', fontWeight: 700, whiteSpace: 'nowrap', position: 'sticky', top: 0, background: 'var(--thead-bg, #f9fafb)', zIndex: 1 }}>Date</th>
                      <th style={{ padding: '9px 12px', fontWeight: 700, textAlign: 'right', position: 'sticky', top: 0, background: 'var(--thead-bg, #f9fafb)', zIndex: 1 }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ padding: 18, color: 'var(--text-secondary, #6b7280)', textAlign: 'center' }}>
                          Aucun document dans cet onglet.
                        </td>
                      </tr>
                    ) : visible.map((row, i) => {
                      const st = statusMeta(row.kind, row.item)
                      return (
                        <tr
                          key={row.key}
                          style={{
                            background: i % 2 === 0 ? 'var(--card, #fff)' : 'var(--row-alt, #f9fafb)',
                            borderTop: '1px solid var(--border-strong, #e5e7eb)',
                          }}
                        >
                          <td style={{ padding: '8px 12px', verticalAlign: 'middle' }}>
                            <div style={{ fontWeight: 700, lineHeight: 1.3 }}>{row.name}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-secondary, #6b7280)', marginTop: 2 }}>{row.extra}</div>
                          </td>
                          <td style={{ padding: '8px 12px', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                            <span style={{
                              display: 'inline-block',
                              fontSize: 11,
                              fontWeight: 700,
                              color: st.color,
                              background: st.bg,
                              border: `1px solid ${st.border}`,
                              borderRadius: 999,
                              padding: '2px 8px',
                            }}
                            >
                              {st.label}
                            </span>
                          </td>
                          <td style={{ padding: '8px 12px', verticalAlign: 'middle', whiteSpace: 'nowrap', color: 'var(--text-secondary, #6b7280)' }}>
                            {formatDate(row.date)}
                          </td>
                          <td style={{ padding: '8px 12px', verticalAlign: 'middle', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            {row.kind === 'pending' ? (
                              <button type="button" className="primary" onClick={() => openRow(row)}>
                                Ouvrir
                              </button>
                            ) : row.kind === 'signed' ? (
                              <div style={{ display: 'inline-flex', gap: 6 }}>
                                <button type="button" className="primary" onClick={() => openRow(row)}>
                                  Ouvrir
                                </button>
                                <button type="button" className="secondary" onClick={() => downloadPdf(row.item)}>
                                  PDF
                                </button>
                              </div>
                            ) : (
                              <span style={{ fontSize: 12, color: 'var(--text-secondary, #6b7280)' }}>—</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {visible.length > 8 && (
              <div style={{ padding: '7px 12px', fontSize: 12, color: 'var(--text-secondary, #6b7280)', borderTop: '1px solid var(--border-strong, #e5e7eb)', background: 'var(--thead-bg, #f9fafb)' }}>
                {visible.length} document{visible.length > 1 ? 's' : ''} — faites défiler pour voir la suite
              </div>
            )}
          </div>
        </>
      )}

      {shopOpen && (
        <DocumentShopModal
          onClose={() => setShopOpen(false)}
          onRequested={(item) => {
            setShopOpen(false)
            load()
            if (item?.kind === 'assignment' && item?.status !== 'signed') {
              setActive(item)
              setInfo('')
              return
            }
            setActive(null)
            setTabTouched(true)
            setTab('request')
            setInfo('Demande envoyée. Un administrateur doit la valider avant que le document soit généré.')
          }}
        />
      )}

      {active && (
        <DocumentSignModal
          assignment={active}
          blocking={blockingActive}
          onClose={() => setActive(null)}
          onSigned={() => {
            setActive(null)
            load()
            try { window.dispatchEvent(new Event('fenix-document-signed')) } catch { /* ignore */ }
          }}
        />
      )}
    </div>
  )
}
