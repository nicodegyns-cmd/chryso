import Link from 'next/link'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import ThemeToggle from './ThemeToggle'

export default function UserSidebar({ open, onClose }) {
  const [role, setRole] = useState(null)
  const [supportUnread, setSupportUnread] = useState(null)
  const router = useRouter()
  const path = router && (router.pathname || router.asPath || '')

  useEffect(() => {
    try {
      const r = typeof window !== 'undefined' ? localStorage.getItem('role') : null
      setRole(r)
    } catch (e) {
      setRole(null)
    }
  }, [])

  useEffect(() => {
    const email = typeof window !== 'undefined' ? localStorage.getItem('email') : null
    if (!email) return

    function loadUnread() {
      fetch(`/api/user/support?email=${encodeURIComponent(email)}&unread=1`)
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d) setSupportUnread(d.count) })
        .catch(() => {})
    }

    loadUnread()
    const interval = setInterval(loadUnread, 60000)
    return () => clearInterval(interval)
  }, [path])

  const isCompta = role === 'comptabilite'
  const isModerator = role === 'moderator' || role === 'modérateur'
  const isDispatcheur = role === 'dispatcheur'
  const canViewStatistics = typeof window !== 'undefined' ? localStorage.getItem('can_view_statistics') === '1' : false
  const showDisponibilites = !isDispatcheur && (
    process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === '1'
    || process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === 'true'
  )
  
  const homeLink = isModerator ? '/moderator' : isDispatcheur ? '/dispatcheur' : '/dashboard'

  function SupportNavLink({ label }) {
    return (
      <Link
        href="/support"
        className={`sidebar-btn ${path.startsWith('/support') ? 'active' : ''}`}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
      >
        <span>{label}</span>
        {supportUnread > 0 && (
          <span style={{ background: '#dc2626', color: '#fff', borderRadius: 999, fontSize: 11, fontWeight: 700, padding: '1px 7px', minWidth: 20, textAlign: 'center', lineHeight: '18px' }}>
            {supportUnread}
          </span>
        )}
      </Link>
    )
  }

  return (
    <>
      {/* overlay for small screens */}
      {open && <div className="sidebar-overlay" onClick={() => onClose?.()} />}
      <aside className={`admin-sidebar user-sidebar ${open ? 'open' : ''}`} role="navigation" aria-label="Navigation utilisateur">
        <nav>
          <ul className="sidebar-list">
            <li><Link href={homeLink} className={`sidebar-btn ${path === homeLink ? 'active' : ''}`}>{isDispatcheur ? 'Garde du jour' : 'Accueil'}</Link></li>
            <li><Link href="/profile" className={`sidebar-btn ${path === '/profile' ? 'active' : ''}`}>Mon profil</Link></li>
            {isCompta ? (
              <>
                <li><Link href="/invoices" className={`sidebar-btn ${path.startsWith('/invoices') ? 'active' : ''}`}>Factures</Link></li>
                <li><Link href="/prestataires" className={`sidebar-btn ${path.startsWith('/prestataires') ? 'active' : ''}`}>Prestataire</Link></li>
                <li><SupportNavLink label="Support" /></li>
              </>
            ) : isDispatcheur ? (
              <>
                <li><Link href="/documents" className={`sidebar-btn ${path.startsWith('/documents') ? 'active' : ''}`}>Mes documents</Link></li>
                <li><SupportNavLink label="Support" /></li>
              </>
            ) : (
              <>
                <li><Link href="/invoices" className={`sidebar-btn ${path.startsWith('/invoices') ? 'active' : ''}`}>Mes factures</Link></li>
                <li><Link href="/documents" className={`sidebar-btn ${path.startsWith('/documents') ? 'active' : ''}`}>Mes documents</Link></li>
                {showDisponibilites && (
                  <li><Link href="/disponibilites" className={`sidebar-btn ${path.startsWith('/disponibilites') ? 'active' : ''}`}>Disponibilités</Link></li>
                )}
                <li><SupportNavLink label="Support" /></li>
              </>
            )}
            {canViewStatistics && (
              <li><Link href="/admin/statistics" className={`sidebar-btn ${path.startsWith('/admin/statistics') ? 'active' : ''}`}>Statistiques</Link></li>
            )}
            {isModerator && (
              <li><Link href="/admin/manual-entry" className={`sidebar-btn ${path.startsWith('/admin/manual-entry') ? 'active' : ''}`}>Encodage Manuel</Link></li>
            )}
          </ul>
          <ThemeToggle variant="row" />
        </nav>
      </aside>
    </>
  )
}
