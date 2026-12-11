import React, { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import AdminHeader from '../../components/AdminHeader'
import AdminSidebar from '../../components/AdminSidebar'
import { useLocalStorage } from '../../hooks/useLocalStorage'

export default function SendMessagePage() {
  const router = useRouter()
  const userRole = useLocalStorage('role', null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [success, setSuccess] = useState(null)
  const [error, setError] = useState(null)
  
  const [form, setForm] = useState({
    recipientType: 'individual', // individual | customEmail | role | all
    messageTemplate: 'custom', // custom | support_announcement
    selectedUser: '',
    selectedRole: '',
    customEmail: '',
    subject: '',
    message: '',
  })

  // Search/filter state
  const [searchQuery, setSearchQuery] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)

  // Check role access
  useEffect(() => {
    if (userRole === null) return
    if (!['admin', 'moderator', 'comptabilite'].includes(userRole)) {
      router.push('/dashboard')
    }
  }, [userRole, router])

  // Load users
  useEffect(() => {
    async function loadUsers() {
      try {
        setLoading(true)
        const res = await fetch('/api/admin/users')
        const data = await res.json()
        setUsers(data.users || [])
      } catch (err) {
        console.error('Failed to load users:', err)
        setError('Erreur lors du chargement des utilisateurs')
      } finally {
        setLoading(false)
      }
    }
    loadUsers()
  }, [])

  // Comptes éligibles (email valide, hors invitations supprimées)
  const eligibleUsers = users.filter(u => {
    const email = String(u.email || '').trim()
    if (!email || !email.includes('@')) return false
    const status = String(u.onboarding_status || '')
    if (status === 'invited' || status === 'deleted') return false
    return true
  })

  function applyTemplate(templateKey) {
    if (templateKey === 'support_announcement') {
      setForm(f => ({
        ...f,
        messageTemplate: templateKey,
        subject: `${process.env.NEXT_PUBLIC_APP_NAME || 'Fénix'} — Mise à jour : contactez-nous via l'onglet Support`,
        message: `La mise à jour de la plateforme est terminée.

IMPORTANT : à partir de maintenant, toute demande de support doit être effectuée via l'onglet « Support » dans l'interface (${process.env.NEXT_PUBLIC_APP_URL || 'https://fenix.nexio7.be'}/support).

Les messages envoyés directement à la boîte mail support ne seront plus traités.

Merci pour votre collaboration.`,
      }))
    } else {
      setForm(f => ({ ...f, messageTemplate: 'custom' }))
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSending(true)
    setError(null)
    setSuccess(null)

    try {
      if (form.messageTemplate !== 'support_announcement') {
        if (!form.subject?.trim()) {
          setError('Le sujet est requis')
          return
        }
        if (!form.message?.trim()) {
          setError('Le message est requis')
          return
        }
      }
      if (form.recipientType === 'individual' && !form.selectedUser) {
        setError('Veuillez sélectionner un utilisateur')
        return
      }
      if (form.recipientType === 'customEmail' && !form.customEmail?.trim()) {
        setError('Veuillez entrer une adresse email')
        return
      }
      if (form.recipientType === 'customEmail' && !form.customEmail.includes('@')) {
        setError('Veuillez entrer une adresse email valide')
        return
      }
      if (form.recipientType === 'role' && !form.selectedRole) {
        setError('Veuillez sélectionner un rôle')
        return
      }
      if (form.recipientType === 'all') {
        if (eligibleUsers.length === 0) {
          setError('Aucun compte éligible trouvé')
          return
        }
        const tpl = form.messageTemplate === 'support_announcement' ? '\n(Email HTML — annonce Support)' : ''
        if (!confirm(`Envoyer ce message à ${eligibleUsers.length} compte(s) ?${tpl}\n\nCette action est irréversible.`)) {
          return
        }
      }

      const res = await fetch('/api/admin/send-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientType: form.recipientType,
          recipientId: form.recipientType === 'individual' ? form.selectedUser : undefined,
          recipientRole: form.recipientType === 'role' ? form.selectedRole : undefined,
          customEmail: form.recipientType === 'customEmail' ? form.customEmail : undefined,
          messageTemplate: form.messageTemplate,
          subject: form.subject,
          message: form.message,
        }),
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Erreur lors de l\'envoi')
      }

      const data = await res.json()
      setSuccess(data.message || 'Message(s) envoyé(s) avec succès!')
      setForm({
        recipientType: 'individual',
        messageTemplate: 'custom',
        selectedUser: '',
        selectedRole: '',
        customEmail: '',
        subject: '',
        message: '',
      })
      setSearchQuery('')
      
      setTimeout(() => {
        setSuccess(null)
      }, 8000)
    } catch (err) {
      console.error('Send message failed:', err)
      setError(err.message || 'Erreur lors de l\'envoi du message')
    } finally {
      setSending(false)
    }
  }

  // Get unique roles from users
  const roles = [...new Set(users.flatMap(u => Array.isArray(u.role) ? u.role : [u.role]).filter(Boolean))]

  // Filter users based on search query
  const filteredUsers = users.filter(user => {
    if (!searchQuery.trim()) return true
    const query = searchQuery.toLowerCase()
    const fullName = `${user.first_name || user.firstName || ''} ${user.last_name || user.lastName || ''}`.toLowerCase()
    const email = (user.email || '').toLowerCase()
    return fullName.includes(query) || email.includes(query)
  })

  // Get selected user data
  const selectedUserData = form.selectedUser ? users.find(u => String(u.id) === String(form.selectedUser)) : null

  if (loading) {
    return (
      <div className="admin-page-root">
        <AdminHeader onToggleSidebar={() => setSidebarOpen(v => !v)} />
        <AdminSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="admin-content">
          <div className="admin-header">
            <h1>Envoyer un message</h1>
          </div>
          <div style={{ padding: 20, textAlign: 'center' }}>Chargement...</div>
        </main>
      </div>
    )
  }

  return (
    <div className="admin-page-root">
      <AdminHeader onToggleSidebar={() => setSidebarOpen(v => !v)} />
      <AdminSidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className="admin-content" onClick={() => { if (sidebarOpen) setSidebarOpen(false) }}>
        <div className="admin-header">
          <h1>Envoyer un message</h1>
          <div className="small-muted">Envoyez un email à un utilisateur, un rôle, une adresse ou tous les comptes actifs</div>
        </div>

        <div className="admin-card card" style={{ maxWidth: 700 }}>
          <form onSubmit={handleSubmit}>
            {/* Success Message */}
            {success && (
              <div style={{
                padding: 12,
                background: '#d1fae5',
                color: '#065f46',
                borderRadius: 6,
                marginBottom: 16,
                fontSize: 14,
              }}>
                ✅ {typeof success === 'string' ? success : 'Message(s) envoyé(s) avec succès!'}
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div style={{
                padding: 12,
                background: '#fee2e2',
                color: '#991b1b',
                borderRadius: 6,
                marginBottom: 16,
                fontSize: 14,
              }}>
                ❌ {error}
              </div>
            )}

            {/* Message template */}
            <label style={{ display: 'flex', flexDirection: 'column', marginBottom: 20 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color:'var(--text-secondary)', marginBottom: 8 }}>Modèle de message</span>
              <select
                value={form.messageTemplate}
                onChange={(e) => applyTemplate(e.target.value)}
                style={{
                  padding: '10px 12px',
                  border: '1px solid #d1d5db',
                  borderRadius: 6,
                  fontSize: 14,
                  fontFamily: 'inherit',
                }}
              >
                <option value="custom">Message personnalisé</option>
                <option value="support_announcement">Annonce — Support in-app (mise à jour)</option>
              </select>
              {form.messageTemplate === 'support_announcement' && (
                <div style={{ fontSize: 12, color: '#059669', marginTop: 6 }}>
                  Email HTML au format Fénix — recommandé avec « Tous les comptes »
                </div>
              )}
            </label>

            {/* Recipient Type Selection */}
            <label style={{ display: 'flex', flexDirection: 'column', marginBottom: 20 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color:'var(--text-secondary)', marginBottom: 8 }}>Type de destinataire</span>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="recipientType"
                    value="individual"
                    checked={form.recipientType === 'individual'}
                    onChange={(e) => setForm({ ...form, recipientType: e.target.value, selectedUser: '', selectedRole: '', customEmail: '' })}
                  />
                  <span style={{ fontSize: 14 }}>Utilisateur</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="recipientType"
                    value="customEmail"
                    checked={form.recipientType === 'customEmail'}
                    onChange={(e) => setForm({ ...form, recipientType: e.target.value, selectedUser: '', selectedRole: '', customEmail: '' })}
                  />
                  <span style={{ fontSize: 14 }}>Adresse email personnalisée</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="recipientType"
                    value="role"
                    checked={form.recipientType === 'role'}
                    onChange={(e) => setForm({ ...form, recipientType: e.target.value, selectedUser: '', selectedRole: '', customEmail: '' })}
                  />
                  <span style={{ fontSize: 14 }}>Par rôle</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="recipientType"
                    value="all"
                    checked={form.recipientType === 'all'}
                    onChange={(e) => setForm({ ...form, recipientType: e.target.value, selectedUser: '', selectedRole: '', customEmail: '' })}
                  />
                  <span style={{ fontSize: 14, fontWeight: 600, color: '#1d4ed8' }}>
                    Tous les comptes ({eligibleUsers.length})
                  </span>
                </label>
              </div>
            </label>

            {form.recipientType === 'all' && (
              <div style={{
                padding: '12px 14px',
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: 8,
                marginBottom: 20,
                fontSize: 13,
                color: '#1e40af',
                lineHeight: 1.5,
              }}>
                <strong>Diffusion globale</strong> — {eligibleUsers.length} utilisateur{eligibleUsers.length !== 1 ? 's' : ''} avec une adresse email active recevront ce message.
                Les comptes « invitation » ou sans email sont exclus.
              </div>
            )}

            {/* Individual User Selection - SEARCHABLE */}
            {form.recipientType === 'individual' && (
              <label style={{ display: 'flex', flexDirection: 'column', marginBottom: 20 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color:'var(--text-secondary)', marginBottom: 8 }}>
                  Sélectionner un utilisateur
                  {selectedUserData && (
                    <span style={{ fontSize: 12, fontWeight: 400, color: '#6b7280', marginLeft: 8 }}>
                      ✓ {selectedUserData.email}
                    </span>
                  )}
                </span>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value)
                      setShowDropdown(true)
                    }}
                    onFocus={() => setShowDropdown(true)}
                    onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
                    placeholder="Tapez un nom ou email pour chercher..."
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      border: '1px solid #d1d5db',
                      borderRadius: 6,
                      fontSize: 14,
                      fontFamily: 'inherit',
                      boxSizing: 'border-box',
                    }}
                  />
                  
                  {/* Dropdown suggestions */}
                  {showDropdown && searchQuery.trim() && filteredUsers.length > 0 && (
                    <div style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      background:'var(--card)',
                      border: '1px solid #d1d5db',
                      borderTop: 'none',
                      borderRadius: '0 0 6px 6px',
                      maxHeight: 300,
                      overflowY: 'auto',
                      zIndex: 10,
                      boxShadow: '0 4px 6px rgba(0,0,0,0.1)',
                    }}>
                      {filteredUsers.slice(0, 10).map(user => (
                        <div
                          key={user.id}
                          onClick={() => {
                            setForm({ ...form, selectedUser: String(user.id) })
                            setSearchQuery('')
                            setShowDropdown(false)
                          }}
                          onMouseEnter={(e) => e.currentTarget.style.background = '#f9fafb'}
                          onMouseLeave={(e) => e.currentTarget.style.background = String(user.id) === String(form.selectedUser) ? '#f3f4f6' : '#fff'}
                          style={{
                            padding: '10px 12px',
                            borderBottom: '1px solid #f3f4f6',
                            cursor: 'pointer',
                            background: String(user.id) === String(form.selectedUser) ? '#f3f4f6' : '#fff',
                            transition: 'background 0.15s',
                          }}
                        >
                          <div style={{ fontSize: 14, fontWeight: 500, color: '#111' }}>
                            {user.first_name || user.firstName} {user.last_name || user.lastName}
                          </div>
                          <div style={{ fontSize: 12, color: '#6b7280' }}>
                            {user.email}
                          </div>
                        </div>
                      ))}
                      {filteredUsers.length > 10 && (
                        <div style={{ padding: '8px 12px', fontSize: 12, color: '#9ca3af', textAlign: 'center' }}>
                          ... et {filteredUsers.length - 10} autres
                        </div>
                      )}
                    </div>
                  )}

                  {showDropdown && searchQuery.trim() && filteredUsers.length === 0 && (
                    <div style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      background:'var(--card)',
                      border: '1px solid #d1d5db',
                      borderTop: 'none',
                      borderRadius: '0 0 6px 6px',
                      padding: '12px',
                      fontSize: 13,
                      color: '#6b7280',
                      textAlign: 'center',
                    }}>
                      Aucun utilisateur trouvé
                    </div>
                  )}
                </div>
              </label>
            )}

            {/* Custom Email Input */}
            {form.recipientType === 'customEmail' && (
              <label style={{ display: 'flex', flexDirection: 'column', marginBottom: 20 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color:'var(--text-secondary)', marginBottom: 8 }}>Adresse email *</span>
                <input
                  type="email"
                  value={form.customEmail}
                  onChange={(e) => setForm({ ...form, customEmail: e.target.value })}
                  placeholder="exemple@email.com"
                  style={{
                    padding: '10px 12px',
                    border: '1px solid #d1d5db',
                    borderRadius: 6,
                    fontSize: 14,
                    fontFamily: 'inherit',
                  }}
                  required
                />
                <div style={{ fontSize: 12, color: '#6b7280', marginTop: 6 }}>
                  L'email sera envoyé à cette adresse même si l'utilisateur n'est pas enregistré
                </div>
              </label>
            )}

            {/* Role Selection */}
            {form.recipientType === 'role' && (
              <label style={{ display: 'flex', flexDirection: 'column', marginBottom: 20 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color:'var(--text-secondary)', marginBottom: 8 }}>Sélectionner un rôle</span>
                <select
                  value={form.selectedRole}
                  onChange={(e) => setForm({ ...form, selectedRole: e.target.value })}
                  style={{
                    padding: '10px 12px',
                    border: '1px solid #d1d5db',
                    borderRadius: 6,
                    fontSize: 14,
                    fontFamily: 'inherit',
                  }}
                >
                  <option value="">-- Choisir un rôle --</option>
                  {roles.map(role => {
                    const count = users.filter(u => {
                      const userRoles = Array.isArray(u.role) ? u.role : [u.role]
                      return userRoles.includes(role)
                    }).length
                    return (
                      <option key={role} value={role}>
                        {role} ({count} utilisateur{count !== 1 ? 's' : ''})
                      </option>
                    )
                  })}
                </select>
              </label>
            )}

            {/* Subject */}
            <label style={{ display: 'flex', flexDirection: 'column', marginBottom: 20 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color:'var(--text-secondary)', marginBottom: 8 }}>Sujet *</span>
              <input
                type="text"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="Ex: Mise à jour importante"
                readOnly={form.messageTemplate === 'support_announcement'}
                style={{
                  padding: '10px 12px',
                  border: '1px solid #d1d5db',
                  borderRadius: 6,
                  fontSize: 14,
                  background: form.messageTemplate === 'support_announcement' ? '#f9fafb' : 'white',
                }}
                required
              />
            </label>

            {/* Message */}
            <label style={{ display: 'flex', flexDirection: 'column', marginBottom: 20 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color:'var(--text-secondary)', marginBottom: 8 }}>
                {form.messageTemplate === 'support_announcement' ? 'Aperçu texte (email HTML envoyé automatiquement)' : 'Message *'}
              </span>
              <textarea
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                placeholder="Écrivez votre message ici..."
                rows={8}
                readOnly={form.messageTemplate === 'support_announcement'}
                style={{
                  padding: '12px',
                  border: '1px solid #d1d5db',
                  borderRadius: 6,
                  fontSize: 14,
                  fontFamily: 'inherit',
                  resize: 'vertical',
                  background: form.messageTemplate === 'support_announcement' ? '#f9fafb' : 'white',
                }}
                required={form.messageTemplate !== 'support_announcement'}
              />
              <div style={{ fontSize: 12, color: '#6b7280', marginTop: 6 }}>
                {form.message.length} caractères
              </div>
            </label>

            {/* Submit Button */}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="secondary"
                onClick={() => setForm({
                  recipientType: 'individual',
                  messageTemplate: 'custom',
                  selectedUser: '',
                  selectedRole: '',
                  customEmail: '',
                  subject: '',
                  message: '',
                })}
                disabled={sending}
              >
                Réinitialiser
              </button>
              <button
                type="submit"
                className="primary"
                disabled={sending || (form.messageTemplate === 'custom' && (!form.subject?.trim() || !form.message?.trim()))}
                style={{
                  opacity: (sending || (form.messageTemplate === 'custom' && (!form.subject?.trim() || !form.message?.trim()))) ? 0.6 : 1,
                }}
              >
                {sending
                  ? 'Envoi en cours...'
                  : form.recipientType === 'all'
                    ? `📧 Envoyer à ${eligibleUsers.length} compte(s)`
                    : '📧 Envoyer le message'}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  )
}
