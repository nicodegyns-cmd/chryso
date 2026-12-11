import React, { useEffect, useMemo, useState } from 'react'
import AdminHeader from '../../components/AdminHeader'
import AdminSidebar from '../../components/AdminSidebar'
import DocumentPageEditor from '../../components/DocumentPageEditor'
import { useRouteGuard } from '../../hooks/useRouteGuard'
import { openAuthenticatedUrl } from '../../hooks/useAuthenticatedBlobUrl'

function TabButton({ active, onClick, children, count, alert }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: '8px 14px',
        borderRadius: 8,
        border: '1px solid',
        borderColor: active ? '#2563eb' : 'var(--border-strong, #d1d5db)',
        background: active ? '#eff6ff' : 'var(--card, #fff)',
        color: active ? '#1d4ed8' : 'var(--text, #374151)',
        fontWeight: active ? 700 : 500,
        cursor: 'pointer',
        fontSize: 14,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
      }}
    >
      {children}
      {count != null ? (
        <span style={{
          minWidth: 18,
          height: 18,
          padding: '0 6px',
          borderRadius: 999,
          background: alert ? '#dc2626' : (active ? '#2563eb' : 'var(--row-alt, #f3f4f6)'),
          color: alert || active ? '#fff' : 'var(--text-secondary, #6b7280)',
          fontSize: 11,
          lineHeight: '18px',
          textAlign: 'center',
          fontWeight: 700,
        }}
        >
          {count}
        </span>
      ) : null}
    </button>
  )
}

function SettingsBtn({ active, onClick, children, mark }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: '7px 12px',
        borderRadius: 8,
        border: `1px solid ${active ? '#2563eb' : 'var(--border-strong, #d1d5db)'}`,
        background: active ? '#eff6ff' : 'var(--card, #fff)',
        color: active ? '#1d4ed8' : 'var(--text, #374151)',
        fontWeight: active ? 700 : 600,
        cursor: 'pointer',
        fontSize: 13,
      }}
    >
      {children}{mark ? ' •' : ''}
    </button>
  )
}

function statusBadge(status, row) {
  if (status === 'signed') {
    return { label: 'Signé', bg: '#dcfce7', color: '#166534' }
  }
  if (row?.signature_when === 'login' && row?.blocking === false) {
    return { label: 'En attente (non bloquant)', bg: '#e0e7ff', color: '#3730a3' }
  }
  return { label: 'En attente', bg: '#fef3c7', color: '#92400e' }
}

function userRoles(u) {
  const raw = Array.isArray(u?.role) ? u.role : String(u?.role || '').split(/[,;]/)
  return raw.map((r) => String(r).trim().toLowerCase()).filter(Boolean)
}

function userLabel(u) {
  return [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || u.email
}

const EMPTY = '<p></p>'

function modeLabel(mode) {
  return mode === 'drawn' ? 'Signature manuscrite' : 'Bouton Valider'
}

function whenLabel(when) {
  return when === 'login' ? 'À la connexion (bloquant)' : 'À la demande'
}

function inputStyle() {
  return {
    width: '100%',
    maxWidth: 480,
    padding: '10px 12px',
    borderRadius: 8,
    border: '1px solid var(--input-border, #d1d5db)',
    background: 'var(--input-bg)',
    color: 'var(--text)',
  }
}

const DEFAULT_SIGNATURE_DISPLAY = {
  title: true,
  drawing: true,
  name: true,
  datetime: true,
  ip: true,
}

function parseSignatureDisplay(value) {
  const src = value && typeof value === 'object' ? value : {}
  return {
    title: src.title !== false,
    drawing: src.drawing !== false,
    name: src.name !== false,
    datetime: src.datetime !== false,
    ip: src.ip !== false,
  }
}

export default function AdminCreerDocumentPage() {
  const { ready } = useRouteGuard('admin')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [view, setView] = useState('list')
  const [listTab, setListTab] = useState('demandes')
  const [signatureRows, setSignatureRows] = useState([])
  const [signatureQuery, setSignatureQuery] = useState('')
  const [signatureStatus, setSignatureStatus] = useState('all')
  const [signatureDocId, setSignatureDocId] = useState('')
  const [openingPdfId, setOpeningPdfId] = useState(null)

  const [editingId, setEditingId] = useState(null)
  const [name, setName] = useState('')
  const [html, setHtml] = useState(EMPTY)
  const [signatureMode, setSignatureMode] = useState('validate')
  const [signatureWhen, setSignatureWhen] = useState('on_demand')
  const [signatureDisplay, setSignatureDisplay] = useState(DEFAULT_SIGNATURE_DISPLAY)
  const [serviceSignature, setServiceSignature] = useState('')
  const [serviceSignatureLabel, setServiceSignatureLabel] = useState('')
  const [isTemplate, setIsTemplate] = useState(true)
  const [inShop, setInShop] = useState(false)
  const [settingsPanel, setSettingsPanel] = useState(null)
  const [fromTemplateId, setFromTemplateId] = useState('')
  const [assignments, setAssignments] = useState([])
  const [requests, setRequests] = useState([])
  const [reviewingId, setReviewingId] = useState(null)

  const [sendOpen, setSendOpen] = useState(false)
  const [sendId, setSendId] = useState(null)
  const [recipientType, setRecipientType] = useState('all')
  const [selectedUser, setSelectedUser] = useState('')
  const [selectedRoles, setSelectedRoles] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [users, setUsers] = useState([])
  const [sending, setSending] = useState(false)
  const [exemptUsers, setExemptUsers] = useState([])
  const [exemptQuery, setExemptQuery] = useState('')

  const templates = items.filter((it) => it.is_template !== false)
  const documents = items.filter((it) => it.is_template === false)

  async function loadList() {
    setLoading(true)
    setError('')
    try {
      const [templatesRes, requestsRes, assignmentsRes] = await Promise.all([
        fetch('/api/admin/document-templates'),
        fetch('/api/admin/document-requests'),
        fetch('/api/admin/document-templates?assignments=1'),
      ])
      const data = await templatesRes.json()
      if (!templatesRes.ok) throw new Error(data.message || data.error || 'Chargement impossible')
      setItems(data.items || [])
      if (requestsRes.ok) {
        const reqData = await requestsRes.json()
        setRequests(reqData.items || [])
      } else {
        setRequests([])
      }
      if (assignmentsRes.ok) {
        const asgData = await assignmentsRes.json()
        setSignatureRows(asgData.items || [])
      } else {
        setSignatureRows([])
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (ready) loadList()
  }, [ready])

  useEffect(() => {
    if (!ready) return
    fetch('/api/admin/users')
      .then((r) => r.json())
      .then((d) => setUsers(d.users || []))
      .catch(() => {})
  }, [ready])

  const eligibleUsers = users.filter((u) => {
    const email = String(u.email || '').trim()
    if (!email || !email.includes('@')) return false
    const status = String(u.onboarding_status || '')
    return status !== 'invited' && status !== 'deleted'
  })

  const roles = [...new Set(users.flatMap((u) => userRoles(u)))]

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    return eligibleUsers.filter((u) => {
      const hay = `${u.first_name || ''} ${u.last_name || ''} ${u.email || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [eligibleUsers, searchQuery])

  const sendingDoc = items.find((it) => String(it.id) === String(sendId))
  const sendingBlocks = sendingDoc?.signature_when === 'login'

  const filteredExemptUsers = useMemo(() => {
    const q = exemptQuery.trim().toLowerCase()
    if (!q) return []
    const selected = new Set(exemptUsers.map((u) => String(u.id)))
    return eligibleUsers.filter((u) => {
      if (selected.has(String(u.id))) return false
      const hay = `${u.first_name || ''} ${u.last_name || ''} ${u.email || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [eligibleUsers, exemptQuery, exemptUsers])

  const pendingSignatures = signatureRows.filter((a) => a.status !== 'signed').length
  const signedSignatures = signatureRows.length - pendingSignatures

  const signatureDocuments = useMemo(() => {
    const map = new Map()
    signatureRows.forEach((row) => {
      if (!map.has(row.template_id)) map.set(row.template_id, row.document_name)
    })
    return [...map.entries()].map(([id, name]) => ({ id, name }))
  }, [signatureRows])

  const filteredSignatures = useMemo(() => {
    const q = signatureQuery.trim().toLowerCase()
    return signatureRows.filter((row) => {
      if (signatureStatus === 'pending' && row.status === 'signed') return false
      if (signatureStatus === 'signed' && row.status !== 'signed') return false
      if (signatureDocId && String(row.template_id) !== String(signatureDocId)) return false
      if (!q) return true
      const hay = `${row.first_name || ''} ${row.last_name || ''} ${row.email || ''} ${row.document_name || ''}`.toLowerCase()
      return hay.includes(q)
    })
  }, [signatureRows, signatureQuery, signatureStatus, signatureDocId])

  async function openSignedPdf(assignmentId) {
    setOpeningPdfId(assignmentId)
    setError('')
    try {
      await openAuthenticatedUrl(`/api/user/assigned-documents/${assignmentId}/pdf`)
    } catch (err) {
      setError(err.message || 'Impossible d’ouvrir le PDF.')
    } finally {
      setOpeningPdfId(null)
    }
  }

  function backToList() {
    setView('list')
    setEditingId(null)
    setName('')
    setHtml(EMPTY)
    setSignatureMode('validate')
    setSignatureWhen('on_demand')
    setSignatureDisplay(DEFAULT_SIGNATURE_DISPLAY)
    setServiceSignature('')
    setServiceSignatureLabel('')
    setIsTemplate(true)
    setInShop(false)
    setSettingsPanel(null)
    setFromTemplateId('')
    setAssignments([])
    setError('')
    loadList()
  }

  function startCreateTemplate() {
    setEditingId(null)
    setName('')
    setHtml(EMPTY)
    setSignatureMode('validate')
    setSignatureWhen('on_demand')
    setSignatureDisplay(DEFAULT_SIGNATURE_DISPLAY)
    setServiceSignature('')
    setServiceSignatureLabel('')
    setIsTemplate(true)
    setInShop(false)
    setSettingsPanel('general')
    setFromTemplateId('')
    setAssignments([])
    setError('')
    setSuccess('')
    setView('edit')
  }

  function startCreateDocument() {
    setEditingId(null)
    setName('')
    setHtml(EMPTY)
    setSignatureMode('validate')
    setSignatureWhen('on_demand')
    setSignatureDisplay(DEFAULT_SIGNATURE_DISPLAY)
    setServiceSignature('')
    setServiceSignatureLabel('')
    setIsTemplate(false)
    setInShop(false)
    setSettingsPanel('general')
    setFromTemplateId('')
    setAssignments([])
    setError('')
    setSuccess('')
    setView('edit')
  }

  async function applyExistingTemplate(id) {
    if (!id) {
      setHtml(EMPTY)
      return
    }
    try {
      const r = await fetch(`/api/admin/document-templates/${id}`)
      const data = await r.json()
      if (!r.ok) throw new Error(data.message || 'Template introuvable')
      setHtml(data.item.html_content || EMPTY)
      setSignatureMode(data.item.signature_mode || 'validate')
      setSignatureWhen(data.item.signature_when || 'on_demand')
      setServiceSignature(data.item.service_signature_image || '')
      setServiceSignatureLabel(data.item.service_signature_label || '')
      if (!name.trim()) setName(data.item.name || '')
    } catch (err) {
      setError(err.message)
    }
  }

  async function startEdit(id) {
    setError('')
    setSuccess('')
    try {
      const r = await fetch(`/api/admin/document-templates/${id}`)
      const data = await r.json()
      if (!r.ok) throw new Error(data.message || 'Document introuvable')
      setEditingId(id)
      setName(data.item.name || '')
      setHtml(data.item.html_content || EMPTY)
      setSignatureMode(data.item.signature_mode || 'validate')
      setSignatureWhen(data.item.signature_when || 'on_demand')
      setSignatureDisplay(parseSignatureDisplay(data.item.signature_display))
      setServiceSignature(data.item.service_signature_image || '')
      setServiceSignatureLabel(data.item.service_signature_label || '')
      setIsTemplate(data.item.is_template !== false)
      setInShop(!!data.item.in_shop)
      setSettingsPanel(null)
      setFromTemplateId('')
      setAssignments(data.assignments || [])
      setView('edit')
    } catch (err) {
      setError(err.message)
    }
  }

  async function save() {
    if (!name.trim()) {
      setError(isTemplate ? 'Indiquez un nom de template.' : 'Indiquez un nom de document.')
      return
    }
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const payload = {
        name: name.trim(),
        html_content: html,
        signature_mode: signatureMode,
        signature_when: signatureWhen,
        signature_display: signatureDisplay,
        service_signature_image: serviceSignature || null,
        service_signature_label: serviceSignatureLabel,
        is_template: isTemplate,
        in_shop: inShop,
      }
      const r = await fetch(
        editingId ? `/api/admin/document-templates/${editingId}` : '/api/admin/document-templates',
        {
          method: editingId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      )
      const data = await r.json()
      if (!r.ok) throw new Error(data.message || data.error || 'Enregistrement impossible')
      setEditingId(data.item.id)
      setSuccess(isTemplate ? 'Template enregistrée.' : 'Document enregistré.')
      await loadList()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(id) {
    if (!confirm('Supprimer cet élément ? Les envois en attente seront aussi supprimés.')) return
    try {
      const r = await fetch(`/api/admin/document-templates/${id}`, { method: 'DELETE' })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(data.message || 'Suppression impossible')
      if (editingId === id) backToList()
      else await loadList()
    } catch (err) {
      setError(err.message)
    }
  }

  function openSend(id) {
    setSendId(id)
    setRecipientType('all')
    setSelectedUser('')
    setSelectedRoles([])
    setSearchQuery('')
    setExemptUsers([])
    setExemptQuery('')
    setSendOpen(true)
  }

  async function send() {
    if (recipientType === 'individual' && !selectedUser) {
      setError('Choisissez un utilisateur.')
      return
    }
    if (recipientType === 'role' && selectedRoles.length === 0) {
      setError('Choisissez au moins un rôle.')
      return
    }
    if (sendingBlocks && !confirm('Attention : les destinataires n’auront plus accès à la plateforme tant qu’ils n’auront pas signé. Envoyer quand même ?')) {
      return
    }
    setSending(true)
    setError('')
    try {
      const r = await fetch(`/api/admin/document-templates/${sendId}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientType,
          userId: selectedUser || undefined,
          roles: selectedRoles,
          exemptUserIds: exemptUsers.map((u) => u.id),
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.message || data.error || 'Envoi impossible')
      setSendOpen(false)
      setSuccess(
        data.sent > 0
          ? `Document envoyé à ${data.sent} utilisateur${data.sent > 1 ? 's' : ''}.`
          : (exemptUsers.length ? 'Exemptions de blocage enregistrées.' : 'Aucun nouvel envoi : ces utilisateurs ont déjà le document.')
      )
      setListTab('signatures')
      if (editingId === sendId) await startEdit(sendId)
      await loadList()
    } catch (err) {
      setError(err.message)
    } finally {
      setSending(false)
    }
  }

  async function toggleBlocking(row) {
    setError('')
    try {
      const r = await fetch(`/api/admin/document-assignments/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blocking: row.blocking === false }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(data.message || 'Mise à jour impossible')
      await loadList()
      if (editingId) {
        setAssignments((prev) => prev.map((a) => (
          a.id === row.id ? { ...a, blocking: data.item?.blocking } : a
        )))
      }
    } catch (err) {
      setError(err.message)
    }
  }

  async function reviewRequest(id, action) {
    setReviewingId(id)
    setError('')
    setSuccess('')
    try {
      const r = await fetch(`/api/admin/document-requests/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.message || data.error || 'Traitement impossible')
      setSuccess(action === 'approve'
        ? 'Demande validée. Le document a été généré pour l’utilisateur.'
        : 'Demande refusée.')
      await loadList()
      try { window.dispatchEvent(new Event('fenix-document-requests-changed')) } catch { /* ignore */ }
    } catch (err) {
      setError(err.message)
    } finally {
      setReviewingId(null)
    }
  }

  if (!ready) return <div style={{ padding: 20 }}>Vérification des droits…</div>

  return (
    <div className="admin-page-root">
      <AdminHeader />
      <AdminSidebar />
      <main className="admin-content">
        <div className="admin-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1>Créer document</h1>
            <div className="small-muted">Templates, documents, demandes et suivi des signatures</div>
          </div>
          {view === 'list' ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="secondary" onClick={startCreateTemplate}>Créer une template</button>
              <button type="button" className="primary" onClick={startCreateDocument}>Créer un document</button>
            </div>
          ) : (
            <button type="button" className="secondary" onClick={backToList}>← Retour à la liste</button>
          )}
        </div>

        {error && (
          <div style={{ padding: 12, background: '#fee2e2', color: '#991b1b', borderRadius: 8, marginBottom: 16 }}>{error}</div>
        )}
        {success && (
          <div style={{ padding: 12, background: '#d1fae5', color: '#065f46', borderRadius: 8, marginBottom: 16 }}>{success}</div>
        )}

        {view === 'list' && (
          <>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              <TabButton active={listTab === 'demandes'} onClick={() => setListTab('demandes')} count={requests.length} alert={requests.length > 0}>
                Demandes
              </TabButton>
              <TabButton active={listTab === 'documents'} onClick={() => setListTab('documents')} count={documents.length}>
                Documents
              </TabButton>
              <TabButton active={listTab === 'templates'} onClick={() => setListTab('templates')} count={templates.length}>
                Templates
              </TabButton>
              <TabButton active={listTab === 'signatures'} onClick={() => setListTab('signatures')} count={pendingSignatures} alert={pendingSignatures > 0}>
                Suivi des signatures
              </TabButton>
            </div>

            {listTab === 'demandes' && (
              <div className="admin-card card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', fontWeight: 700, borderBottom: '1px solid var(--border-strong, #e5e7eb)' }}>
                  Demandes utilisateurs {requests.length > 0 ? `(${requests.length})` : ''}
                </div>
                {loading ? (
                  <div style={{ padding: 24, color: '#6b7280' }}>Chargement…</div>
                ) : requests.length === 0 ? (
                  <div style={{ padding: 24, color: '#6b7280' }}>
                    Aucune demande en attente. Les documents demandés dans la boutique apparaissent ici avant génération.
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: 'var(--thead-bg, #f9fafb)', textAlign: 'left' }}>
                        <th style={{ padding: 12 }}>Utilisateur</th>
                        <th style={{ padding: 12 }}>Document</th>
                        <th style={{ padding: 12 }}>Demandé le</th>
                        <th style={{ padding: 12 }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {requests.map((item) => (
                        <tr key={item.id} style={{ borderTop: '1px solid var(--border-strong, #e5e7eb)' }}>
                          <td style={{ padding: 12 }}>
                            <div style={{ fontWeight: 600 }}>{[item.first_name, item.last_name].filter(Boolean).join(' ') || item.email}</div>
                            <div style={{ fontSize: 12, color: '#6b7280' }}>{item.email}</div>
                          </td>
                          <td style={{ padding: 12, fontWeight: 600 }}>{item.name}</td>
                          <td style={{ padding: 12 }}>{item.created_at ? new Date(item.created_at).toLocaleString('fr-BE') : '—'}</td>
                          <td style={{ padding: 12 }}>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="primary"
                                disabled={!!reviewingId}
                                onClick={() => reviewRequest(item.id, 'approve')}
                              >
                                {reviewingId === item.id ? 'Validation…' : 'Valider'}
                              </button>
                              <button
                                type="button"
                                className="secondary"
                                disabled={!!reviewingId}
                                onClick={() => reviewRequest(item.id, 'reject')}
                              >
                                Refuser
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {listTab === 'documents' && (
              <div className="admin-card card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', fontWeight: 700, borderBottom: '1px solid var(--border-strong, #e5e7eb)' }}>
                  Documents enregistrés
                </div>
                {loading ? (
                  <div style={{ padding: 32, color: '#6b7280' }}>Chargement…</div>
                ) : documents.length === 0 ? (
                  <div style={{ padding: 40, textAlign: 'center', color: '#6b7280' }}>
                    Aucun document. Cliquez sur « Créer un document » pour en rédiger un, avec ou sans template.
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: 'var(--thead-bg, #f9fafb)', textAlign: 'left' }}>
                        <th style={{ padding: 12 }}>Nom</th>
                        <th style={{ padding: 12 }}>Signature</th>
                        <th style={{ padding: 12 }}>Moment</th>
                        <th style={{ padding: 12 }}>Boutique</th>
                        <th style={{ padding: 12 }}>Envoyés</th>
                        <th style={{ padding: 12 }}>Signés</th>
                        <th style={{ padding: 12 }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {documents.map((item) => (
                        <tr key={item.id} style={{ borderTop: '1px solid var(--border-strong, #e5e7eb)' }}>
                          <td style={{ padding: 12, fontWeight: 600 }}>{item.name}</td>
                          <td style={{ padding: 12 }}>{modeLabel(item.signature_mode)}</td>
                          <td style={{ padding: 12 }}>{whenLabel(item.signature_when)}</td>
                          <td style={{ padding: 12 }}>{item.in_shop ? 'Oui' : 'Non'}</td>
                          <td style={{ padding: 12 }}>{item.sent_count || 0}</td>
                          <td style={{ padding: 12 }}>{item.signed_count || 0}</td>
                          <td style={{ padding: 12 }}>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button type="button" className="secondary" onClick={() => startEdit(item.id)}>Modifier</button>
                              <button type="button" className="primary" onClick={() => openSend(item.id)}>Envoyer</button>
                              <button type="button" className="secondary" onClick={() => remove(item.id)}>Supprimer</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {listTab === 'templates' && (
              <div className="admin-card card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', fontWeight: 700, borderBottom: '1px solid var(--border-strong, #e5e7eb)' }}>
                  Templates
                </div>
                {loading ? (
                  <div style={{ padding: 24, color: '#6b7280' }}>Chargement…</div>
                ) : templates.length === 0 ? (
                  <div style={{ padding: 24, color: '#6b7280' }}>
                    Aucune template. Cliquez sur « Créer une template » pour en enregistrer une.
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: 'var(--thead-bg, #f9fafb)', textAlign: 'left' }}>
                        <th style={{ padding: 12 }}>Nom</th>
                        <th style={{ padding: 12 }}>Signature</th>
                        <th style={{ padding: 12 }}>Moment</th>
                        <th style={{ padding: 12 }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {templates.map((item) => (
                        <tr key={item.id} style={{ borderTop: '1px solid var(--border-strong, #e5e7eb)' }}>
                          <td style={{ padding: 12, fontWeight: 600 }}>{item.name}</td>
                          <td style={{ padding: 12 }}>{modeLabel(item.signature_mode)}</td>
                          <td style={{ padding: 12 }}>{whenLabel(item.signature_when)}</td>
                          <td style={{ padding: 12 }}>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button type="button" className="secondary" onClick={() => startEdit(item.id)}>Modifier</button>
                              <button type="button" className="secondary" onClick={() => remove(item.id)}>Supprimer</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {listTab === 'signatures' && (
              <div className="admin-card card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-strong, #e5e7eb)', display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                  <div style={{ fontWeight: 700 }}>Suivi des signatures</div>
                  <div style={{ fontSize: 13, color: '#6b7280' }}>
                    {pendingSignatures} en attente · {signedSignatures} signé{signedSignatures > 1 ? 's' : ''} · {signatureRows.length} envoi{signatureRows.length > 1 ? 's' : ''}
                  </div>
                </div>
                <div style={{ padding: 12, display: 'flex', gap: 8, flexWrap: 'wrap', borderBottom: '1px solid var(--border-strong, #e5e7eb)' }}>
                  <input
                    value={signatureQuery}
                    onChange={(e) => setSignatureQuery(e.target.value)}
                    placeholder="Rechercher un nom, un email, un document…"
                    style={{ ...inputStyle(), maxWidth: 320, margin: 0 }}
                  />
                  <select
                    value={signatureStatus}
                    onChange={(e) => setSignatureStatus(e.target.value)}
                    style={{ ...inputStyle(), maxWidth: 180, margin: 0 }}
                  >
                    <option value="all">Tous les statuts</option>
                    <option value="pending">En attente</option>
                    <option value="signed">Signés</option>
                  </select>
                  <select
                    value={signatureDocId}
                    onChange={(e) => setSignatureDocId(e.target.value)}
                    style={{ ...inputStyle(), maxWidth: 260, margin: 0 }}
                  >
                    <option value="">Tous les documents</option>
                    {signatureDocuments.map((doc) => (
                      <option key={doc.id} value={doc.id}>{doc.name}</option>
                    ))}
                  </select>
                </div>
                {loading ? (
                  <div style={{ padding: 24, color: '#6b7280' }}>Chargement…</div>
                ) : filteredSignatures.length === 0 ? (
                  <div style={{ padding: 24, color: '#6b7280' }}>
                    {signatureRows.length === 0
                      ? 'Aucun envoi pour le moment. Envoyez un document pour suivre les signatures ici.'
                      : 'Aucun résultat pour ces filtres.'}
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
                      <thead>
                        <tr style={{ background: 'var(--thead-bg, #f9fafb)', textAlign: 'left' }}>
                          <th style={{ padding: 12 }}>Document</th>
                          <th style={{ padding: 12 }}>Utilisateur</th>
                          <th style={{ padding: 12 }}>Envoyé le</th>
                          <th style={{ padding: 12 }}>Statut</th>
                          <th style={{ padding: 12 }}>Signé le</th>
                          <th style={{ padding: 12 }}>IP</th>
                          <th style={{ padding: 12 }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredSignatures.map((row) => {
                          const badge = statusBadge(row.status, row)
                          return (
                            <tr key={row.id} style={{ borderTop: '1px solid var(--border-strong, #e5e7eb)' }}>
                              <td style={{ padding: 12, fontWeight: 600 }}>{row.document_name}</td>
                              <td style={{ padding: 12 }}>
                                <div style={{ fontWeight: 600 }}>{[row.first_name, row.last_name].filter(Boolean).join(' ') || row.email}</div>
                                <div style={{ fontSize: 12, color: '#6b7280' }}>{row.email}</div>
                              </td>
                              <td style={{ padding: 12, whiteSpace: 'nowrap' }}>{row.created_at ? new Date(row.created_at).toLocaleString('fr-BE') : '—'}</td>
                              <td style={{ padding: 12 }}>
                                <span style={{
                                  display: 'inline-block',
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                  fontSize: 12,
                                  fontWeight: 700,
                                  background: badge.bg,
                                  color: badge.color,
                                }}
                                >
                                  {badge.label}
                                </span>
                              </td>
                              <td style={{ padding: 12, whiteSpace: 'nowrap' }}>{row.signed_at ? new Date(row.signed_at).toLocaleString('fr-BE') : '—'}</td>
                              <td style={{ padding: 12, fontFamily: 'monospace', fontSize: 12 }}>{row.signer_ip || '—'}</td>
                              <td style={{ padding: 12 }}>
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                  {row.status === 'signed' && row.has_pdf ? (
                                    <button
                                      type="button"
                                      className="primary"
                                      disabled={openingPdfId === row.id}
                                      onClick={() => openSignedPdf(row.id)}
                                    >
                                      {openingPdfId === row.id ? 'Ouverture…' : 'PDF'}
                                    </button>
                                  ) : null}
                                  {row.status !== 'signed' && row.signature_when === 'login' ? (
                                    <button type="button" className="secondary" onClick={() => toggleBlocking(row)}>
                                      {row.blocking === false ? 'Rendre bloquant' : 'Ne pas bloquer'}
                                    </button>
                                  ) : null}
                                  <button type="button" className="secondary" onClick={() => startEdit(row.template_id)}>Document</button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {view === 'edit' && (
          <>
            <div className="admin-card card" style={{ padding: 16, marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ fontSize: 16, fontWeight: 800 }}>
                  {editingId
                    ? (isTemplate ? 'Modifier la template' : 'Modifier le document')
                    : (isTemplate ? 'Créer une template' : 'Créer un document')}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <SettingsBtn active={settingsPanel === 'general'} onClick={() => setSettingsPanel((p) => p === 'general' ? null : 'general')}>
                    Général
                  </SettingsBtn>
                  <SettingsBtn active={settingsPanel === 'service'} mark={!!serviceSignature} onClick={() => setSettingsPanel((p) => p === 'service' ? null : 'service')}>
                    Signature service
                  </SettingsBtn>
                  {!isTemplate && (
                    <>
                      <SettingsBtn active={settingsPanel === 'signature'} onClick={() => setSettingsPanel((p) => p === 'signature' ? null : 'signature')}>
                        Signature
                      </SettingsBtn>
                      <SettingsBtn active={settingsPanel === 'shop'} mark={inShop} onClick={() => setSettingsPanel((p) => p === 'shop' ? null : 'shop')}>
                        Boutique
                      </SettingsBtn>
                      <SettingsBtn active={settingsPanel === 'pdf'} onClick={() => setSettingsPanel((p) => p === 'pdf' ? null : 'pdf')}>
                        PDF
                      </SettingsBtn>
                    </>
                  )}
                </div>
              </div>

              <label style={{ display: 'block', marginBottom: settingsPanel ? 12 : 16 }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{isTemplate ? 'Nom de la template' : 'Nom du document'}</div>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isTemplate ? 'Ex. Mentions légales, Convention de prestation' : 'Ex. Avenant août 2026'}
                  style={inputStyle()}
                />
              </label>

              {(!isTemplate && !editingId) && (
                <label style={{ display: 'block', marginBottom: 12 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Template (facultatif)</div>
                  <select
                    value={fromTemplateId}
                    onChange={(e) => {
                      const id = e.target.value
                      setFromTemplateId(id)
                      applyExistingTemplate(id)
                    }}
                    style={inputStyle()}
                  >
                    <option value="">Aucune — document vierge</option>
                    {templates.map((it) => (
                      <option key={it.id} value={it.id}>{it.name}</option>
                    ))}
                  </select>
                  <div style={{ fontSize: 12, color: '#6b7280', marginTop: 6 }}>
                    Vous pouvez rédiger le document directement, sans partir d’une template.
                  </div>
                </label>
              )}

              {settingsPanel === 'general' && !(!isTemplate && !editingId) && (
                <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 14 }}>
                  {isTemplate
                    ? 'Une template sert de modèle. Les documents créés à partir de celle-ci héritent de la mise en page.'
                    : 'Modifiez le nom ci-dessus, puis ouvrez les autres menus pour la signature, la boutique et le PDF.'}
                </div>
              )}

              {settingsPanel === 'service' && (
                <div style={{ marginBottom: 16, padding: 12, border: '1px solid var(--border-strong, #e5e7eb)', borderRadius: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Signature du service</div>
                  <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 10 }}>
                    Image (PNG/JPG, 1,5 Mo max) placée via le bouton « Signature service » dans l’éditeur.
                  </div>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 10 }}>
                    {serviceSignature ? (
                      <img
                        src={serviceSignature}
                        alt="Signature du service"
                        style={{ maxWidth: 180, maxHeight: 80, objectFit: 'contain', background: '#fff', border: '1px solid var(--border-strong, #e5e7eb)', borderRadius: 8, padding: 6 }}
                      />
                    ) : (
                      <div style={{ width: 180, height: 64, border: '1px dashed #d1d5db', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#9ca3af' }}>
                        Aucune image
                      </div>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <label className="secondary" style={{ display: 'inline-block', cursor: 'pointer', padding: '8px 12px' }}>
                        {serviceSignature ? 'Remplacer l’image' : 'Charger une image'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          hidden
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            e.target.value = ''
                            if (!file) return
                            if (!file.type.startsWith('image/')) {
                              setError('Choisissez une image PNG ou JPG.')
                              return
                            }
                            if (file.size > 1.5 * 1024 * 1024) {
                              setError('L’image ne doit pas dépasser 1,5 Mo.')
                              return
                            }
                            const reader = new FileReader()
                            reader.onload = () => {
                              setServiceSignature(String(reader.result || ''))
                              setError('')
                            }
                            reader.readAsDataURL(file)
                          }}
                        />
                      </label>
                      {serviceSignature ? (
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => setServiceSignature('')}
                        >
                          Retirer
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <label style={{ display: 'block', maxWidth: 480 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Légende sous l’image (optionnel)</div>
                    <input
                      value={serviceSignatureLabel}
                      onChange={(e) => setServiceSignatureLabel(e.target.value)}
                      placeholder="Ex. Le coordinateur, Pour Medical Team…"
                      style={inputStyle()}
                    />
                  </label>
                </div>
              )}

              {settingsPanel === 'signature' && !isTemplate && (
                <div style={{ marginBottom: 16, padding: 12, border: '1px solid var(--border-strong, #e5e7eb)', borderRadius: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Exiger une signature</div>
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer', maxWidth: 420 }}>
                      <input type="radio" name="sig" checked={signatureMode === 'validate'} onChange={() => setSignatureMode('validate')} />
                      <span>
                        <strong>Bouton Valider</strong>
                        <div style={{ fontSize: 12, color: '#6b7280' }}>L’utilisateur confirme le document. On enregistre l’IP, la date et l’heure.</div>
                      </span>
                    </label>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer', maxWidth: 420 }}>
                      <input type="radio" name="sig" checked={signatureMode === 'drawn'} onChange={() => setSignatureMode('drawn')} />
                      <span>
                        <strong>Signature manuscrite</strong>
                        <div style={{ fontSize: 12, color: '#6b7280' }}>Dessin à la souris / au doigt, avec la mention « Lu et approuvé ».</div>
                      </span>
                    </label>
                  </div>

                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Quand signer</div>
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer', maxWidth: 420 }}>
                      <input
                        type="radio"
                        name="when"
                        checked={signatureWhen === 'login'}
                        onChange={() => {
                          setSignatureWhen('login')
                          setInShop(false)
                        }}
                      />
                      <span>
                        <strong>À la connexion (bloquant)</strong>
                        <div style={{ fontSize: 12, color: '#9a3412', fontWeight: 600 }}>
                          L’utilisateur ne peut plus rien faire sur la plateforme tant qu’il n’a pas signé. Vous pourrez exempter certaines personnes à l’envoi.
                        </div>
                      </span>
                    </label>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer', maxWidth: 420 }}>
                      <input type="radio" name="when" checked={signatureWhen === 'on_demand'} onChange={() => setSignatureWhen('on_demand')} />
                      <span>
                        <strong>À la demande</strong>
                        <div style={{ fontSize: 12, color: '#6b7280' }}>Le document peut être envoyé par un admin, et mis en boutique si vous l’activez.</div>
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {settingsPanel === 'shop' && !isTemplate && (
                <div style={{ marginBottom: 16, padding: 12, border: '1px solid var(--border-strong, #e5e7eb)', borderRadius: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Boutique de documents</div>
                  {signatureWhen === 'login' ? (
                    <div style={{ fontSize: 13, color: '#6b7280' }}>
                      Un document bloquant à la connexion n’apparaît pas dans la boutique. Les utilisateurs le voient à la prochaine connexion.
                    </div>
                  ) : (
                    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer', maxWidth: 560 }}>
                      <input
                        type="checkbox"
                        checked={inShop}
                        onChange={(e) => setInShop(e.target.checked)}
                        style={{ marginTop: 3 }}
                      />
                      <span>
                        <strong>Disponible dans la boutique</strong>
                        <div style={{ fontSize: 12, color: '#6b7280' }}>
                          Les utilisateurs peuvent le demander dans Mes documents. Un admin doit ensuite valider la demande.
                        </div>
                      </span>
                    </label>
                  )}
                </div>
              )}

              {settingsPanel === 'pdf' && !isTemplate && (
                <div style={{ marginBottom: 16, padding: 12, border: '1px solid var(--border-strong, #e5e7eb)', borderRadius: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Afficher sur le PDF signé</div>
                  <div style={{ display: 'grid', gap: 8, marginBottom: 8 }}>
                    {[
                      ['title', 'Mention « Lu et approuvé »'],
                      ['drawing', 'Signature dessinée'],
                      ['name', 'Nom du signataire'],
                      ['datetime', 'Date et heure'],
                      ['ip', 'Adresse IP'],
                    ].map(([key, label]) => (
                      <label key={key} style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={signatureDisplay[key] !== false}
                          onChange={(e) => setSignatureDisplay((prev) => ({ ...prev, [key]: e.target.checked }))}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                  <div style={{ fontSize: 12, color: '#6b7280' }}>
                    Dans l’éditeur, cliquez sur « Signature » pour placer le bloc. Sinon il est ajouté à la fin.
                  </div>
                </div>
              )}

              <DocumentPageEditor
                value={html}
                onChange={setHtml}
                serviceSignature={serviceSignature}
                serviceSignatureLabel={serviceSignatureLabel}
                onServiceSignatureChange={setServiceSignature}
              />

              <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
                <button type="button" className="primary" onClick={save} disabled={saving}>
                  {saving ? 'Enregistrement…' : (isTemplate ? 'Enregistrer la template' : 'Enregistrer le document')}
                </button>
                {editingId && !isTemplate && (
                  <button type="button" className="secondary" onClick={() => openSend(editingId)}>Envoyer aux utilisateurs</button>
                )}
              </div>
            </div>

            {editingId && assignments.length > 0 && (
              <div className="admin-card card" style={{ marginTop: 8, padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '12px 16px', fontWeight: 700, borderBottom: '1px solid var(--border-strong, #e5e7eb)' }}>
                  Signatures ({assignments.filter((a) => a.status === 'signed').length}/{assignments.length})
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', background: 'var(--thead-bg, #f9fafb)' }}>
                      <th style={{ padding: 10 }}>Utilisateur</th>
                      <th style={{ padding: 10 }}>Statut</th>
                      <th style={{ padding: 10 }}>Date</th>
                      <th style={{ padding: 10 }}>IP</th>
                      <th style={{ padding: 10 }}>PDF</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignments.map((a) => (
                      <tr key={a.id} style={{ borderTop: '1px solid var(--border-strong, #e5e7eb)' }}>
                        <td style={{ padding: 10 }}>{[a.first_name, a.last_name].filter(Boolean).join(' ') || a.email}</td>
                        <td style={{ padding: 10 }}>
                          {a.status === 'signed' ? 'Signé' : (a.blocking === false ? 'En attente (non bloquant)' : 'En attente')}
                          {a.status !== 'signed' && signatureWhen === 'login' ? (
                            <button
                              type="button"
                              className="secondary"
                              style={{ marginLeft: 8 }}
                              onClick={() => toggleBlocking({ ...a, signature_when: 'login' })}
                            >
                              {a.blocking === false ? 'Bloquer' : 'Ne pas bloquer'}
                            </button>
                          ) : null}
                        </td>
                        <td style={{ padding: 10 }}>{a.signed_at ? new Date(a.signed_at).toLocaleString('fr-BE') : '—'}</td>
                        <td style={{ padding: 10 }}>{a.signer_ip || '—'}</td>
                        <td style={{ padding: 10 }}>
                          {a.status === 'signed' && a.has_pdf ? (
                            <button
                              type="button"
                              className="secondary"
                              disabled={openingPdfId === a.id}
                              onClick={() => openSignedPdf(a.id)}
                            >
                              {openingPdfId === a.id ? 'Ouverture…' : 'Ouvrir'}
                            </button>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </main>

      {sendOpen && (
        <div className="modal-overlay" onClick={() => setSendOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <div className="modal-header"><strong>Envoyer le document</strong></div>
            <div className="modal-body">
              {sendingBlocks && (
                <div style={{ padding: '12px 14px', background: '#fef2f2', border: '1px solid #f87171', borderRadius: 8, marginBottom: 14, color: '#991b1b' }}>
                  <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>Les utilisateurs seront bloqués</div>
                  <div style={{ fontSize: 13, lineHeight: 1.45 }}>
                    À la prochaine connexion, ils n’auront plus accès à la plateforme tant qu’ils n’auront pas signé ce document.
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                {[
                  ['all', `Tous les comptes (${eligibleUsers.length})`],
                  ['role', 'Par rôles'],
                  ['individual', 'Un utilisateur'],
                ].map(([value, label]) => (
                  <label key={value} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input type="radio" name="to" checked={recipientType === value} onChange={() => setRecipientType(value)} />
                    {label}
                  </label>
                ))}
              </div>

              {recipientType === 'role' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                  {roles.map((role) => {
                    const checked = selectedRoles.includes(role)
                    return (
                      <label key={role} style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setSelectedRoles((prev) => (
                              checked ? prev.filter((r) => r !== role) : [...prev, role]
                            ))
                          }}
                        />
                        <span>{role}</span>
                      </label>
                    )
                  })}
                  {selectedRoles.length > 0 && (
                    <div style={{ fontSize: 12, color: '#6b7280' }}>
                      {selectedRoles.length} rôle{selectedRoles.length > 1 ? 's' : ''} sélectionné{selectedRoles.length > 1 ? 's' : ''}
                    </div>
                  )}
                </div>
              )}

              {recipientType === 'individual' && (
                <div>
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Nom ou email…"
                    style={{ width: '100%', padding: 10, borderRadius: 8, boxSizing: 'border-box' }}
                  />
                  {filteredUsers.slice(0, 8).map((u) => (
                    <button
                      type="button"
                      key={u.id}
                      onClick={() => { setSelectedUser(String(u.id)); setSearchQuery(`${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email) }}
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        padding: 8,
                        marginTop: 4,
                        border: '1px solid #e5e7eb',
                        borderRadius: 6,
                        background: String(u.id) === String(selectedUser) ? '#eff6ff' : '#fff',
                        cursor: 'pointer',
                      }}
                    >
                      {(u.first_name || '') + ' ' + (u.last_name || '')} — {u.email}
                    </button>
                  ))}
                </div>
              )}

              {sendingBlocks && (
                <div style={{ marginTop: 8, marginBottom: 8, padding: 12, border: '1px solid var(--border-strong, #e5e7eb)', borderRadius: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Ne pas bloquer à la connexion</div>
                  <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 8 }}>
                    Ces personnes reçoivent le document, mais peuvent continuer à utiliser la plateforme sans le signer tout de suite.
                  </div>
                  <button
                    type="button"
                    className="secondary"
                    style={{ marginBottom: 8 }}
                    onClick={() => {
                      const admins = eligibleUsers.filter((u) => userRoles(u).includes('admin'))
                      setExemptUsers((prev) => {
                        const seen = new Set(prev.map((u) => String(u.id)))
                        return [...prev, ...admins.filter((u) => !seen.has(String(u.id)))]
                      })
                    }}
                  >
                    Exempter les administrateurs
                  </button>
                  {exemptUsers.length > 0 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                      {exemptUsers.map((u) => (
                        <button
                          type="button"
                          key={u.id}
                          onClick={() => setExemptUsers((prev) => prev.filter((x) => String(x.id) !== String(u.id)))}
                          style={{
                            border: '1px solid #c7d2fe',
                            background: '#eef2ff',
                            color: '#3730a3',
                            borderRadius: 999,
                            padding: '4px 10px',
                            fontSize: 12,
                            cursor: 'pointer',
                          }}
                        >
                          {userLabel(u)} ×
                        </button>
                      ))}
                    </div>
                  )}
                  <input
                    value={exemptQuery}
                    onChange={(e) => setExemptQuery(e.target.value)}
                    placeholder="Ajouter une personne (nom ou email)…"
                    style={{ width: '100%', padding: 10, borderRadius: 8, boxSizing: 'border-box' }}
                  />
                  {filteredExemptUsers.slice(0, 6).map((u) => (
                    <button
                      type="button"
                      key={u.id}
                      onClick={() => {
                        setExemptUsers((prev) => [...prev, u])
                        setExemptQuery('')
                      }}
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        padding: 8,
                        marginTop: 4,
                        border: '1px solid #e5e7eb',
                        borderRadius: 6,
                        background: '#fff',
                        cursor: 'pointer',
                      }}
                    >
                      {userLabel(u)} — {u.email}
                    </button>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                <button type="button" className="secondary" onClick={() => setSendOpen(false)}>Annuler</button>
                <button type="button" className="primary" onClick={send} disabled={sending}>
                  {sending ? 'Envoi…' : 'Envoyer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
