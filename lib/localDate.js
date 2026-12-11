/**
 * Format a Date as YYYY-MM-DD in the local timezone.
 * Do NOT use Date#toISOString().slice(0,10) for calendar filters:
 * in UTC+1/+2 that shifts the last day of the month (e.g. 31 → 30).
 */
export function toLocalISODate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Normalize DB/API date values to YYYY-MM-DD for string comparison. */
export function dateKey(value) {
  if (!value) return ''
  if (value instanceof Date) return toLocalISODate(value)
  const s = String(value)
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const parsed = new Date(s)
  return Number.isNaN(parsed.getTime()) ? s.slice(0, 10) : toLocalISODate(parsed)
}

/**
 * Date de service « garde du jour ».
 * Entre 00:00 et 07:59, on reste sur la veille (garde nuit 20h–08h en cours).
 */
export function currentGardeDate(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now)
  if (Number.isNaN(d.getTime())) return toLocalISODate()
  if (d.getHours() < 8) {
    return toLocalISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1))
  }
  return toLocalISODate(d)
}

function shiftLocalIso(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number)
  return toLocalISODate(new Date(y, m - 1, d + days))
}

const DISPATCHER_DAY_RADIUS = 7

/** Aujourd’hui, et 7 jours avant / après (dates calendaires). */
export function dispatcherDayWindow(now = new Date()) {
  const today = toLocalISODate(now)
  return {
    today,
    min: shiftLocalIso(today, -DISPATCHER_DAY_RADIUS),
    max: shiftLocalIso(today, DISPATCHER_DAY_RADIUS),
  }
}

export function isDispatcherAllowedDate(iso, now = new Date()) {
  const { min, max } = dispatcherDayWindow(now)
  return Boolean(iso) && iso >= min && iso <= max
}

export function clampDispatcherDate(iso, now = new Date()) {
  if (isDispatcherAllowedDate(iso, now)) return iso
  const garde = currentGardeDate(now)
  if (isDispatcherAllowedDate(garde, now)) return garde
  return toLocalISODate(now)
}
