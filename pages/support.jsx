import React, { useState } from 'react'
import AdminHeader from '../components/AdminHeader'
import UserSidebar from '../components/UserSidebar'
import SupportUserPanel from '../components/SupportUserPanel'
import DispatcherRgpdNotice from '../components/DispatcherRgpdNotice'
import { useLocalStorage } from '../hooks/useLocalStorage'

export default function SupportPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const userEmail = useLocalStorage('email', '')

  return (
    <div className="admin-page-root">
      <AdminHeader onToggleSidebar={() => setSidebarOpen(v => !v)} />
      <UserSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="admin-content" onClick={() => { if (sidebarOpen) setSidebarOpen(false) }}>
        <div className="admin-header">
          <h1>Support</h1>
          <div className="small-muted">Contactez l&apos;équipe support et suivez vos demandes</div>
        </div>
        <div className="admin-card card">
          <SupportUserPanel email={userEmail} />
        </div>
        <DispatcherRgpdNotice />
      </main>
    </div>
  )
}
