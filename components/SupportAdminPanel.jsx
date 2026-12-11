import React, { useCallback, useEffect, useRef, useState } from 'react'
import { SUPPORT_CATEGORIES } from '../constants/supportCategories'
import SupportAttachmentPicker, { SupportMessageAttachments } from './SupportAttachmentPicker'

function formatDate(d) {
  if (!d) return ''
  return new Date(d).toLocaleString('fr-BE', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

function statusBadge(status) {
  const map = {
    open: { label: 'Ouvert', color: '#2563eb', bg: '#eff6ff' },
    awaiting_admin: { label: 'En attente admin', color: '#dc2626', bg: '#fef2f2' },
    awaiting_user: { label: 'En attente user', color: '#d97706', bg: '#fffbeb' },
    closed: { label: 'Fermé', color: '#6b7280', bg: '#f3f4f6' },
  }
  const s = map[status] || map.open
  return (
    <span style={{
      fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999,
      color: s.color, background: s.bg,
    }}>
      {s.label}
    </span>
  )
}

function truncate(str, len = 60) {
  if (!str) return ''
  return str.length > len ? str.slice(0, len) + '…' : str
}

export default function SupportAdminPanel({ adminEmail }) {
  const [threads, setThreads] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [messages, setMessages] = useState([])
  const [thread, setThread] = useState(null)
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [reply, setReply] = useState('')
  const [replyAttachments, setReplyAttachments] = useState([])
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterCategory, setFilterCategory] = useState('all')
  const [error, setError] = useState(null)
  const messagesEndRef = useRef(null)

  const loadThreads = useCallback(() => {
    setLoading(true)
    const params = new URLSearchParams()
    if (filterStatus !== 'all') params.set('status', filterStatus)
    if (filterCategory !== 'all') params.set('category', filterCategory)
    fetch(`/api/admin/support?${params}`)
      .then(r => r.ok ? r.json() : { items: [] })
      .then(d => setThreads(d.items || []))
      .catch(() => setThreads([]))
      .finally(() => setLoading(false))
  }, [filterStatus, filterCategory])

  useEffect(() => { loadThreads() }, [loadThreads])

  useEffect(() => {
    if (!selectedId || !adminEmail) return
    fetch(`/api/admin/support/${selectedId}?email=${encodeURIComponent(adminEmail)}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (d) {
          setThread(d.thread)
          setMessages(d.messages || [])
        }
      })
      .catch(() => {})
  }, [selectedId, adminEmail])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function handleReply(e) {
    e.preventDefault()
    if ((!reply.trim() && !replyAttachments.length) || !selectedId) return
    setSending(true)
    setError(null)
    try {
      const r = await fetch(`/api/admin/support/${selectedId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: adminEmail,
          body: reply,
          attachment_ids: replyAttachments.map(a => a.id),
        }),
      })
      if (!r.ok) {
        const d = await r.json()
        setError(d.error || 'Erreur')
        return
      }
      setReply('')
      setReplyAttachments([])
      const d = await fetch(`/api/admin/support/${selectedId}?email=${encodeURIComponent(adminEmail)}`).then(r => r.json())
      setThread(d.thread)
      setMessages(d.messages || [])
      loadThreads()
    } catch {
      setError('Erreur réseau')
    } finally {
      setSending(false)
    }
  }

  async function handleStatusChange(status) {
    if (!selectedId) return
    if (status === 'closed') {
      const ok = window.confirm('Clôturer cette demande ? L\'utilisateur ne pourra plus y répondre.')
      if (!ok) return
    }
    setSending(true)
    try {
      const r = await fetch(`/api/admin/support/${selectedId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail, status }),
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        setError(d.error || 'Erreur lors de la clôture')
        return
      }
      const d = await fetch(`/api/admin/support/${selectedId}?email=${encodeURIComponent(adminEmail)}`).then(r => r.json())
      setThread(d.thread)
      setMessages(d.messages || [])
      loadThreads()
    } catch {
      setError('Erreur réseau')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className={`support-layout${selectedId ? ' is-thread-open' : ''}`}>
      <div className="support-sidebar">
        <div className="support-sidebar-header">
          <h3>Demandes support</h3>
        </div>

        <div className="support-filters">
          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="all">Tous les statuts</option>
            <option value="awaiting_admin">En attente admin</option>
            <option value="awaiting_user">En attente utilisateur</option>
            <option value="open">Ouvert</option>
            <option value="closed">Fermé</option>
          </select>
          <select value={filterCategory} onChange={e => setFilterCategory(e.target.value)}>
            <option value="all">Toutes catégories</option>
            {SUPPORT_CATEGORIES.map(c => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </div>

        {loading && <div className="small-muted" style={{ padding: 12 }}>Chargement…</div>}

        {!loading && threads.length === 0 && (
          <div className="support-empty"><p>Aucune demande.</p></div>
        )}

        <ul className="support-thread-list">
          {threads.map(t => (
            <li key={t.id}>
              <button
                type="button"
                className={`support-thread-item${selectedId === t.id ? ' active' : ''}`}
                onClick={() => setSelectedId(t.id)}
              >
                <div className="support-thread-item-top">
                  <strong>{t.subject}</strong>
                  {t.unread_count > 0 && (
                    <span className="support-unread-badge">{t.unread_count}</span>
                  )}
                </div>
                <div className="support-thread-item-meta">
                  {statusBadge(t.status)}
                  <span className="small-muted">{formatDate(t.last_message_at)}</span>
                </div>
                <div className="support-thread-user">
                  {t.user_name} · {t.user_email}
                </div>
                <div className="support-thread-preview">{truncate(t.last_message_preview)}</div>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="support-main">
        {selectedId && thread ? (
          <>
            <button
              type="button"
              className="support-back-btn"
              onClick={() => { setSelectedId(null); setThread(null); setMessages([]) }}
            >
              ← Retour
            </button>
            <div className="support-thread-header">
              <div>
                <h3>{thread.subject}</h3>
                <div className="support-thread-header-meta">
                  {statusBadge(thread.status)}
                  <span className="small-muted">
                    {thread.category_label} · {thread.user_name} ({thread.user_email}) · {formatDate(thread.created_at)}
                  </span>
                </div>
              </div>
              <div className="support-thread-actions">
                {thread.status !== 'closed' ? (
                  <button
                    type="button"
                    className="support-close-btn"
                    onClick={() => handleStatusChange('closed')}
                    disabled={sending}
                  >
                    Clôturer la demande
                  </button>
                ) : (
                  <button
                    type="button"
                    className="secondary btn-sm"
                    onClick={() => handleStatusChange('awaiting_admin')}
                    disabled={sending}
                  >
                    Rouvrir
                  </button>
                )}
              </div>
            </div>

            <div className="support-messages">
              {messages.map(m => (
                <div
                  key={m.id}
                  className={`support-message${m.sender_role === 'admin' ? ' from-admin' : ' from-user'}`}
                >
                  <div className="support-message-header">
                    <strong>{m.sender_name}</strong>
                    <span className="small-muted">{formatDate(m.created_at)}</span>
                  </div>
                  {m.body ? <div className="support-message-body">{m.body}</div> : null}
                  <SupportMessageAttachments attachments={m.attachments} />
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>

            {thread.status !== 'closed' ? (
              <form className="support-reply-form" onSubmit={handleReply}>
                <textarea
                  value={reply}
                  onChange={e => setReply(e.target.value)}
                  placeholder="Votre réponse au support…"
                  rows={3}
                />
                <SupportAttachmentPicker
                  email={adminEmail}
                  attachments={replyAttachments}
                  onChange={setReplyAttachments}
                  disabled={sending}
                />
                {error && <div className="support-error">{error}</div>}
                <button
                  type="submit"
                  className="primary"
                  disabled={sending || (!reply.trim() && !replyAttachments.length)}
                >
                  {sending ? 'Envoi…' : 'Répondre'}
                </button>
              </form>
            ) : (
              <div className="support-closed-notice">Demande fermée.</div>
            )}
          </>
        ) : (
          <div className="support-empty-main">
            <p>Sélectionnez une demande dans la liste.</p>
          </div>
        )}
      </div>
    </div>
  )
}
