import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import AdminHeader from '../components/AdminHeader'
import UserSidebar from '../components/UserSidebar'
import AdminPrestationsSummary from '../components/AdminPrestationsSummary'
import { useLocalStorage } from '../hooks/useLocalStorage'
import { useRouteGuard } from '../hooks/useRouteGuard'

export default function ModeratorPage() {
  const router = useRouter()
  const { ready, role } = useRouteGuard(['moderator', 'moderateur'])
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [userEmail] = useLocalStorage('email', '')
  const [filterAnalyticIds, setFilterAnalyticIds] = useState(null)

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

        if (me.moderator_analytic_ids) {
          const ids = typeof me.moderator_analytic_ids === 'string'
            ? me.moderator_analytic_ids.split(',').map(s => s.trim()).filter(Boolean)
            : me.moderator_analytic_ids
          setFilterAnalyticIds(ids.length > 0 ? ids : null)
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
      <AdminHeader onToggleSidebar={() => setSidebarOpen(v => !v)} />
      <UserSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="admin-content" onClick={() => { if (sidebarOpen) setSidebarOpen(false) }}>
        <header style={{margin:'20px 0 8px'}}>
          <h1 style={{margin:0}}>Accueil — Modérateur</h1>
        </header>
        <AdminPrestationsSummary filterAnalyticIds={filterAnalyticIds} />
      </main>
    </div>
  )
}
