/**
 * Répartit heures garde / sortie / supplémentaire quand la sortie
 * dépasse la durée eBrigade (même logique que l'encodage manuel).
 *
 * Exemple : durée 3h, sortie saisie 5h → garde 0, sortie 3, sup 2.
 */
function splitGardeSortieHours(durationHours, rawSortieHours) {
  const duration = Number(durationHours)
  const sortieRaw = Number(rawSortieHours)
  if (!Number.isFinite(duration) || duration <= 0) return null
  if (!Number.isFinite(sortieRaw)) return null

  const sortie = Math.min(sortieRaw, duration)
  const garde = Math.max(0, Math.round((duration - sortie) * 100) / 100)
  const overtime = sortieRaw > duration
    ? Math.round((sortieRaw - duration) * 100) / 100
    : 0

  return {
    garde_hours: garde,
    sortie_hours: Math.round(sortie * 100) / 100,
    overtime_hours: overtime,
  }
}

/**
 * Corrige un breakdown déjà calculé (ex. garde négative ou sortie > durée).
 */
function normalizeGardeSortieBreakdown({
  durationHours,
  garde_hours = 0,
  sortie_hours = 0,
  overtime_hours = 0,
  hours_actual = 0,
} = {}) {
  const duration = Number(durationHours) || 0
  const garde = Number(garde_hours) || 0
  const sortie = Number(sortie_hours) || 0
  const overtime = Number(overtime_hours) || 0
  const actual = Number(hours_actual) || 0

  if (duration > 0 && (sortie > duration || garde < 0)) {
    const split = splitGardeSortieHours(duration, sortie)
    if (split) {
      return {
        garde_hours: split.garde_hours,
        sortie_hours: split.sortie_hours,
        // Ne pas additionner si le client a déjà mis l'excédent en overtime
        overtime_hours: Math.max(Math.max(0, overtime), split.overtime_hours),
        hours_actual: actual,
      }
    }
  }

  if (duration > 0 && garde === 0 && sortie === 0 && actual > duration) {
    return {
      garde_hours: 0,
      sortie_hours: 0,
      overtime_hours: Math.round((actual - duration) * 100) / 100,
      hours_actual: duration,
    }
  }

  return {
    garde_hours: Math.max(0, garde),
    sortie_hours: Math.max(0, sortie),
    overtime_hours: Math.max(0, overtime),
    hours_actual: actual,
  }
}

module.exports = {
  splitGardeSortieHours,
  normalizeGardeSortieBreakdown,
}
