import React, { useEffect, useState } from 'react'

function isDispatcherRole(role) {
  const parts = Array.isArray(role) ? role : String(role || '').split(/[,;]/)
  return parts.some((r) => String(r || '').toLowerCase().includes('dispatch'))
}

function isAccepted(value) {
  return value === true || value === 1 || value === '1' || value === 't' || value === 'true'
}

export default function DispatcherTermsGate({ children, onAccepted }) {
  const [status, setStatus] = useState('loading')
  const [acceptedCgu, setAcceptedCgu] = useState(false)
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function refresh() {
    try {
      const res = await fetch('/api/user/me')
      const data = await res.json().catch(() => ({}))
      const me = data.user
      if (!me || !isDispatcherRole(me.role)) {
        setStatus('ok')
        return
      }
      if (isAccepted(me.accepted_dispatcher_cgu) && isAccepted(me.accepted_dispatcher_privacy)) {
        setStatus('ok')
        return
      }
      setStatus('required')
    } catch {
      setStatus('required')
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  async function submit(e) {
    e.preventDefault()
    if (!acceptedCgu || !acceptedPrivacy) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/user/dispatcher-terms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acceptedCgu: true, acceptedPrivacy: true }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || data.error || 'Enregistrement impossible')
      setStatus('ok')
      onAccepted?.()
    } catch (err) {
      setError(err.message || 'Enregistrement impossible')
    } finally {
      setBusy(false)
    }
  }

  if (status === 'loading') {
    return <div className="card" style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>Vérification des conditions d’accès…</div>
  }

  if (status === 'ok') return children

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dispatcher-terms-title"
      style={{
        background: 'var(--card, #fff)',
        border: '1px solid #fecaca',
        borderRadius: 14,
        padding: 22,
        maxWidth: 640,
        margin: '0 auto',
        boxShadow: '0 12px 40px rgba(15,23,42,0.12)',
      }}
    >
      <div id="dispatcher-terms-title" style={{ fontWeight: 800, fontSize: 18, color: '#991b1b' }}>
        Validation obligatoire avant accès
      </div>
      <p style={{ marginTop: 10, fontSize: 14, lineHeight: 1.55, color: 'var(--text, #1f2937)' }}>
        Le rôle dispatcheur donne accès à des données personnelles
        (identités, téléphones, adresses). Toute copie, extraction ou exportation est interdite.
        Vous devez lire et accepter les documents ci-dessous pour continuer.
      </p>
      <form onSubmit={submit}>
        <div style={{ padding: 14, background: '#fef2f2', borderRadius: 10, margin: '16px 0' }}>
          <label style={{ display: 'flex', alignItems: 'flex-start', marginBottom: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={acceptedCgu}
              onChange={(e) => setAcceptedCgu(e.target.checked)}
              style={{ marginTop: 3, marginRight: 8 }}
              required
            />
            <span style={{ fontSize: 14 }}>
              J’accepte les{' '}
              <a href="/cgu-dispatcheur" target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', textDecoration: 'underline' }}>
                Conditions d’utilisation dispatcheur
              </a>
              {' '}*
            </span>
          </label>
          <label style={{ display: 'flex', alignItems: 'flex-start', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={acceptedPrivacy}
              onChange={(e) => setAcceptedPrivacy(e.target.checked)}
              style={{ marginTop: 3, marginRight: 8 }}
              required
            />
            <span style={{ fontSize: 14 }}>
              J’ai lu et j’accepte la{' '}
              <a href="/privacy-dispatcheur" target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', textDecoration: 'underline' }}>
                Politique de confidentialité dispatcheur
              </a>
              {' '}*
            </span>
          </label>
        </div>
        {error ? <div style={{ color: '#b91c1c', fontSize: 13, marginBottom: 10 }}>{error}</div> : null}
        <button
          type="submit"
          className="primary"
          disabled={!acceptedCgu || !acceptedPrivacy || busy}
        >
          {busy ? 'Enregistrement…' : 'Valider et accéder à la garde du jour'}
        </button>
      </form>
    </div>
  )
}
