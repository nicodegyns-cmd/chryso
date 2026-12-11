import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import DocumentSignModal from './DocumentSignModal'

const SKIP_PATHS = [
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/cgu',
  '/privacy',
  '/cgu-dispatcheur',
  '/privacy-dispatcheur',
  '/account-pending',
  '/profile',
]

export default function RequiredDocumentGate() {
  const router = useRouter()
  const [queue, setQueue] = useState([])

  async function refresh() {
    try {
      if (!localStorage.getItem('token')) {
        setQueue([])
        return
      }
      const r = await fetch('/api/user/assigned-documents')
      if (!r.ok) return
      const data = await r.json()
      const blocking = (data.items || []).filter(
        (item) => item.status === 'pending' && item.signature_when === 'login' && item.blocking !== false
      )
      setQueue(blocking)
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    refresh()
    window.addEventListener('fenix-session-cleared', refresh)
    window.addEventListener('fenix-document-signed', refresh)
    return () => {
      window.removeEventListener('fenix-session-cleared', refresh)
      window.removeEventListener('fenix-document-signed', refresh)
    }
  }, [router.pathname])

  const path = router.pathname || ''
  if (SKIP_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) return null
  if (!queue.length) return null

  const current = queue[0]
  return (
    <DocumentSignModal
      assignment={current}
      blocking
      remainingLabel={queue.length > 1 ? `(${queue.length} documents restants)` : ''}
      onSigned={() => {
        try { window.dispatchEvent(new Event('fenix-document-signed')) } catch { /* ignore */ }
        refresh()
      }}
    />
  )
}
