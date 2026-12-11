import React, { useEffect, useRef, useState } from 'react'
import MissionLocationMap from './MissionLocationMap'

export default function MissionLocationPicker({ value, lat, lon, onChange, placeholder, hint, mapLabel, showMap = true }) {
  const [query, setQuery] = useState(value || '')
  const [suggestions, setSuggestions] = useState([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const debounceRef = useRef(null)
  const wrapRef = useRef(null)

  useEffect(() => {
    setQuery(value || '')
  }, [value])

  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    const q = query.trim()
    if (q.length < 3) {
      setSuggestions([])
      setLoading(false)
      return
    }

    debounceRef.current = setTimeout(async () => {
      setLoading(true)
      try {
        const r = await fetch(`/api/geocode/search?q=${encodeURIComponent(q)}`)
        const data = await r.json()
        setSuggestions(data.items || [])
        setOpen(true)
      } catch (e) {
        console.error(e)
        setSuggestions([])
      } finally {
        setLoading(false)
      }
    }, 450)

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [query])

  function handleInputChange(e) {
    const next = e.target.value
    setQuery(next)
    onChange({ address: next, lat: null, lon: null })
  }

  function selectSuggestion(item) {
    setQuery(item.display_name)
    onChange({
      address: item.display_name,
      lat: item.lat,
      lon: item.lon,
    })
    setSuggestions([])
    setOpen(false)
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <input
        value={query}
        onChange={handleInputChange}
        onFocus={() => suggestions.length > 0 && setOpen(true)}
        placeholder={placeholder || 'Rechercher une adresse (OpenStreetMap)…'}
        autoComplete="off"
        style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #d1d5db' }}
      />
      <div className="small-muted" style={{ marginTop: 4, fontSize: 11 }}>
        {hint || 'Saisissez au moins 3 caractères et sélectionnez une adresse dans la liste.'}
      </div>

      {loading && (
        <div className="small-muted" style={{ marginTop: 6, fontSize: 12 }}>Recherche…</div>
      )}

      {open && suggestions.length > 0 && (
        <ul style={{
          listStyle: 'none',
          margin: '6px 0 0',
          padding: 0,
          border: '1px solid #d1d5db',
          borderRadius: 8,
          background:'var(--card)',
          maxHeight: 220,
          overflowY: 'auto',
          boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
          position: 'absolute',
          left: 0,
          right: 0,
          zIndex: 20,
        }}>
          {suggestions.map((item, i) => (
            <li key={`${item.lat}-${item.lon}-${i}`}>
              <button
                type="button"
                onClick={() => selectSuggestion(item)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '10px 12px',
                  border: 'none',
                  borderBottom: i < suggestions.length - 1 ? '1px solid #f3f4f6' : 'none',
                  background:'var(--card)',
                  cursor: 'pointer',
                  fontSize: 13,
                  lineHeight: 1.4,
                }}
                onMouseEnter={e => { e.currentTarget.style.background = '#f0fdf4' }}
                onMouseLeave={e => { e.currentTarget.style.background = '#fff' }}
              >
                {item.display_name}
              </button>
            </li>
          ))}
        </ul>
      )}

      {showMap && lat != null && lon != null && (
        <MissionLocationMap lat={lat} lon={lon} label={mapLabel || 'Aperçu de la carte'} />
      )}
    </div>
  )
}
