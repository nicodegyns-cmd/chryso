import React from 'react'
import AdminHeader from '../../components/AdminHeader'
import AdminSidebar from '../../components/AdminSidebar'
import EtablissementPanel from '../../components/EtablissementPanel'

export default function AdminEtablissementPage() {
  const enabled = process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === '1'
    || process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === 'true'

  if (!enabled) {
    return (
      <div className="admin-page-root">
        <AdminHeader />
        <AdminSidebar />
        <main className="admin-content">
          <div className="admin-header">
            <h1>Mon établissement</h1>
            <div className="small-muted">Module non activé sur cet environnement.</div>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="admin-page-root">
      <AdminHeader />
      <AdminSidebar />
      <main className="admin-content">
        <div className="admin-header">
          <h1>Mon établissement</h1>
          <div className="small-muted">Paramètres et adresses réutilisables de votre établissement</div>
        </div>
        <div className="admin-card card">
          <EtablissementPanel />
        </div>
      </main>
    </div>
  )
}
