import React, { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import AdminHeader from '../../components/AdminHeader'
import AdminSidebar from '../../components/AdminSidebar'
import UserSidebar from '../../components/UserSidebar'
import InvoiceStatistics from '../../components/InvoiceStatistics'
import PrestationChartsAnalytic from '../../components/PrestationChartsAnalytic'
import ExpenseStatistics from '../../components/ExpenseStatistics'
import MonthlyTrendChart from '../../components/MonthlyTrendChart'
import AdminMissingPrestations from '../../components/AdminMissingPrestations'
import PharmacienStatistics from '../../components/PharmacienStatistics'

export default function AdminStatisticsPage() {
  const [activeTab, setActiveTab] = useState('invoices')
  const [userRole, setUserRole] = useState(null)
  const [canViewStats, setCanViewStats] = useState(null)
  const router = useRouter()

  useEffect(() => {
    const role = typeof window !== 'undefined' ? localStorage.getItem('role') : null
    const flag = typeof window !== 'undefined' ? localStorage.getItem('can_view_statistics') : null
    setUserRole(role)
    setCanViewStats(flag === '1')
    const isAdmin = role === 'admin' || role === 'moderateur' || role === 'moderator'
    if (!isAdmin && flag !== '1') {
      router.replace('/dashboard')
    }
  }, [])

  const tabStyle = (tab) => ({
    padding: '10px 20px',
    borderRadius: '8px 8px 0 0',
    border: '1px solid #e5e7eb',
    borderBottom: activeTab === tab ? '2px solid #fff' : '1px solid #e5e7eb',
    background: activeTab === tab ? 'var(--card)' : 'var(--row-alt)',
    color: activeTab === tab ? '#1f2937' : '#6b7280',
    fontWeight: activeTab === tab ? 700 : 500,
    fontSize: 14,
    cursor: 'pointer',
    marginBottom: '-1px',
    position: 'relative'
  })

  const isAdmin = userRole === 'admin' || userRole === 'moderateur' || userRole === 'moderator'

  return (
    <div className="admin-page-root">
      <AdminHeader />
      {isAdmin ? <AdminSidebar /> : <UserSidebar />}
      <main className="admin-content">
        <div className="admin-header">
          <h1>Statistiques</h1>
          <div className="small-muted">Analyse des montants, prestations et graphiques par personnels et analytiques</div>
        </div>

        {/* TABS */}
        <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid #e5e7eb', marginBottom: 0 }}>
          <button style={tabStyle('invoices')} onClick={() => setActiveTab('invoices')}>
            📊 Statistiques factures
          </button>
          <button style={tabStyle('charts')} onClick={() => setActiveTab('charts')}>
            📈 Graphiques par analytique
          </button>
          <button style={tabStyle('monthly')} onClick={() => setActiveTab('monthly')}>
            📉 Tendances mensuelles
          </button>
          <button style={tabStyle('expenses')} onClick={() => setActiveTab('expenses')}>
            🧾 Notes de frais
          </button>
          <button style={tabStyle('missing')} onClick={() => setActiveTab('missing')}>
            ⚠️ Saisies manquantes
          </button>
          <button style={tabStyle('pharmacien')} onClick={() => setActiveTab('pharmacien')}>
            💊 Pharmaciens
          </button>
        </div>

        <div style={{ background:'var(--card)', border: '1px solid #e5e7eb', borderTop: 'none', borderRadius: '0 8px 8px 8px', padding: 20 }}>
          {activeTab === 'invoices' && <InvoiceStatistics />}
          {activeTab === 'charts' && <PrestationChartsAnalytic />}
          {activeTab === 'monthly' && <MonthlyTrendChart />}
          {activeTab === 'expenses' && <ExpenseStatistics />}
          {activeTab === 'missing' && <AdminMissingPrestations />}
          {activeTab === 'pharmacien' && <PharmacienStatistics />}
        </div>
      </main>
    </div>
  )
}
