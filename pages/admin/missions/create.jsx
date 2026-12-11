import React from 'react'
import AdminHeader from '../../../components/AdminHeader'
import AdminSidebar from '../../../components/AdminSidebar'
import CreateMissionForm from '../../../components/CreateMissionForm'

export default function AdminCreateMissionPage() {
  const enabled = process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === '1'
    || process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === 'true'

  if (!enabled) {
    return (
      <div className="admin-page-root">
        <AdminHeader />
        <AdminSidebar />
        <main className="admin-content">
          <div className="admin-header">
            <h1>Missions</h1>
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
          <h1>Créer une mission</h1>
          <div className="small-muted">Publiez une nouvelle mission pour les intervenants</div>
        </div>

        <div className="admin-card card">
          <CreateMissionForm />
        </div>
      </main>
    </div>
  )
}
