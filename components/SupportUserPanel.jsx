import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/router'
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
    awaiting_admin: { label: 'En attente', color: '#d97706', bg: '#fffbeb' },
    awaiting_user: { label: 'Répondu', color: '#059669', bg: '#ecfdf5' },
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

function truncate(str, len = 80) {
  if (!str) return ''
  return str.length > len ? str.slice(0, len) + '…' : str
}

function parseHourInput(v) {
  const s = String(v ?? '').trim().replace(',', '.')
  if (!s) return null
  const n = Number(s)
  if (!Number.isFinite(n) || n < 0) return null
  return n
}

function formatHoursLabel(n) {
  if (n == null) return '—'
  const s = Number.isInteger(n) ? String(n) : String(n).replace('.', ',')
  return `${s} h`
}

function hasRequiredManualHours(prestationHours, sortieHours) {
  const p = parseHourInput(prestationHours)
  const s = parseHourInput(sortieHours)
  return (p != null && p > 0) || (s != null && s > 0)
}

function buildDebloageBody({ date, activity, prestationHours, sortieHours, comment }) {
  const lines = [
    'Bonjour,',
    '',
    'Le délai de saisie en ligne est dépassé pour la prestation suivante. Merci de procéder à un encodage manuel.',
    '',
    `- Date : ${date || '—'}`,
    `- Activité : ${activity || '—'}`,
    '',
    'Heures réellement prestées :',
    `- Heures de prestation : ${formatHoursLabel(prestationHours)}`,
    `- Heures de sortie : ${formatHoursLabel(sortieHours)}`,
  ]
  const note = String(comment || '').trim()
  if (note) {
    lines.push('', 'Commentaire :', note)
  }
  lines.push('', 'Merci.')
  return lines.join('\n')
}

export default function SupportUserPanel({ email }) {
  const router = useRouter()
  const [threads, setThreads] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [messages, setMessages] = useState([])
  const [thread, setThread] = useState(null)
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [reply, setReply] = useState('')
  const [replyAttachments, setReplyAttachments] = useState([])
  const [showNew, setShowNew] = useState(false)
  const [newSubject, setNewSubject] = useState('')
  const [newCategory, setNewCategory] = useState('general')
  const [newBody, setNewBody] = useState('')
  const [newAttachments, setNewAttachments] = useState([])
  const [error, setError] = useState(null)
  const [prefillApplied, setPrefillApplied] = useState(false)
  const [manualHoursMeta, setManualHoursMeta] = useState({ date: '', activity: '' })
  const [prestationHours, setPrestationHours] = useState('')
  const [sortieHours, setSortieHours] = useState('')
  const [hoursTouched, setHoursTouched] = useState(false)
  const messagesEndRef = useRef(null)
  const needsManualHours = newCategory === 'saisie_heures'
  const hoursOk = hasRequiredManualHours(prestationHours, sortieHours)

  const loadThreads = useCallback(() => {
    if (!email) return
    setLoading(true)
    fetch(`/api/user/support?email=${encodeURIComponent(email)}`)
      .then(r => r.ok ? r.json() : { items: [] })
      .then(d => setThreads(d.items || []))
      .catch(() => setThreads([]))
      .finally(() => setLoading(false))
  }, [email])

  useEffect(() => { loadThreads() }, [loadThreads])

  useEffect(() => {
    if (!router.isReady || !email) return
    const threadParam = router.query.thread
    if (!threadParam) return
    const id = Number(threadParam)
    if (Number.isFinite(id) && id > 0) {
      setSelectedId(id)
      setShowNew(false)
    }
  }, [router.isReady, router.query.thread, email])

  useEffect(() => {
    if (!router.isReady || prefillApplied) return
    const { type } = router.query || {}
    if (type === 'debloage') {
      let stored = {}
      try {
        const raw = sessionStorage.getItem('support_debloage_prefill')
        if (raw) {
          stored = JSON.parse(raw)
          sessionStorage.removeItem('support_debloage_prefill')
        }
      } catch { /* ignore */ }
      const date = stored.date || router.query.date || ''
      const activity = stored.activity || router.query.activity || ''
      setShowNew(true)
      setNewCategory('saisie_heures')
      setNewSubject(`Encodage manuel des heures${date ? ` — ${date}` : ''}`)
      setNewBody('')
      setManualHoursMeta({ date, activity })
      setPrestationHours('')
      setSortieHours('')
      setHoursTouched(false)
      setPrefillApplied(true)
    }
  }, [router.isReady, router.query, prefillApplied])

  useEffect(() => {
    if (!selectedId || !email) return
    fetch(`/api/user/support/${selectedId}?email=${encodeURIComponent(email)}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (d) {
          setThread(d.thread)
          setMessages(d.messages || [])
          loadThreads()
        }
      })
      .catch(() => {})
  }, [selectedId, email])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  function resetCompose() {
    setShowNew(false)
    setNewSubject('')
    setNewBody('')
    setNewCategory('general')
    setNewAttachments([])
    setManualHoursMeta({ date: '', activity: '' })
    setPrestationHours('')
    setSortieHours('')
    setHoursTouched(false)
    setError(null)
  }

  async function handleCreate(e) {
    e.preventDefault()
    if (!newSubject.trim()) return
    if (needsManualHours && !hoursOk) {
      setHoursTouched(true)
      setError('Indiquez vos heures réelles de prestation ou de sortie avant d’envoyer.')
      return
    }
    const pH = parseHourInput(prestationHours)
    const sH = parseHourInput(sortieHours)
    const body = needsManualHours
      ? buildDebloageBody({
          date: manualHoursMeta.date,
          activity: manualHoursMeta.activity,
          prestationHours: pH,
          sortieHours: sH,
          comment: newBody,
        })
      : newBody
    if (!String(body || '').trim() && !newAttachments.length) return
    setSending(true)
    setError(null)
    try {
      const r = await fetch('/api/user/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          subject: newSubject,
          category: newCategory,
          body,
          prestation_hours: needsManualHours ? pH : undefined,
          sortie_hours: needsManualHours ? sH : undefined,
          attachment_ids: newAttachments.map(a => a.id),
        }),
      })
      const d = await r.json()
      if (!r.ok) {
        setError(d.message || d.error || 'Erreur')
        if (d.error === 'hours_required') setHoursTouched(true)
        return
      }
      resetCompose()
      loadThreads()
      setSelectedId(d.threadId)
    } catch {
      setError('Erreur réseau')
    } finally {
      setSending(false)
    }
  }

  async function handleReply(e) {
    e.preventDefault()
    if ((!reply.trim() && !replyAttachments.length) || !selectedId) return
    setSending(true)
    setError(null)
    try {
      const r = await fetch(`/api/user/support/${selectedId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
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
      const d = await fetch(`/api/user/support/${selectedId}?email=${encodeURIComponent(email)}`).then(r => r.json())
      setThread(d.thread)
      setMessages(d.messages || [])
      loadThreads()
    } catch {
      setError('Erreur réseau')
    } finally {
      setSending(false)
    }
  }

  async function handleCloseThread() {
    if (!selectedId) return
    const ok = window.confirm('Clôturer cette demande ? Vous pourrez en ouvrir une nouvelle si besoin.')
    if (!ok) return
    setSending(true)
    setError(null)
    try {
      const r = await fetch(`/api/user/support/${selectedId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, action: 'close' }),
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        setError(d.error || 'Erreur')
        return
      }
      const d = await fetch(`/api/user/support/${selectedId}?email=${encodeURIComponent(email)}`).then(res => res.json())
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
    <div className={`support-layout${selectedId || showNew ? (showNew ? ' is-compose-open' : ' is-thread-open') : ''}`}>
      <div className="support-sidebar">
        <div className="support-sidebar-header">
          <h3>Mes demandes</h3>
          <button type="button" className="primary btn-sm" onClick={() => setShowNew(true)}>
            + Nouvelle demande
          </button>
        </div>

        {loading && <div className="small-muted" style={{ padding: 12 }}>Chargement…</div>}

        {!loading && threads.length === 0 && (
          <div className="support-empty">
            <p>Aucune demande pour le moment.</p>
            <button type="button" className="primary" onClick={() => setShowNew(true)}>
              Contacter le support
            </button>
          </div>
        )}

        <ul className="support-thread-list">
          {threads.map(t => (
            <li key={t.id}>
              <button
                type="button"
                className={`support-thread-item${selectedId === t.id ? ' active' : ''}`}
                onClick={() => { setSelectedId(t.id); setShowNew(false) }}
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
                <div className="support-thread-preview">{truncate(t.last_message_preview)}</div>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="support-main">
        {showNew ? (
          <div className="support-new-form">
            <button
              type="button"
              className="support-back-btn"
              onClick={resetCompose}
            >
              ← Retour
            </button>
            <h3>Nouvelle demande au support</h3>
            <form onSubmit={handleCreate}>
              <div className="form-group">
                <label>Catégorie</label>
                <select value={newCategory} onChange={e => setNewCategory(e.target.value)}>
                  {SUPPORT_CATEGORIES.map(c => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Sujet</label>
                <input
                  type="text"
                  value={newSubject}
                  onChange={e => setNewSubject(e.target.value)}
                  placeholder="Décrivez brièvement votre demande"
                  maxLength={255}
                  required
                />
              </div>
              {needsManualHours && (
                <div className={`support-hours-box${hoursTouched && !hoursOk ? ' is-invalid' : ''}`}>
                  <p className="support-hours-title">Heures réelles obligatoires</p>
                  <p className="support-hours-hint">
                    Sans ces heures, la demande ne peut pas être envoyée. Renseignez au moins les heures de prestation <strong>ou</strong> les heures de sortie.
                  </p>
                  {(manualHoursMeta.date || manualHoursMeta.activity) && (
                    <p className="support-hours-meta">
                      {manualHoursMeta.date ? <>Date : <strong>{manualHoursMeta.date}</strong></> : null}
                      {manualHoursMeta.date && manualHoursMeta.activity ? ' · ' : null}
                      {manualHoursMeta.activity ? <>Activité : <strong>{manualHoursMeta.activity}</strong></> : null}
                    </p>
                  )}
                  <div className="support-hours-grid">
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label htmlFor="support-prestation-hours">Heures de prestation</label>
                      <input
                        id="support-prestation-hours"
                        type="text"
                        inputMode="decimal"
                        value={prestationHours}
                        onChange={e => { setPrestationHours(e.target.value); setHoursTouched(true) }}
                        placeholder="ex. 3"
                        required={!parseHourInput(sortieHours)}
                        aria-required="true"
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label htmlFor="support-sortie-hours">Heures de sortie</label>
                      <input
                        id="support-sortie-hours"
                        type="text"
                        inputMode="decimal"
                        value={sortieHours}
                        onChange={e => { setSortieHours(e.target.value); setHoursTouched(true) }}
                        placeholder="ex. 2"
                        required={!parseHourInput(prestationHours)}
                        aria-required="true"
                      />
                    </div>
                  </div>
                  {hoursTouched && !hoursOk && (
                    <p className="support-hours-error">Indiquez un nombre d’heures supérieur à 0 dans au moins un des deux champs.</p>
                  )}
                </div>
              )}
              <div className="form-group">
                <label>{needsManualHours ? 'Commentaire (facultatif)' : 'Message'}</label>
                <textarea
                  value={newBody}
                  onChange={e => setNewBody(e.target.value)}
                  placeholder={needsManualHours
                    ? 'Précision éventuelle (facultatif)…'
                    : 'Décrivez votre problème ou question en détail…'}
                  rows={needsManualHours ? 4 : 6}
                />
              </div>
              <SupportAttachmentPicker
                email={email}
                attachments={newAttachments}
                onChange={setNewAttachments}
                disabled={sending}
              />
              {error && <div className="support-error">{error}</div>}
              <div className="support-form-actions">
                <button type="button" className="secondary" onClick={resetCompose}>
                  Annuler
                </button>
                <button
                  type="submit"
                  className="primary"
                  disabled={sending || (needsManualHours ? !hoursOk : (!newBody.trim() && !newAttachments.length))}
                >
                  {sending ? 'Envoi…' : (needsManualHours && !hoursOk ? 'Renseignez vos heures pour envoyer' : 'Envoyer')}
                </button>
              </div>
            </form>
          </div>
        ) : selectedId && thread ? (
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
                  <span className="small-muted">{thread.category_label} · {formatDate(thread.created_at)}</span>
                </div>
              </div>
              {thread.status !== 'closed' && (
                <div className="support-thread-actions">
                  <button
                    type="button"
                    className="support-close-btn"
                    onClick={handleCloseThread}
                    disabled={sending}
                  >
                    Clôturer la demande
                  </button>
                </div>
              )}
            </div>

            <div className="support-messages">
              {messages.map(m => (
                <div
                  key={m.id}
                  className={`support-message${m.sender_role === 'admin' ? ' from-admin' : ' from-user'}`}
                >
                  <div className="support-message-header">
                    <strong>{m.sender_role === 'admin' ? 'Support' : 'Vous'}</strong>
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
                  placeholder="Votre réponse…"
                  rows={3}
                />
                <SupportAttachmentPicker
                  email={email}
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
              <div className="support-closed-notice">Cette demande est fermée. Ouvrez une nouvelle demande si besoin.</div>
            )}
          </>
        ) : (
          <div className="support-empty-main">
            <p>Sélectionnez une demande ou créez-en une nouvelle.</p>
          </div>
        )}
      </div>
    </div>
  )
}
