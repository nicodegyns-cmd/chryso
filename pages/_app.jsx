import '../styles/globals.css'
import '../pages/admin/rib-validation.module.css'
import '../pages/documents.module.css'
import MaintenanceBanner from '../components/MaintenanceBanner'
import BelgianNationalDayBanner from '../components/BelgianNationalDayBanner'
import BirthdayBanner from '../components/BirthdayBanner'
import RequiredDocumentGate from '../components/RequiredDocumentGate'
import { useEffect } from 'react'
import { applyTheme, getStoredTheme } from '../lib/theme'

const IDLE_MS = 60 * 60 * 1000 // 1 h d'inactivité → déconnexion
const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'scroll', 'touchstart', 'click']

const PUBLIC_API_PREFIXES = [
  '/api/auth/',
  '/api/users/complete-signup',
  '/api/ping',
  // Note: /api/admin/blocked-ips GET is open for middleware cache refresh,
  // but POST/DELETE need the Bearer token — do not list it here.
]

function clearSession() {
  try {
    localStorage.removeItem('token')
    localStorage.removeItem('role')
    localStorage.removeItem('roles')
    localStorage.removeItem('email')
    localStorage.removeItem('userId')
    localStorage.removeItem('can_view_statistics')
    localStorage.removeItem('fenix_session_epoch')
  } catch (_) {}
  try {
    window.dispatchEvent(new Event('fenix-session-cleared'))
  } catch (_) {}
}

function forceLogout(query = '') {
  clearSession()
  window.location.replace(`/login${query}`)
}

function forceIdleLogout() {
  forceLogout('?timeout=1')
}

function forceRevokedLogout() {
  forceLogout('?revoked=1')
}

function attachIdleLogout() {
  if (typeof window === 'undefined' || window.__fenixIdleLogoutAttached) return
  window.__fenixIdleLogoutAttached = true

  let timer = null

  const reset = () => {
    if (!localStorage.getItem('token')) {
      if (timer) clearTimeout(timer)
      timer = null
      return
    }
    if (timer) clearTimeout(timer)
    timer = setTimeout(forceIdleLogout, IDLE_MS)
  }

  const onFetchActivity = () => reset()
  ACTIVITY_EVENTS.forEach((ev) => window.addEventListener(ev, reset, { passive: true }))
  window.addEventListener('fenix-user-activity', onFetchActivity)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reset()
  })
  reset()
}

function isProtectedApi(url) {
  if (!url.includes('/api/')) return false
  return !PUBLIC_API_PREFIXES.some((p) => url.includes(p))
}

function attachAuthFetch() {
  if (typeof window === 'undefined' || window.__fenixAuthFetchPatched) return
  window.__fenixAuthFetchPatched = true
  const orig = window.fetch.bind(window)
  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input?.url || ''
    if (isProtectedApi(url)) {
      const token = localStorage.getItem('token')
      if (token) {
        const headers = new Headers(init.headers || {})
        if (!headers.has('Authorization')) {
          headers.set('Authorization', `Bearer ${token}`)
        }
        init = { ...init, headers }
        window.dispatchEvent(new Event('fenix-user-activity'))
      }
    }
    const res = await orig(input, init)
    if (
      res.status === 401 &&
      isProtectedApi(url) &&
      localStorage.getItem('token') &&
      !url.includes('/api/auth/login')
    ) {
      forceRevokedLogout()
    }
    return res
  }
}

async function checkSessionEpoch() {
  if (typeof window === 'undefined') return
  const token = localStorage.getItem('token')
  if (!token) return
  try {
    const res = await fetch('/api/auth/epoch', { cache: 'no-store' })
    if (!res.ok) return
    const { epoch } = await res.json()
    const stored = localStorage.getItem('fenix_session_epoch') || ''
    const epochStr = String(epoch)
    // Session ancienne sans epoch enregistré → réparer automatiquement
    if (!stored) {
      localStorage.setItem('fenix_session_epoch', epochStr)
      return
    }
    if (stored !== epochStr) {
      forceRevokedLogout()
    }
  } catch (_) {}
}

function attachSessionEpochCheck() {
  if (typeof window === 'undefined' || window.__fenixEpochCheckAttached) return
  window.__fenixEpochCheckAttached = true
  checkSessionEpoch()
  setInterval(checkSessionEpoch, 45 * 1000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkSessionEpoch()
  })
}

function attachChunkLoadRecovery() {
  if (typeof window === 'undefined' || window.__fenixChunkRecoveryAttached) return
  window.__fenixChunkRecoveryAttached = true

  const reloadOnce = () => {
    try {
      const buildId = window.__NEXT_DATA__?.buildId || 'unknown'
      const key = 'fenix_chunk_reload'
      if (sessionStorage.getItem(key) === buildId) return
      sessionStorage.setItem(key, buildId)
    } catch (_) {}
    window.location.reload()
  }

  const isChunkError = (value) => {
    const msg = String(value?.message || value || '')
    return (
      msg.includes('Failed to load script') ||
      msg.includes('Loading chunk') ||
      msg.includes('ChunkLoadError')
    )
  }

  window.addEventListener('error', (event) => {
    const el = event?.target
    const src = el && el.src ? String(el.src) : ''
    if (el && String(el.tagName || '').toLowerCase() === 'script' && src.includes('/_next/static/')) {
      reloadOnce()
    }
  }, true)

  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkError(event?.reason)) reloadOnce()
  })
}

attachAuthFetch()
attachIdleLogout()
attachSessionEpochCheck()
attachChunkLoadRecovery()

export default function App({ Component, pageProps }) {
  useEffect(() => {
    applyTheme(getStoredTheme())
    attachAuthFetch()
    attachIdleLogout()
    attachSessionEpochCheck()
    attachChunkLoadRecovery()
  }, [])

  return (
    <>
      <MaintenanceBanner />
      <BelgianNationalDayBanner />
      <BirthdayBanner />
      <RequiredDocumentGate />
      <Component {...pageProps} />
    </>
  )
}
