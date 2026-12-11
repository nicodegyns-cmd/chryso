import React, { useEffect, useState } from 'react'

export default function DispatcherRgpdNotice({ always = false }) {
  const [show, setShow] = useState(always)

  useEffect(() => {
    if (always) {
      setShow(true)
      return
    }
    try {
      setShow(localStorage.getItem('role') === 'dispatcheur')
    } catch {
      setShow(false)
    }
  }, [always])

  if (!show) return null

  return (
    <p
      style={{
        margin: '36px 0 8px',
        padding: 0,
        fontSize: 14,
        lineHeight: 1.55,
        color: '#64748b',
        fontStyle: 'italic',
        textAlign: 'center',
        maxWidth: 760,
        marginLeft: 'auto',
        marginRight: 'auto',
      }}
    >
      Toute copie, reproduction, extraction ou exportation de ces données est strictement interdite.
      <br />
      Leur utilisation est exclusivement limitée aux finalités prévues dans le cadre de l’activité, conformément au RGPD.
    </p>
  )
}
