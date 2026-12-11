export const SUPPORT_CATEGORIES = [
  { id: 'general', label: 'Général' },
  { id: 'saisie_heures', label: 'Saisie heures (encodage manuel)' },
  { id: 'facturation', label: 'Facturation' },
  { id: 'documents', label: 'Documents' },
  { id: 'technique', label: 'Technique' },
  { id: 'autre', label: 'Autre' },
]

export function categoryLabel(id) {
  return SUPPORT_CATEGORIES.find(c => c.id === id)?.label || id
}

export const SUPPORT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
export const SUPPORT_IMAGE_MAX_BYTES = 5 * 1024 * 1024
