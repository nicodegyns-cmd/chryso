export const THEME_KEY = 'fenix_theme'

export function getStoredTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY)
    if (t === 'dark' || t === 'light') return t
  } catch { /* ignore */ }
  return 'light'
}

export function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light'
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', next)
    try {
      document.documentElement.style.colorScheme = next
    } catch { /* ignore */ }
  }
  try {
    localStorage.setItem(THEME_KEY, next)
  } catch { /* ignore */ }
  try {
    window.dispatchEvent(new CustomEvent('fenix-theme-change', { detail: { theme: next } }))
  } catch { /* ignore */ }
  return next
}

export function toggleTheme() {
  const current = typeof document !== 'undefined'
    ? document.documentElement.getAttribute('data-theme')
    : getStoredTheme()
  return applyTheme(current === 'dark' ? 'light' : 'dark')
}
