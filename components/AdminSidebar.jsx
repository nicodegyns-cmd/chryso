import React, { useState, useEffect, useLayoutEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import ThemeToggle from './ThemeToggle'
import RoleSelector from './RoleSelector'

const STORAGE_KEY = 'fenix_admin_sidebar_expanded'

function Icon({ children }) {
  return (
    <span className="sidebar-icon" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </span>
  )
}

const ICONS = {
  home: (
    <Icon>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 10v10h14V10" />
      <path d="M10 20v-6h4v6" />
    </Icon>
  ),
  users: (
    <Icon>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="3" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a3 3 0 0 1 0 5.94" />
    </Icon>
  ),
  validation: (
    <Icon>
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </Icon>
  ),
  analytic: (
    <Icon>
      <path d="M4 19V5" />
      <path d="M4 19h16" />
      <path d="M8 17V9" />
      <path d="M12 17v-5" />
      <path d="M16 17V7" />
    </Icon>
  ),
  activity: (
    <Icon>
      <path d="M22 12h-4l-3 8L9 4l-3 8H2" />
    </Icon>
  ),
  calendar: (
    <Icon>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </Icon>
  ),
  mission: (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Icon>
  ),
  building: (
    <Icon>
      <path d="M3 21h18" />
      <path d="M5 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16" />
      <path d="M15 10h4a1 1 0 0 1 1 1v10" />
      <path d="M9 8h1M9 12h1M9 16h1" />
    </Icon>
  ),
  message: (
    <Icon>
      <path d="M4 4h16v12H7l-3 3V4z" />
      <path d="M8 8h8M8 12h5" />
    </Icon>
  ),
  document: (
    <Icon>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M8 13h8M8 17h5" />
    </Icon>
  ),
  support: (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4" />
      <path d="M12 17h.01" />
    </Icon>
  ),
  manual: (
    <Icon>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
    </Icon>
  ),
  stats: (
    <Icon>
      <path d="M18 20V10" />
      <path d="M12 20V4" />
      <path d="M6 20v-6" />
    </Icon>
  ),
  rib: (
    <Icon>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
      <path d="M6 15h4" />
    </Icon>
  ),
  invoice: (
    <Icon>
      <path d="M14 2H6a2 2 0 0 0-2 2v16l4-2 4 2 4-2 4 2V8z" />
      <path d="M14 2v6h6" />
      <path d="M8 13h6M8 17h4" />
    </Icon>
  ),
  security: (
    <Icon>
      <path d="M12 3l8 4v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V7l8-4z" />
      <path d="M9 12l2 2 4-4" />
    </Icon>
  ),
  audit: (
    <Icon>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" />
    </Icon>
  ),
  dispatcher: (
    <Icon>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2" />
    </Icon>
  ),
  expand: (
    <Icon>
      <path d="M9 18l6-6-6-6" />
    </Icon>
  ),
  collapse: (
    <Icon>
      <path d="M15 18l-6-6 6-6" />
    </Icon>
  ),
}

function NavLabel({ children, badge }) {
  return (
    <span className="sidebar-btn-inner">
      <span className="sidebar-label">{children}</span>
      {badge > 0 ? <span className="sidebar-badge">{badge}</span> : null}
    </span>
  )
}

export default function AdminSidebar({ onNavigate, open: openProp, onClose }) {
  const [openInternal, setOpenInternal] = useState(false)
  const [expanded, setExpanded] = useState(() => {
    if (typeof window === 'undefined') return false
    try {
      return localStorage.getItem(STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })
  const [pendingUsers, setPendingUsers] = useState(null)
  const [pendingRibs, setPendingRibs] = useState(null)
  const [supportUnread, setSupportUnread] = useState(null)
  const [pendingDocRequests, setPendingDocRequests] = useState(null)
  const showDisponibilites = process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === '1'
    || process.env.NEXT_PUBLIC_ENABLE_DISPONIBILITES === 'true'
  const router = useRouter()
  const path = router && (router.pathname || router.asPath || '')
  const isActive = (href) => {
    if (!path) return false
    if (href === '/admin') return path === '/admin'
    return path === href || path.startsWith(href)
  }

  const isControlled = openProp !== undefined
  const open = isControlled ? openProp : openInternal
  const close = isControlled ? onClose : () => setOpenInternal(false)

  useLayoutEffect(() => {
    if (typeof document === 'undefined') return
    document.documentElement.classList.toggle('admin-sidebar-expanded', expanded)
    document.documentElement.classList.toggle('admin-sidebar-collapsed', !expanded)
    try {
      localStorage.setItem(STORAGE_KEY, expanded ? '1' : '0')
    } catch { /* ignore */ }
    return () => {
      document.documentElement.classList.remove('admin-sidebar-expanded', 'admin-sidebar-collapsed')
    }
  }, [expanded])

  useEffect(() => {
    if (isControlled) return
    const handler = () => setOpenInternal((v) => !v)
    window.addEventListener('toggle-admin-sidebar', handler)
    return () => window.removeEventListener('toggle-admin-sidebar', handler)
  }, [isControlled])

  useEffect(() => {
    close?.()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path])

  useEffect(() => {
    const CACHE_KEY = 'fenix_admin_sidebar_counts'
    const CACHE_TTL_MS = 45000

    function readCache() {
      try {
        const raw = sessionStorage.getItem(CACHE_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (!parsed?.ts || Date.now() - parsed.ts > CACHE_TTL_MS) return null
        return parsed.data || null
      } catch {
        return null
      }
    }

    function writeCache(data) {
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }))
      } catch { /* ignore */ }
    }

    const cached = readCache()
    if (cached) {
      if (typeof cached.pendingUsers === 'number') setPendingUsers(cached.pendingUsers)
      if (typeof cached.pendingRibs === 'number') setPendingRibs(cached.pendingRibs)
      if (typeof cached.supportUnread === 'number') setSupportUnread(cached.supportUnread)
      if (typeof cached.pendingDocRequests === 'number') setPendingDocRequests(cached.pendingDocRequests)
    }

    let token = null
    try { token = localStorage.getItem('token') } catch { /* ignore */ }
    if (!token) return

    let cancelled = false

    function loadCounts() {
      return Promise.all([
        fetch('/api/admin/users/pending-validation').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/admin/documents/pending').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/admin/support?unread=1').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/admin/document-requests?count=1').then((r) => (r.ok ? r.json() : null)),
      ]).then(([usersData, ribsData, supportData, docReqData]) => {
        if (cancelled) return
        let usersCount = cached?.pendingUsers ?? null
        let ribsCount = cached?.pendingRibs ?? null
        let supportCount = cached?.supportUnread ?? null
        let docReqCount = cached?.pendingDocRequests ?? null

        if (usersData) {
          usersCount = (usersData.items || []).filter((u) =>
            u.onboarding_status === 'pending_validation' && u.telephone?.trim()
          ).length
          setPendingUsers(usersCount)
        }
        if (ribsData) {
          ribsCount = (ribsData.documents || []).length
          setPendingRibs(ribsCount)
        }
        if (supportData) {
          supportCount = supportData.count
          setSupportUnread(supportCount)
        }
        if (docReqData && typeof docReqData.count === 'number') {
          docReqCount = docReqData.count
          setPendingDocRequests(docReqCount)
        }

        writeCache({
          pendingUsers: usersCount,
          pendingRibs: ribsCount,
          supportUnread: supportCount,
          pendingDocRequests: docReqCount,
        })
      }).catch(() => {})
    }

    loadCounts()
    const timer = setInterval(loadCounts, 45000)
    const onDocReq = () => loadCounts()
    window.addEventListener('fenix-document-requests-changed', onDocReq)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener('fenix-document-requests-changed', onDocReq)
    }
  }, [])

  function go(name) {
    onNavigate && onNavigate(name)
  }

  const asideClass = [
    'admin-sidebar',
    open ? 'open' : '',
    expanded ? 'expanded' : 'collapsed',
  ].filter(Boolean).join(' ')

  return (
    <>
      {open && <div className="sidebar-overlay" onClick={() => close?.()} />}
      <aside className={asideClass} role="navigation" aria-label="Admin navigation">
        <nav>
          <div className="sidebar-desktop-toggle">
            <button
              type="button"
              className="sidebar-toggle-btn"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? 'Réduire le menu' : 'Élargir le menu'}
              aria-label={expanded ? 'Réduire le menu' : 'Élargir le menu'}
              aria-expanded={expanded}
            >
              {expanded ? ICONS.collapse : ICONS.expand}
              <span className="sidebar-label">{expanded ? 'Réduire' : 'Menu'}</span>
            </button>
          </div>

          <div className="sidebar-mobile-tools">
            <RoleSelector />
          </div>

          <ul className="sidebar-list">
            <li>
              <Link href="/admin" className={`sidebar-btn ${isActive('/admin') ? 'active' : ''}`} title="Accueil" onClick={() => go('dashboard')}>
                {ICONS.home}
                <NavLabel>Accueil</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/users" className={`sidebar-btn ${isActive('/admin/users') ? 'active' : ''}`} title="Utilisateurs" onClick={() => go('users')}>
                {ICONS.users}
                <NavLabel>Utilisateurs</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/validation" className={`sidebar-btn ${isActive('/admin/validation') ? 'active' : ''}`} title="Validation utilisateurs" onClick={() => go('validation')}>
                {ICONS.validation}
                <NavLabel badge={pendingUsers}>Validation utilisateurs</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/analytics" className={`sidebar-btn ${isActive('/admin/analytics') ? 'active' : ''}`} title="Analytique" onClick={() => go('analytics')}>
                {ICONS.analytic}
                <NavLabel>Analytique</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/activities" className={`sidebar-btn ${isActive('/admin/activities') ? 'active' : ''}`} title="Activité" onClick={() => go('activities')}>
                {ICONS.activity}
                <NavLabel>Activité</NavLabel>
              </Link>
            </li>
            {showDisponibilites && (
              <li>
                <Link href="/admin/disponibilites" className={`sidebar-btn ${isActive('/admin/disponibilites') ? 'active' : ''}`} title="Disponibilités" onClick={() => go('disponibilites')}>
                  {ICONS.calendar}
                  <NavLabel>Disponibilités</NavLabel>
                </Link>
              </li>
            )}
            {showDisponibilites && (
              <li className="sidebar-group">
                <Link
                  href="/admin/missions/create"
                  className={`sidebar-btn ${isActive('/admin/missions') ? 'active' : ''}`}
                  title="Missions"
                  onClick={() => go('missions-create')}
                >
                  {ICONS.mission}
                  <NavLabel>Missions</NavLabel>
                </Link>
                <ul className="sidebar-sublist">
                  <li>
                    <Link
                      href="/admin/missions/create"
                      className={`sidebar-btn sidebar-subbtn ${path === '/admin/missions/create' ? 'active' : ''}`}
                      onClick={() => go('missions-create')}
                    >
                      Créer une mission
                    </Link>
                  </li>
                </ul>
              </li>
            )}
            {showDisponibilites && (
              <li>
                <Link href="/admin/etablissement" className={`sidebar-btn ${isActive('/admin/etablissement') ? 'active' : ''}`} title="Mon établissement" onClick={() => go('etablissement')}>
                  {ICONS.building}
                  <NavLabel>Mon établissement</NavLabel>
                </Link>
              </li>
            )}
            <li>
              <Link href="/admin/send-message" className={`sidebar-btn ${isActive('/admin/send-message') ? 'active' : ''}`} title="Envoyer un message" onClick={() => go('send-message')}>
                {ICONS.message}
                <NavLabel>Envoyer un message</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/creer-document" className={`sidebar-btn ${isActive('/admin/creer-document') ? 'active' : ''}`} title="Créer document" onClick={() => go('creer-document')}>
                {ICONS.document}
                <NavLabel badge={pendingDocRequests}>Créer document</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/support" className={`sidebar-btn ${isActive('/admin/support') ? 'active' : ''}`} title="Support" onClick={() => go('support')}>
                {ICONS.support}
                <NavLabel badge={supportUnread}>Support</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/manual-entry" className={`sidebar-btn ${isActive('/admin/manual-entry') ? 'active' : ''}`} title="Encodage Manuel" onClick={() => go('manual-entry')}>
                {ICONS.manual}
                <NavLabel>Encodage Manuel</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/statistics" className={`sidebar-btn ${isActive('/admin/statistics') ? 'active' : ''}`} title="Statistiques" onClick={() => go('statistics')}>
                {ICONS.stats}
                <NavLabel>Statistiques</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/rib-validation" className={`sidebar-btn ${isActive('/admin/rib-validation') ? 'active' : ''}`} title="Validation des RIB" onClick={() => go('rib-validation')}>
                {ICONS.rib}
                <NavLabel badge={pendingRibs}>Validation des RIB</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/facturation" className={`sidebar-btn ${isActive('/admin/facturation') ? 'active' : ''}`} title="Facturation" onClick={() => go('facturation')}>
                {ICONS.invoice}
                <NavLabel>Facturation</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/security" className={`sidebar-btn ${isActive('/admin/security') ? 'active' : ''}`} title="Sécurité" onClick={() => go('security')}>
                {ICONS.security}
                <NavLabel>Sécurité</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/dispatcheurs" className={`sidebar-btn ${isActive('/admin/dispatcheurs') ? 'active' : ''}`} title="Surveillance dispatcheurs" onClick={() => go('dispatcheurs')}>
                {ICONS.dispatcher}
                <NavLabel>Dispatcheurs</NavLabel>
              </Link>
            </li>
            <li>
              <Link href="/admin/audit" className={`sidebar-btn ${isActive('/admin/audit') ? 'active' : ''}`} title="Audit" onClick={() => go('audit')}>
                {ICONS.audit}
                <NavLabel>Audit</NavLabel>
              </Link>
            </li>
          </ul>
          <ThemeToggle variant="row" />
        </nav>
      </aside>
    </>
  )
}
