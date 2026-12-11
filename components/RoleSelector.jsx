import React, { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/router'

const ROLE_LABELS = {
  INFI: 'Infirmier·ère',
  MED: 'Médecin',
  admin: 'Administrateur',
  comptabilite: 'Comptabilité',
  moderator: 'Modérateur',
  pharmacien: 'Pharmacien',
  dispatcheur: 'Dispatcheur',
  user: 'Utilisateur'
}

function canonicalizeRole(r) {
  if (!r) return null
  const low = r.toString().toLowerCase().trim()
  if (low.includes('infi') || low.includes('infirm')) return 'INFI'
  if (low.includes('dispatch')) return 'dispatcheur'
  if (low.includes('moder') || low.includes('modér')) return 'moderator'
  if (low.includes('med') || low.includes('médec')) return 'MED'
  if (low === 'admin') return 'admin'
  if (low === 'comptabilite' || low.includes('comptab')) return 'comptabilite'
  if (low === 'pharmacien' || low.includes('pharmac')) return 'pharmacien'
  if (low === 'user') return 'user'
  return r
}

function parseRoleList(value) {
  if (!value) return []
  if (Array.isArray(value)) return value
  try {
    const parsed = JSON.parse(value)
    if (Array.isArray(parsed)) return parsed
  } catch (_) {}
  return String(value).split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
}

export default function RoleSelector() {
  const [open, setOpen] = useState(false)
  const [roles, setRoles] = useState([])
  const [current, setCurrent] = useState(null)
  const router = useRouter()
  const ref = useRef()

  function applyRoles(list) {
    const normalized = Array.from(new Set((list || []).map(canonicalizeRole).filter(Boolean)))
    if (!normalized.length) return
    setRoles(normalized)
    try { localStorage.setItem('roles', JSON.stringify(normalized)) } catch (_) {}
    const prev = localStorage.getItem('role')
    const active = normalized.includes(prev) ? prev : (prev || normalized[0])
    if (!localStorage.getItem('role')) {
      localStorage.setItem('role', normalized[0])
    }
    setCurrent(localStorage.getItem('role') || active)
  }

  useEffect(() => {
    const raw = typeof window !== 'undefined' ? localStorage.getItem('roles') : null
    const fromStorage = parseRoleList(raw)
    if (fromStorage.length) applyRoles(fromStorage)
    else {
      const single = typeof window !== 'undefined' ? localStorage.getItem('role') : null
      if (single) applyRoles(parseRoleList(single))
    }

    fetch('/api/user/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const roleStr = data?.user?.role
        if (!roleStr) return
        const fromApi = parseRoleList(roleStr)
        const stored = parseRoleList(localStorage.getItem('roles'))
        applyRoles([...stored, ...fromApi])
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    function onDoc(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('click', onDoc)
    return () => document.removeEventListener('click', onDoc)
  }, [])

  function selectRole(r) {
    if (!r) return
    localStorage.setItem('role', r)
    setCurrent(r)
    setOpen(false)
    // Emit custom event so hooks/pages can react to role change
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('localStorageChanged', { detail: { key: 'role', value: r } }))
    }
    // Delay slightly to ensure localStorage is synced, then navigate to appropriate page
    setTimeout(() => {
      if (r === 'admin') router.push('/admin')
      else if (r === 'comptabilite') router.push('/comptabilite')
      else if (r === 'moderator') router.push('/moderator')
      else if (r === 'pharmacien') router.push('/pharmacien')
      else if (r === 'dispatcheur') router.push('/dispatcheur')
      else router.push('/')
    }, 100)
  }

  if (!roles || roles.length === 0) return null

  return (
    <div style={{position: 'relative'}} ref={ref} className="role-selector-root">
      <button className="top-btn role-selector-btn" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-haspopup="listbox" title={ROLE_LABELS[current] || current || 'Rôle'}>
        <span className="role-selector-label">{ROLE_LABELS[current] || current || 'Rôle'}</span>
        <span className="role-selector-chevron" aria-hidden="true"> ▾</span>
      </button>
      {open && (
        <div role="listbox" aria-label="Sélection du rôle" style={{position:'absolute',right:0,top:40,background:'var(--card)',color:'var(--text)',border:'1px solid var(--border-strong)',boxShadow:'var(--shadow)',borderRadius:8,zIndex:1200,maxWidth:'min(90vw,280px)'}}>
          {roles.map(r => (
            <div key={r} role="option" onClick={() => selectRole(r)} style={{padding:'10px 14px',cursor:'pointer',whiteSpace:'nowrap'}}>
              <strong style={{marginRight:8}}>{ROLE_LABELS[r] || r}</strong>
              <span style={{color:'var(--muted)',fontSize:13}}>{r}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
