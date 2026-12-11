import React, { useRef, useState } from 'react'
import { useAuthenticatedBlobUrl, openAuthenticatedUrl } from '../hooks/useAuthenticatedBlobUrl'

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const IMAGE_MAX_BYTES = 5 * 1024 * 1024

function AuthenticatedImage({ src, alt, className, style }) {
  const { blobUrl, loading } = useAuthenticatedBlobUrl(src)
  if (loading || !blobUrl) {
    return <div className={className} style={{ ...style, background: '#f3f4f6', minHeight: 48 }} />
  }
  return <img src={blobUrl} alt={alt || ''} className={className} style={style} loading="lazy" />
}

export function SupportMessageAttachments({ attachments }) {
  if (!attachments?.length) return null
  return (
    <div className="support-message-images">
      {attachments.map(att => (
        <a key={att.id} href={att.url} target="_blank" rel="noopener noreferrer" onClick={async (e) => {
          e.preventDefault()
          try {
            await openAuthenticatedUrl(att.url)
          } catch { /* ignore */ }
        }}>
          <AuthenticatedImage src={att.url} alt={att.file_name || 'Image'} />
        </a>
      ))}
    </div>
  )
}

export default function SupportAttachmentPicker({ email, attachments, onChange, disabled }) {
  const inputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)

  async function handleFiles(fileList) {
    if (!fileList?.length || !email) return
    setError(null)
    setUploading(true)
    const next = [...attachments]

    try {
      for (const file of Array.from(fileList)) {
        if (!IMAGE_TYPES.includes(file.type)) {
          setError('Format non supporté (JPEG, PNG, WebP, GIF uniquement)')
          continue
        }
        if (file.size > IMAGE_MAX_BYTES) {          setError('Image trop volumineuse (max 5 Mo)')
          continue
        }

        const fd = new FormData()
        fd.append('email', email)
        fd.append('file', file)

        const r = await fetch('/api/support/upload', { method: 'POST', body: fd })
        let d = {}
        try {
          d = await r.json()
        } catch {
          setError('Réponse serveur invalide')
          continue
        }
        if (!r.ok) {
          setError(d.error || d.message || 'Erreur upload')
          continue
        }        next.push(d)
      }
      onChange(next)
    } catch {
      setError('Erreur réseau')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  function removeAttachment(id) {
    onChange(attachments.filter(a => a.id !== id))
  }

  return (
    <div className="support-attachment-picker">
      {attachments.length > 0 && (
        <div className="support-attachment-previews">
          {attachments.map(att => (
            <div key={att.id} className="support-attachment-preview">
              <AuthenticatedImage src={att.url} alt={att.file_name} />
              <button type="button" className="support-attachment-remove" onClick={() => removeAttachment(att.id)} disabled={disabled}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="support-attachment-actions">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          style={{ display: 'none' }}
          onChange={e => handleFiles(e.target.files)}
          disabled={disabled || uploading}
        />
        <button
          type="button"
          className="secondary btn-sm"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || uploading}
        >
          {uploading ? 'Envoi image…' : '📷 Ajouter une image'}
        </button>
      </div>
      {error && <div className="support-error">{error}</div>}
    </div>
  )
}
