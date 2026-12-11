import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import AdminHeader from '../components/AdminHeader'
import UserSidebar from '../components/UserSidebar'
import GardeDuJourPanel from '../components/GardeDuJourPanel'
import DispatcherRgpdNotice from '../components/DispatcherRgpdNotice'
import DispatcherTermsGate from '../components/DispatcherTermsGate'
import { useRouteGuard } from '../hooks/useRouteGuard'

export default function DispatcheurPage() {
  const router = useRouter()
  const { ready } = useRouteGuard(['dispatcheur', 'admin', 'moderator', 'moderateur'])
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    if (!ready) return
    async function checkStatus() {
      try {
        const res = await fetch('/api/user/me')
        if (!res.ok) return
        const data = await res.json()
        const me = data.user
        if (!me) return
        const mustCompleteRoles = ['INFI', 'MED', 'dispatcheur', 'infirmier', 'medecin']
        if (me.must_complete_profile && mustCompleteRoles.some((r) => me.role?.includes(r))) {
          router.push('/profile')
        } else if (!me.is_active) {
          router.push('/account-pending')
        }
      } catch (_) { /* ignore */ }
    }
    checkStatus()
  }, [ready, router])

  if (!ready) return null

  return (
    <div className="admin-page-root">
      <AdminHeader onToggleSidebar={() => setSidebarOpen((v) => !v)} />
      <UserSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="admin-content" onClick={() => { if (sidebarOpen) setSidebarOpen(false) }}>
        <div className="admin-header">
          <h1>Garde du jour</h1>
          <div className="small-muted">Personnel de la veille, du jour et du lendemain</div>
        </div>
        <DispatcherTermsGate>
          <GardeDuJourPanel />
          <DispatcherRgpdNotice always />
        </DispatcherTermsGate>
      </main>
    </div>
  )
}
