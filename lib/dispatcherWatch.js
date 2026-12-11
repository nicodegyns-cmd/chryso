const CLIENT_ACTIONS = new Set([
  'session_start',
  'session_end',
  'heartbeat',
  'tab_hidden',
  'tab_visible',
  'open_addresses',
  'copy',
  'print',
  'click_phone',
  'click_maps',
])

function isDispatcherClient() {
  try {
    const active = String(localStorage.getItem('role') || '')
    if (active.toLowerCase().includes('dispatch')) return true
    const raw = localStorage.getItem('roles')
    if (!raw) return false
    let list = []
    try {
      const parsed = JSON.parse(raw)
      list = Array.isArray(parsed) ? parsed : String(parsed).split(/[,;]/)
    } catch {
      list = String(raw).split(/[,;]/)
    }
    return list.some((r) => String(r || '').toLowerCase().includes('dispatch'))
  } catch {
    return false
  }
}

export function reportDispatcherActivity(action, details) {
  try {
    if (typeof window === 'undefined') return
    if (!CLIENT_ACTIONS.has(action)) return
    if (!isDispatcherClient()) return
    const body = JSON.stringify({ action, details: details || {} })
    fetch('/api/user/dispatcher-activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* ignore */
  }
}
