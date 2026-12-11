import { useEffect } from 'react'
import { useRouter } from 'next/router'
import AdminPanel from '../components/AdminPanel'
import { useLocalStorage } from '../hooks/useLocalStorage'
import { useRouteGuard } from '../hooks/useRouteGuard'

export default function AdminPage() {
  const router = useRouter()
  const { ready, role } = useRouteGuard('admin')
  const [userEmail] = useLocalStorage('email', '')

  useEffect(() => {
    if (!ready || !userEmail || !role) return

    async function checkStatus() {
      try {
        const res = await fetch('/api/admin/users')
        const data = await res.json()
        const list = data.users || []
        const me = list.find((u) => (u.email || '').toLowerCase() === userEmail.toLowerCase())

        if (!me) return

        const mustCompleteRoles = ['INFI', 'MED', 'infirmier', 'medecin']
        if (me.must_complete_profile && mustCompleteRoles.some(r => me.role?.includes(r))) {
          router.replace('/profile')
        } else if (!me.is_active) {
          router.replace('/account-pending')
        }
      } catch (err) {
        console.error('Failed to check user status', err)
      }
    }

    checkStatus()
  }, [userEmail, role, router, ready])

  if (!ready) return <div style={{padding:20}}>Vérification des droits…</div>
  return (
    <div className="admin-page-root">
      <div className="admin-card">
        <AdminPanel />
      </div>
    </div>
  )
}
