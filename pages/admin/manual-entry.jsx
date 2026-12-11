import { useState } from 'react'
import { useRouteGuard } from '../../hooks/useRouteGuard'
import ManualHourEntry from '../../components/ManualHourEntry'
import AdminHeader from '../../components/AdminHeader'
import AdminSidebar from '../../components/AdminSidebar'
import UserSidebar from '../../components/UserSidebar'

export default function ManualEntryPage() {
  const { ready, role } = useRouteGuard(['admin', 'moderator', 'moderateur'])
  const [sidebarOpen, setSidebarOpen] = useState(false)

  if (!ready) return <div style={{padding: 20}}>Vérification des droits…</div>

  const isModerator = role === 'moderator' || role === 'moderateur'
  const SidebarComponent = isModerator ? UserSidebar : AdminSidebar

  return (
    <div className="admin-page-root">
      <AdminHeader onToggleSidebar={() => setSidebarOpen(v => !v)} />
      <SidebarComponent open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="admin-content" onClick={() => { if (sidebarOpen) setSidebarOpen(false) }}>
        <div className="admin-header">
          <h1>Encodage manuel des heures</h1>
          <div className="small-muted">Saisir les heures d’un utilisateur manuellement</div>
        </div>
        <ManualHourEntry />
      </main>
    </div>
  )
}
