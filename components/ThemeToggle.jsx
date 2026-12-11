import { useEffect, useState } from 'react'
import { applyTheme, getStoredTheme, toggleTheme } from '../lib/theme'

/**
 * Bouton clair/sombre — grand touch target pour mobile.
 * variant: 'icon' (header) | 'row' (sidebar / login)
 */
export default function ThemeToggle({ variant = 'icon', className = '' }) {
  const [theme, setTheme] = useState('light')

  useEffect(() => {
    const initial = getStoredTheme()
    applyTheme(initial)
    setTheme(initial)
    function onChange(e) {
      setTheme(e?.detail?.theme || getStoredTheme())
    }
    window.addEventListener('fenix-theme-change', onChange)
    return () => window.removeEventListener('fenix-theme-change', onChange)
  }, [])

  function onClick() {
    setTheme(toggleTheme())
  }

  const isDark = theme === 'dark'
  const label = isDark ? 'Mode clair' : 'Mode sombre'
  const icon = isDark ? '☀️' : '🌙'

  if (variant === 'row') {
    return (
      <button
        type="button"
        className={`theme-toggle theme-toggle-row ${className}`.trim()}
        onClick={onClick}
        aria-label={label}
        title={label}
      >
        <span aria-hidden="true">{icon}</span>
        <span>{label}</span>
      </button>
    )
  }

  return (
    <button
      type="button"
      className={`theme-toggle theme-toggle-icon ${className}`.trim()}
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      <span aria-hidden="true">{icon}</span>
    </button>
  )
}
