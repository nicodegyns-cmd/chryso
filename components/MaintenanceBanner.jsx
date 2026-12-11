const DEFAULT_MESSAGE =
  'Maintenance prévue le dimanche 12/06. Le site pourra être momentanément indisponible ce jour-là.'

export default function MaintenanceBanner() {
  const flag = process.env.NEXT_PUBLIC_MAINTENANCE_BANNER
  if (flag !== '1' && flag !== 'true') return null

  const message =
    process.env.NEXT_PUBLIC_MAINTENANCE_BANNER_TEXT || DEFAULT_MESSAGE

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        width: '100%',
        background: 'linear-gradient(90deg, #b45309 0%, #d97706 100%)',
        color: '#fffbeb',
        padding: '10px 16px',
        textAlign: 'center',
        fontSize: 14,
        fontWeight: 600,
        lineHeight: 1.45,
        boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
        position: 'relative',
        zIndex: 9999,
      }}
    >
      <span style={{ marginRight: 8 }} aria-hidden="true">⚠️</span>
      {message}
    </div>
  )
}
