import React, { useEffect, useState, useImperativeHandle, forwardRef } from 'react'

const ActivitiesCards = forwardRef(function ActivitiesCards({ email, ebrigade_id, onEditActivity }, ref) {
  const [activities, setActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Expose refetch function through ref so parent can call it directly
  useImperativeHandle(ref, () => ({
    refetch: async () => {
      if (!email) return
      console.log('[ActivitiesCards] refetch() called via ref')
      
      setLoading(true)
      const timestamp = Date.now()
      try {
        const res = await fetch(`/api/activities?email=${encodeURIComponent(email)}&t=${timestamp}`, {
          cache: 'no-store'
        })
        if (!res.ok) throw new Error(`Échec: ${res.status}`)
        const d = await res.json()
        console.log('[ActivitiesCards] Refetched:', d.activities?.length || 0, 'activities')
        setActivities(d.activities || [])
        setError(null)
      } catch (e) {
        console.error('[ActivitiesCards] Refetch error:', e)
        setError(e.message || 'Erreur')
      } finally {
        setLoading(false)
      }
    }
  }))

  useEffect(() => {
    if (!email) { 
      console.log('[ActivitiesCards] No email, clearing')
      setActivities([]); 
      setLoading(false); 
      return 
    }
    
    console.log('[ActivitiesCards] Fetching with email:', email, 'ebrigade_id:', ebrigade_id)
    setLoading(true)
    setError(null)
    setActivities([])  // Clear old activities IMMEDIATELY
    
    // Force fresh fetch - no caching
    const timestamp = Date.now()
    fetch(`/api/activities?email=${encodeURIComponent(email)}&t=${timestamp}`, {
      cache: 'no-store'
    })
      .then(r => { if (!r.ok) throw new Error(`Échec: ${r.status}`); return r.json() })
      .then(d => {
        console.log('[ActivitiesCards] Received:', d.activities?.length || 0, 'activities')
        setActivities(d.activities || [])
      })
      .catch(e => {
        console.error('[ActivitiesCards] Error:', e)
        setError(e.message || 'Erreur')
      })
      .finally(() => setLoading(false))
  }, [email, ebrigade_id])

  if (loading) return (
    <div className="card" style={{display:'flex',flexDirection:'column',gap:8}}>
      <h3>Activités disponibles</h3>
      <div className="small-muted">Chargement…</div>
    </div>
  )

  if (error) return (
    <div className="card" style={{display:'flex',flexDirection:'column',gap:8}}>
      <h3>Activités disponibles</h3>
      <div className="small-muted">Erreur: {error}</div>
    </div>
  )

  return (
    <div className="card" style={{display:'flex',flexDirection:'column',gap:12}}>
      <div>
        <h3 style={{margin:'0 0 4px 0'}}>Activités disponibles</h3>
        <div className="small-muted">Cliquez sur une carte pour déclarer vos heures</div>
      </div>

      {activities.length === 0 ? (
        <div className="small-muted">Aucune activité disponible pour le moment.</div>
      ) : (
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill, minmax(280px, 1fr))',gap:12}}>
          {activities
            .sort((a, b) => {
              // Sort by date (newest first)
              const dateA = a.date ? new Date(a.date).getTime() : 0
              const dateB = b.date ? new Date(b.date).getTime() : 0
              return dateB - dateA
            })
            .map((activity) => {
            const today = new Date(); today.setHours(0, 0, 0, 0)
            const actDate = activity.date ? new Date(activity.date) : null
            if (actDate) actDate.setHours(0, 0, 0, 0)
            const isFuture = actDate && actDate > today
            return (
            <div
              key={activity.id}
              onClick={() => !isFuture && onEditActivity && onEditActivity({ ...activity, isActivity: true })}
              style={{
                background: isFuture ? '#f9fafb' : '#fff',
                border: `2px solid ${isFuture ? '#e5e7eb' : '#e5e7eb'}`,
                borderRadius:12,
                padding:16,
                cursor: isFuture ? 'not-allowed' : 'pointer',
                transition:'all 0.3s ease',
                display:'flex',
                flexDirection:'column',
                gap:12,
                boxShadow:'0 1px 3px rgba(0,0,0,0.1)',
                opacity: isFuture ? 0.6 : 1
              }}
              onMouseEnter={(e) => {
                if (isFuture) return
                e.currentTarget.style.borderColor = '#0366d6'
                e.currentTarget.style.boxShadow = '0 10px 25px rgba(3, 102, 214, 0.15)'
                e.currentTarget.style.transform = 'translateY(-4px)'
              }}
              onMouseLeave={(e) => {
                if (isFuture) return
                e.currentTarget.style.borderColor = '#e5e7eb'
                e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)'
                e.currentTarget.style.transform = 'translateY(0)'
              }}
            >
              {/* Header: Date et Type */}
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'start'}}>
                <div>
                  <div style={{fontSize:14,color:'#6b7280',fontWeight:600}}>DATE</div>
                  <div style={{fontSize:18,fontWeight:700,color:'var(--text)'}}>
                    {activity.date ? new Date(activity.date).toLocaleDateString('fr-FR', {weekday:'short', month:'short', day:'numeric'}) : '—'}
                  </div>
                </div>
                <div style={{textAlign:'right'}}>
                  <div style={{fontSize:12,color:'#6b7280',fontWeight:600}}>TYPE</div>
                  <div style={{fontSize:13,fontWeight:600,color:'#0366d6',background:'#eff6ff',padding:'4px 8px',borderRadius:6,whiteSpace:'nowrap'}}>
                    {activity.pay_type || '—'}
                  </div>
                </div>
              </div>

              {/* Analytique et Code */}
              <div>
                <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:4}}>ANALYTIQUE</div>
                <div style={{fontSize:14,fontWeight:600,color:'var(--text)'}}>
                  {activity.analytic_name || activity.analytic_code || '—'}
                </div>
                {activity.analytic_code && activity.analytic_code !== activity.analytic_name && (
                  <div style={{fontSize:12,color:'#9ca3af'}}>{activity.analytic_code}</div>
                )}
              </div>

              {/* Rémunérations */}
              {(activity.remuneration_infi || activity.remuneration_med) && (
                <div style={{padding:12,background:'#f0fdf4',borderRadius:8,border:'1px solid #bbf7d0'}}>
                  <div style={{fontSize:11,color:'#15803d',fontWeight:600,marginBottom:6}}>💰 TAUX HORAIRES</div>
                  <div style={{display:'flex',gap:12}}>
                    {activity.remuneration_infi && (
                      <div>
                        <div style={{fontSize:11,color:'#6b7280'}}>Infirmier</div>
                        <div style={{fontSize:13,fontWeight:700,color:'#15803d'}}>{activity.remuneration_infi}€/h</div>
                      </div>
                    )}
                    {activity.remuneration_med && (
                      <div>
                        <div style={{fontSize:11,color:'#6b7280'}}>Médecin</div>
                        <div style={{fontSize:13,fontWeight:700,color:'#15803d'}}>{activity.remuneration_med}€/h</div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* CTA Button */}
              <button
                disabled={isFuture}
                style={{
                  width:'100%',
                  padding:'10px 16px',
                  background: isFuture ? '#9ca3af' : '#0366d6',
                  color:'#fff',
                  border:'none',
                  borderRadius:8,
                  fontWeight:600,
                  fontSize:14,
                  cursor: isFuture ? 'not-allowed' : 'pointer',
                  transition:'background 0.2s',
                  marginTop:'auto'
                }}
                onMouseEnter={(e) => { if (!isFuture) e.target.style.background = '#0260c8' }}
                onMouseLeave={(e) => { if (!isFuture) e.target.style.background = '#0366d6' }}
              >
                {isFuture
                  ? `⏳ Disponible le ${actDate.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`
                  : '✏️ Déclarer mes heures'
                }
              </button>
            </div>
          )})}  
        </div>
      )}
    </div>
  )
})

export default ActivitiesCards
