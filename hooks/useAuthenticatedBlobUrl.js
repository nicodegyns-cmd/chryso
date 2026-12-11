import { useEffect, useState } from 'react'

/** Normalise /exports/xxx.pdf → /api/exports/download?file=xxx.pdf */
export function resolvePdfApiUrl(pdfUrl) {
  if (!pdfUrl || typeof pdfUrl !== 'string') return null
  if (pdfUrl.startsWith('/exports/')) {
    const file = pdfUrl.replace(/^\/exports\//, '')
    return `/api/exports/download?file=${encodeURIComponent(file)}&inline=1`
  }
  if (pdfUrl.includes('/api/exports/download') && !pdfUrl.includes('inline=')) {
    return `${pdfUrl}${pdfUrl.includes('?') ? '&' : '?'}inline=1`
  }
  return pdfUrl
}

export function useAuthenticatedBlobUrl(url) {
  const [blobUrl, setBlobUrl] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!url) {
      setBlobUrl(null)
      setError(null)
      return undefined
    }

    let objectUrl = null
    let cancelled = false
    setLoading(true)
    setError(null)
    setBlobUrl(null)

    fetch(url)
      .then(async (res) => {
        if (!res.ok) {
          let message = 'Authentification requise.'
          try {
            const data = await res.json()
            message = data.message || data.error || message
          } catch { /* ignore */ }
          throw new Error(message)
        }
        return res.blob()
      })
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setBlobUrl(objectUrl)
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Erreur de chargement')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [url])

  return { blobUrl, loading, error }
}

export async function openAuthenticatedUrl(url, { download = false, filename = 'document.pdf' } = {}) {
  const resolved = resolvePdfApiUrl(url) || url
  const res = await fetch(resolved)
  if (!res.ok) {
    let message = 'Impossible d\'ouvrir le document'
    try {
      const data = await res.json()
      message = data.message || data.error || message
    } catch { /* ignore */ }
    throw new Error(message)
  }
  const blob = await res.blob()
  const objectUrl = URL.createObjectURL(blob)
  const revoke = () => {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 120000)
  }

  const clickAnchor = (opts = {}) => {
    const a = document.createElement('a')
    a.href = objectUrl
    a.rel = 'noopener noreferrer'
    if (opts.download) a.download = filename
    if (opts.target) a.target = opts.target
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  if (download) {
    clickAnchor({ download: true })
    revoke()
    return
  }

  const win = window.open(objectUrl, '_blank', 'noopener,noreferrer')
  if (win) {
    revoke()
    return
  }

  // Mobile / popup blocked: download, then fall back to same-tab open.
  clickAnchor({ download: true })
  revoke()
}

/** Iframe PDF preview that loads via authenticated fetch */
export function AuthenticatedPdfIframe({ src, title = 'PDF', style }) {
  const resolved = resolvePdfApiUrl(src) || src
  const { blobUrl, loading, error } = useAuthenticatedBlobUrl(resolved)

  if (loading) {
    return (
      <div style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f3f4f6', color: '#6b7280' }}>
        Chargement du PDF…
      </div>
    )
  }
  if (error || !blobUrl) {
    return (
      <div style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fef2f2', color: '#b91c1c', padding: 16, textAlign: 'center' }}>
        {error || 'PDF indisponible'}
      </div>
    )
  }
  return <iframe src={blobUrl} title={title} style={style} />
}
