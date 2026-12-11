import React, { useState } from 'react'
import AdminHeader from '../../components/AdminHeader'
import AdminSidebar from '../../components/AdminSidebar'
import AvailabilityAdminPanel from '../../components/AvailabilityAdminPanel'
import ActivityTimeSlotsEditor from '../../components/ActivityTimeSlotsEditor'

function TabButton({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: '10px 16px',
        borderRadius: 8,
        border: '1px solid',
        borderColor: active ? '#2563eb' : '#d1d5db',
        background: active ? '#eff6ff' : '#fff',
        color: active ? '#1d4ed8' : '#374151',
        fontWeight: active ? 700 : 500,
        cursor: 'pointer',
        fontSize: 14,
      }}
    >
      {children}
    </button>
  )
}

export default function AdminDisponibilitesPage() {
  const [tab, setTab] = useState('slots')
  const enabled = process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === '1'
    || process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === 'true'

  if (!enabled) {
    return (
      <div className="admin-page-root">
        <AdminHeader />
        <AdminSidebar />
        <main className="admin-content">
          <div className="admin-header">
            <h1>Disponibilités</h1>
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
          <h1>Disponibilités</h1>
          <div className="small-muted">Configuration des créneaux et suivi des disponibilités mensuelles</div>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <TabButton active={tab === 'slots'} onClick={() => setTab('slots')}>
            Créneaux par activité
          </TabButton>
          <TabButton active={tab === 'calendar'} onClick={() => setTab('calendar')}>
            Suivi du mois
          </TabButton>
        </div>

        <div className="admin-card card">
          {tab === 'slots' ? <ActivityTimeSlotsEditor /> : <AvailabilityAdminPanel />}
        </div>
      </main>
    </div>
  )
}
