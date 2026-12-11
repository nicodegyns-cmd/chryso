import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import MissionLocationPicker from './MissionLocationPicker'

const EMPTY_FORM = {
  name: '',
  address: '',
  lat: null,
  lon: null,
  is_default: false,
}

export default function EtablissementPanel() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)

  async function fetchItems() {
    setLoading(true)
    try {
      const r = await fetch('/api/admin/etablissement/departure-points')
      if (!r.ok) throw new Error('fetch failed')
      const data = await r.json()
      setItems(data.items || [])
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchItems() }, [])

  function openCreate() {
    setEditingId(null)
    setForm(EMPTY_FORM)
    setShowForm(true)
  }

  function openEdit(item) {
    setEditingId(item.id)
    setForm({
      name: item.name || '',
      address: item.address || '',
      lat: item.lat,
      lon: item.lon,
      is_default: Boolean(item.is_default),
    })
    setShowForm(true)
  }

  function closeForm() {
    setShowForm(false)
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!form.name.trim()) {
      alert('Le nom du point de départ est requis')
      return
    }
    if (!form.address?.trim() || form.lat == null || form.lon == null) {
      alert('Sélectionnez une adresse dans les suggestions OpenStreetMap')
      return
    }

    setSaving(true)
    try {
      const url = editingId
        ? `/api/admin/etablissement/departure-points/${editingId}`
        : '/api/admin/etablissement/departure-points'
      const r = await fetch(url, {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!r.ok) {
        const err = await r.json().catch(() => ({}))
        throw new Error(err.error || 'save failed')
      }
      closeForm()
      await fetchItems()
    } catch (err) {
      alert('Erreur : ' + err.message)
    } finally {
      setSaving(false)
    }
  }

  async function handleSetDefault(id) {
    try {
      const r = await fetch(`/api/admin/etablissement/departure-points/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_default: true }),
      })
      if (!r.ok) throw new Error('update failed')
      await fetchItems()
    } catch (e) {
      alert('Impossible de définir le point par défaut')
    }
  }

  async function handleDelete(id) {
    if (!confirm('Supprimer ce point de départ ?')) return
    try {
      const r = await fetch(`/api/admin/etablissement/departure-points/${id}`, { method: 'DELETE' })
      if (!r.ok) throw new Error('delete failed')
      await fetchItems()
    } catch (e) {
      alert('Impossible de supprimer ce point')
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 20 }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>Points de départ</h2>
          <p style={{ margin: 0, fontSize: 13, color: '#6b7280' }}>
            Enregistrez les adresses de départ habituelles de votre établissement. Elles seront proposées lors de la création d&apos;une demande de disponibilité.
          </p>
        </div>
        <button className="primary" onClick={() => (showForm ? closeForm() : openCreate())}>
          {showForm ? 'Annuler' : '+ Ajouter un point'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="card" style={{ marginBottom: 20, display: 'grid', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>
            {editingId ? 'Modifier le point de départ' : 'Nouveau point de départ'}
          </h3>
          <div>
            <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Nom *</label>
            <input
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="Ex. Caserne centrale, Dépôt Nord…"
              style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #d1d5db' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, color: '#6b7280', marginBottom: 4 }}>Adresse *</label>
            <MissionLocationPicker
              value={form.address}
              lat={form.lat}
              lon={form.lon}
              placeholder="Rechercher l'adresse du point de départ…"
              mapLabel="Aperçu"
              onChange={({ address, lat, lon }) => setForm(f => ({
                ...f,
                address,
                lat,
                lon,
              }))}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.is_default}
              onChange={e => setForm(f => ({ ...f, is_default: e.target.checked }))}
            />
            Point de départ par défaut
          </label>
          <button type="submit" className="primary" disabled={saving}>
            {saving ? 'Enregistrement…' : editingId ? 'Mettre à jour' : 'Enregistrer'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="small-muted">Chargement…</div>
      ) : items.length === 0 ? (
        <div className="small-muted">
          Aucun point de départ enregistré. Ajoutez votre première adresse de départ habituelle.
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {items.map(item => (
            <div key={item.id} className="card" style={{ display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700 }}>{item.name}</span>
                    {item.is_default && (
                      <span style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: '#047857',
                        background: '#ecfdf5',
                        padding: '2px 8px',
                        borderRadius: 999,
                      }}>
                        Par défaut
                      </span>
                    )}
                  </div>
                  <div className="small-muted" style={{ marginTop: 4 }}>🚩 {item.address}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {!item.is_default && (
                    <button type="button" onClick={() => handleSetDefault(item.id)}>Définir par défaut</button>
                  )}
                  <button type="button" onClick={() => openEdit(item)}>Modifier</button>
                  <button type="button" onClick={() => handleDelete(item.id)}>Supprimer</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
