import React from 'react'
import { useRouter } from 'next/router'
import AdminHeader from '../components/AdminHeader'
import UserSidebar from '../components/UserSidebar'
import AvailabilityUserPanel from '../components/AvailabilityUserPanel'
import { useLocalStorage } from '../hooks/useLocalStorage'

export default function DisponibilitesPage() {
  const router = useRouter()
  const [sidebarOpen, setSidebarOpen] = React.useState(false)
  const userEmail = useLocalStorage('email', '')

  const enabled = process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === '1'
    || process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === 'true'

  React.useEffect(() => {
    if (!enabled) router.replace('/dashboard')
  }, [enabled, router])

  if (!enabled) return null

  return (
    <div className="admin-page-root">
      <AdminHeader onToggleSidebar={() => setSidebarOpen(v => !v)} />
      <UserSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="admin-content" onClick={() => { if (sidebarOpen) setSidebarOpen(false) }}>
        <div className="admin-header">
          <h1>Mes disponibilités</h1>
          <div className="small-muted">Cliquez sur un jour du calendrier et sélectionnez vos créneaux horaires, par activité</div>
        </div>
        <AvailabilityUserPanel email={userEmail} />
      </main>
    </div>
  )
}
