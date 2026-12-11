/** Liste fixe des activités (phase locale — liaison BDD à venir en prod) */
const DISPONIBILITE_ACTIVITIES = [
  'IMA',
  'Ambulance',
  'APS',
  'RMP',
  'Renfort Hopitaux',
]

function isValidDisponibiliteActivity(label) {
  return DISPONIBILITE_ACTIVITIES.includes(String(label || '').trim())
}

function isAmbulanceActivity(label) {
  return String(label || '').trim() === 'Ambulance'
}

function emptyAmbulanceSlot() {
  return { title: '', start_time: '08:00', end_time: '20:00', infi_needed: 1, med_needed: 1 }
}

const DEFAULT_TIME_SLOTS = [
  { key: 'matin', label: 'Matin', start_time: '08:00', end_time: '12:00' },
  { key: 'aprem', label: 'Après-midi', start_time: '12:00', end_time: '18:00' },
  { key: 'soir', label: 'Soir', start_time: '18:00', end_time: '22:00' },
]

/** Rôles pouvant déclarer des disponibilités sur un créneau */
const DISPONIBILITE_SLOT_ROLES = [
  { value: 'INFI', label: 'Infirmier·ère' },
  { value: 'MED', label: 'Médecin' },
]

const DEFAULT_SLOT_ALLOWED_ROLES = ['INFI', 'MED']

const ACTIVITY_TIME_SLOTS = {
  Ambulance: [
    { key: '08-14', label: '08h – 14h', start_time: '08:00', end_time: '14:00' },
    { key: '14-20', label: '14h – 20h', start_time: '14:00', end_time: '20:00' },
    { key: '20-08', label: '20h – 08h', start_time: '20:00', end_time: '08:00' },
  ],
  IMA: [
    { key: 'jour', label: 'Journée', start_time: '08:00', end_time: '18:00' },
    { key: 'nuit', label: 'Nuit', start_time: '18:00', end_time: '08:00' },
  ],
}

function getTimeSlotsForActivity(label) {
  const slots = ACTIVITY_TIME_SLOTS[label] || DEFAULT_TIME_SLOTS
  return slots.map(s => ({
    ...s,
    allowed_roles: [...DEFAULT_SLOT_ALLOWED_ROLES],
  }))
}

function normalizeDisponibiliteRole(role) {
  const r = String(role || '').toUpperCase()
  if (r.includes('INFI') || r.includes('INFIRM')) return 'INFI'
  if (r.includes('MED') || r.includes('MÉDEC') || r.includes('MEDEC')) return 'MED'
  return null
}

function filterTimeSlotsForRole(slots, userRole) {
  const userNorm = normalizeDisponibiliteRole(userRole)
  if (!userNorm) return slots || []
  return (slots || []).filter(slot => {
    const allowed = slot.allowed_roles?.length ? slot.allowed_roles : DEFAULT_SLOT_ALLOWED_ROLES
    return allowed.includes(userNorm)
  })
}

module.exports = {
  DISPONIBILITE_ACTIVITIES,
  DISPONIBILITE_SLOT_ROLES,
  DEFAULT_SLOT_ALLOWED_ROLES,
  isValidDisponibiliteActivity,
  isAmbulanceActivity,
  emptyAmbulanceSlot,
  getTimeSlotsForActivity,
  normalizeDisponibiliteRole,
  filterTimeSlotsForRole,
  DEFAULT_TIME_SLOTS,
  ACTIVITY_TIME_SLOTS,
}
