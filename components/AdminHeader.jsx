import Link from 'next/link'
import LogoutButton from './LogoutButton'
import RoleSelector from './RoleSelector'
import ThemeToggle from './ThemeToggle'

function ProfileIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5 19.5c1.8-3.2 4.2-4.8 7-4.8s5.2 1.6 7 4.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export default function AdminHeader({ logoSrc, onToggleSidebar }) {
  return (
    <div className="admin-topbar">
      <div className="admin-topbar-inner">
        <div className="admin-topbar-left">
          <button
            className="hamburger-btn"
            aria-label="Ouvrir le menu"
            onClick={() => {
              onToggleSidebar?.()
              if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('toggle-admin-sidebar'))
            }}
          >
            <svg className="hamburger-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <img src={logoSrc || '/assets/logo.png'} alt="logo" className="admin-topbar-logo" />
        </div>

        <div className="admin-topbar-right">
          <ThemeToggle variant="icon" />
          <div className="role-selector-compact">
            <RoleSelector />
          </div>
          <Link href="/profile" className="top-btn profile-btn" aria-label="Profil" title="Profil">
            <span className="profile-btn-icon"><ProfileIcon /></span>
            <span className="profile-btn-label">Profil</span>
          </Link>
          <LogoutButton small={true} />
        </div>
      </div>
    </div>
  )
}
