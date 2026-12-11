import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'

/**
 * Protect a page by role. Re-reads localStorage on tab focus and session clear.
 * @param {string|string[]} allowedRoles
 * @returns {{ ready: boolean, role: string|null }}
 */
export function useRouteGuard(allowedRoles) {
  const router = useRouter()
  const allowed = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles]
  const allowedKey = allowed.join('|')

  const [ready, setReady] = useState(() => {
    if (typeof window === 'undefined') return false
    const token = localStorage.getItem('token')
    const storedRole = localStorage.getItem('role')
    return !!(token && storedRole && allowed.includes(storedRole))
  })
  const [role, setRole] = useState(() =>
    typeof window !== 'undefined' ? localStorage.getItem('role') : null
  )

  useEffect(() => {
    if (typeof window === 'undefined') return

    let cancelled = false

    function verify() {
      const token = localStorage.getItem('token')
      const storedRole = localStorage.getItem('role')
      setRole(storedRole)

      if (!token || !storedRole) {
        setReady(false)
        router.replace('/login?revoked=1')
        return
      }

      if (!allowed.includes(storedRole)) {
        setReady(false)
        router.replace('/login')
        return
      }

      if (!cancelled) setReady(true)
    }

    verify()

    const onVisible = () => {
      if (document.visibilityState === 'visible') verify()
    }

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('fenix-session-cleared', verify)
    window.addEventListener('storage', verify)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('fenix-session-cleared', verify)
      window.removeEventListener('storage', verify)
    }
  }, [router, allowedKey])

  return { ready, role }
}
