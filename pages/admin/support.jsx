import React, { useState } from 'react'
import AdminHeader from '../../components/AdminHeader'
import AdminSidebar from '../../components/AdminSidebar'
import SupportAdminPanel from '../../components/SupportAdminPanel'
import SupportStatsPanel from '../../components/SupportStatsPanel'
import { useLocalStorage } from '../../hooks/useLocalStorage'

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

export default function AdminSupportPage() {
  const [tab, setTab] = useState('inbox')
  const adminEmail = useLocalStorage('email', '')

  return (
    <div className="admin-page-root">
      <AdminHeader />
      <AdminSidebar />
      <main className="admin-content">
        <div className="admin-header">
          <h1>Support</h1>
          <div className="small-muted">Gestion des demandes utilisateurs et statistiques</div>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <TabButton active={tab === 'inbox'} onClick={() => setTab('inbox')}>
            Demandes
          </TabButton>
          <TabButton active={tab === 'stats'} onClick={() => setTab('stats')}>
            Statistiques
          </TabButton>
        </div>

        <div className="admin-card card">
          {tab === 'inbox' ? (
            <SupportAdminPanel adminEmail={adminEmail} />
          ) : (
            <SupportStatsPanel />
          )}
        </div>
      </main>
    </div>
  )
}
