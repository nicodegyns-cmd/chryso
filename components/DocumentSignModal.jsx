import React, { useEffect, useState } from 'react'
import DocumentSignaturePad from './DocumentSignaturePad'
import { openAuthenticatedUrl } from '../hooks/useAuthenticatedBlobUrl'

const PREVIEW_CSS = `
.doc-preview {
  position: relative;
  min-height: 200px;
  overflow: visible !important;
  padding: 16px 18px 24px;
}
.doc-preview,
.doc-preview .doc-page,
.doc-preview .doc-sheet,
.doc-preview .doc-row-body,
.doc-preview .doc-row-body > td,
.doc-preview .doc-body {
  height: auto !important;
  min-height: 0 !important;
  max-height: none !important;
  overflow: visible !important;
}
.doc-preview table { border-collapse: collapse; width: 100%; margin: 12px 0; }
.doc-preview td, .doc-preview th { border: 1px solid #111; padding: 8px; vertical-align: top; }
.doc-preview table.doc-layout { margin: 0; }
.doc-preview table.doc-layout td, .doc-preview table.doc-layout th { border: none; padding: 6px 10px; }
.doc-preview .doc-header table, .doc-preview .doc-footer table { margin: 0; }
.doc-preview .doc-header td, .doc-preview .doc-footer td { border: none; }
.doc-preview .doc-box { border: 1px solid #111; padding: 12px 14px; margin: 12px 0; }
.doc-preview .doc-textbox { position: absolute; box-sizing: border-box; overflow: visible; padding: 8px; }
.doc-preview .page-break {
  display: block;
  height: 0;
  margin: 18px 0;
  border: none;
  border-top: 1px dashed #93c5fd;
}
.doc-preview h1 { font-size: 22pt; margin: 0 0 12px; }
.doc-preview h2 { font-size: 16pt; margin: 14px 0 8px; }
.doc-preview h3 { font-size: 13pt; margin: 12px 0 6px; }
.doc-preview blockquote { border-left: 3px solid #111; margin: 12px 0; padding-left: 14px; }
.doc-preview .doc-header {
  height: auto !important;
  max-height: none !important;
  overflow: visible !important;
  border-bottom: 1px dashed #93c5fd;
  background: #f8fafc;
}
.doc-preview .doc-footer {
  height: auto !important;
  max-height: none !important;
  overflow: visible !important;
  border-top: 1px dashed #93c5fd;
  background: #f8fafc;
}
.doc-preview .doc-signature-slot { display: none; }
`

export default function DocumentSignModal({ assignment, blocking = false, remainingLabel, onClose, onSigned }) {
  const [html, setHtml] = useState('')
  const [item, setItem] = useState(null)
  const [signature, setSignature] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!assignment?.id) return
    let cancelled = false
    setError('')
    setSignature('')
    setBusy(true)
    fetch(`/api/user/assigned-documents/${assignment.id}`)
      .then(async (r) => {
        const data = await r.json()
        if (!r.ok) throw new Error(data.message || 'Impossible d’ouvrir le document')
        if (!cancelled) {
          setItem(data.item)
          setHtml(data.item.html || '')
        }
      })
      .catch((err) => { if (!cancelled) setError(err.message) })
      .finally(() => { if (!cancelled) setBusy(false) })
    return () => { cancelled = true }
  }, [assignment?.id])

  const current = item || assignment
  const pending = current?.status !== 'signed'
  const pdfName = `${String(current?.name || 'document').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'document'}-signe.pdf`

  async function openPdf() {
    if (!current?.id) return
    setBusy(true)
    setError('')
    try {
      await openAuthenticatedUrl(`/api/user/assigned-documents/${current.id}/pdf`, {
        download: true,
        filename: pdfName,
      })
    } catch (err) {
      setError(err.message || 'Impossible d’ouvrir le PDF.')
    } finally {
      setBusy(false)
    }
  }

  async function sign() {
    if (!current?.id) return
    if (current.signature_mode === 'drawn' && !signature) {
      setError('Dessinez votre signature avant de valider.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const r = await fetch(`/api/user/assigned-documents/${current.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signature_image: signature || null }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.message || data.error || 'Signature impossible')
      if (!blocking && data.item?.id) {
        try {
          await openAuthenticatedUrl(`/api/user/assigned-documents/${data.item.id}/pdf`, {
            download: true,
            filename: `${String(data.item.name || current?.name || 'document').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'document'}-signe.pdf`,
          })
        } catch { /* ignore */ }
      }
      onSigned?.(data.item)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="modal-overlay"
      style={{ zIndex: blocking ? 4000 : 1000 }}
      onClick={blocking ? undefined : onClose}
    >
      <div
        className="modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 820,
          width: '100%',
          height: '92vh',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div className="modal-header" style={{ flexShrink: 0 }}>
          <strong>{current?.name || 'Document'}</strong>
          {!blocking && (
            <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer">×</button>
          )}
        </div>
        <div
          className="modal-body"
          style={{
            flex: 1,
            minHeight: 0,
            overflow: 'auto',
            WebkitOverflowScrolling: 'touch',
            paddingBottom: 8,
          }}
        >
          {blocking && (
            <div style={{ padding: '12px 14px', background: '#fef2f2', border: '1px solid #f87171', borderRadius: 8, marginBottom: 12, color: '#991b1b' }}>
              <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: 0.01, marginBottom: 4 }}>Accès bloqué</div>
              <div style={{ fontSize: 13, lineHeight: 1.45 }}>
                Vous ne pouvez plus utiliser la plateforme tant que ce document n’est pas signé.
                {remainingLabel ? ` ${remainingLabel}` : ''}
              </div>
            </div>
          )}
          {!pending && (
            <div style={{ padding: 10, background: '#ecfdf5', border: '1px solid #86efac', borderRadius: 8, marginBottom: 12, fontSize: 13, color: '#166534' }}>
              Document signé{current?.signed_at ? ` le ${new Date(current.signed_at).toLocaleString('fr-BE')}` : ''}.
            </div>
          )}
          {error && (
            <div style={{ padding: 10, background: '#fee2e2', color: '#991b1b', borderRadius: 8, marginBottom: 12 }}>{error}</div>
          )}
          <div
            className="doc-preview"
            style={{
              border: '1px solid #e5e7eb',
              borderRadius: 8,
              minHeight: 200,
              overflow: 'visible',
              background: '#fff',
              color: '#111',
              fontFamily: '"Times New Roman", Times, serif',
            }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
          <style>{PREVIEW_CSS}</style>
        </div>

        {pending && (
          <div style={{ flexShrink: 0, borderTop: '1px solid #e5e7eb', padding: '12px 18px 16px', background: 'var(--card, #fff)' }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Lu et approuvé</div>
            {current.signature_mode === 'drawn' ? (
              <DocumentSignaturePad onChange={setSignature} />
            ) : (
              <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 10 }}>
                En validant, votre adresse IP, la date et l’heure sont enregistrées sur le PDF.
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              {!blocking && (
                <button type="button" className="secondary" onClick={onClose} style={{ width: 'auto', minWidth: 96 }}>Annuler</button>
              )}
              <button type="button" className="primary" onClick={sign} disabled={busy} style={{ width: 'auto', minWidth: 140 }}>
                {busy ? 'Génération du PDF…' : (current.signature_mode === 'drawn' ? 'Signer le document' : 'Valider le document')}
              </button>
            </div>
          </div>
        )}

        {!pending && (
          <div style={{ flexShrink: 0, borderTop: '1px solid #e5e7eb', padding: '12px 18px 16px', display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="secondary" onClick={onClose} style={{ width: 'auto', minWidth: 96 }}>Fermer</button>
            <button type="button" className="primary" onClick={openPdf} disabled={busy} style={{ width: 'auto', minWidth: 140 }}>
              {busy ? 'Téléchargement…' : 'Télécharger le PDF'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
