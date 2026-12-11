import React, { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import AdminHeader from '../../components/AdminHeader'
import AdminSidebar from '../../components/AdminSidebar'
import { parseDecimal, formatDecimalInput, sanitizeDecimalTyping } from '../../lib/parseDecimal'
import { openAuthenticatedUrl } from '../../hooks/useAuthenticatedBlobUrl'

export default function FacturationPage() {
  const router = useRouter()
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('tous')
  const [analyticFilter, setAnalyticFilter] = useState('')
  const [analytics, setAnalytics] = useState([])
  const [filterDateFrom, setFilterDateFrom] = useState('')
  const [filterDateTo, setFilterDateTo] = useState('')
  const [editingInvoice, setEditingInvoice] = useState(null)

  // Correction wizard
  const [correctionWizardOpen, setCorrectionWizardOpen] = useState(false)
  const [correctionStep, setCorrectionStep] = useState(1)
  const [correctionAllPrestations, setCorrectionAllPrestations] = useState([])
  const [correctionLoadingData, setCorrectionLoadingData] = useState(false)
  const [correctionSelectedUserId, setCorrectionSelectedUserId] = useState('')
  const [correctionSelectedInvoice, setCorrectionSelectedInvoice] = useState('')
  const [correctionSelectedPrestation, setCorrectionSelectedPrestation] = useState(null)
  const [correctionAmount, setCorrectionAmount] = useState('')
  const [correctionReason, setCorrectionReason] = useState('')
  const [correctionRemuneration, setCorrectionRemuneration] = useState('')
  const [correctionGardeHours, setCorrectionGardeHours] = useState('')
  const [correctionSortieHours, setCorrectionSortieHours] = useState('')
  const [correctionOvertimeHours, setCorrectionOvertimeHours] = useState('')
  const [correctionAdjustmentType, setCorrectionAdjustmentType] = useState('complement')
  const [correctionSubmitting, setCorrectionSubmitting] = useState(false)

  // Corrections en cours (avoirs / compléments en attente de facturation)
  const [pendingCorrectionsOpen, setPendingCorrectionsOpen] = useState(false)
  const [pendingCorrections, setPendingCorrections] = useState([])
  const [pendingCorrectionsLoading, setPendingCorrectionsLoading] = useState(false)
  const [pendingCorrectionsCount, setPendingCorrectionsCount] = useState(0)
  const [editingCorrectionId, setEditingCorrectionId] = useState(null)
  const [editCorrectionAmount, setEditCorrectionAmount] = useState('')
  const [editCorrectionReason, setEditCorrectionReason] = useState('')
  const [editCorrectionType, setEditCorrectionType] = useState('complement')
  const [correctionSavingId, setCorrectionSavingId] = useState(null)
  const [correctionDeletingId, setCorrectionDeletingId] = useState(null)
  const [correctionNotifyingId, setCorrectionNotifyingId] = useState(null)

  // Send individual invoice by email
  const [sendInvOpen, setSendInvOpen] = useState(false)
  const [sendInvPrestation, setSendInvPrestation] = useState(null) // { id, invoice_number, pdf_url }
  const [sendInvEmailTo, setSendInvEmailTo] = useState('')
  const [sendInvSubject, setSendInvSubject] = useState('')
  const [sendInvSending, setSendInvSending] = useState(false)
  const [sendInvSavedEmails, setSendInvSavedEmails] = useState([])
  const [repairingInvoiceId, setRepairingInvoiceId] = useState(null)

  // Manual invoice modal
  const [manualInvoiceOpen, setManualInvoiceOpen] = useState(false)
  const [manualInvoiceSubmitting, setManualInvoiceSubmitting] = useState(false)
  const [manualStep, setManualStep] = useState(1)
  const [manualType, setManualType] = useState('garde') // 'garde' | 'simple'
  const [suggestedRate, setSuggestedRate] = useState(null)
  const [allUsers, setAllUsers] = useState([])
  const [manualUserSearch, setManualUserSearch] = useState('')
  const [selectedManualUser, setSelectedManualUser] = useState(null)
  const [selectedManualAnalytic, setSelectedManualAnalytic] = useState(null)
  const [manualForm, setManualForm] = useState({
    date: new Date().toISOString().split('T')[0],
    total_duration: '', // durée totale optionnelle (mode garde)
    garde_hours: '',    // saisie libre si pas de durée totale
    sortie_hours: '',
    overtime_hours: '',
    hours_actual: '',   // mode simple
    unit_price: '',
    comments: '',
    period_from: new Date().toISOString().split('T')[0],
    period_to: new Date().toISOString().split('T')[0],
    forfait_amount: '',
  })

  async function fetchPendingCorrectionsCount() {
    try {
      const res = await fetch('/api/comptabilite/avoirs?pending=1')
      const data = await res.json()
      const list = data.avoirs || []
      setPendingCorrectionsCount(list.length)
    } catch (e) {
      setPendingCorrectionsCount(0)
    }
  }

  async function openPendingCorrectionsModal() {
    setPendingCorrectionsOpen(true)
    setPendingCorrectionsLoading(true)
    try {
      const res = await fetch('/api/comptabilite/avoirs?pending=1')
      const data = await res.json()
      setPendingCorrections(data.avoirs || [])
      setPendingCorrectionsCount((data.avoirs || []).length)
    } catch (e) {
      console.error('Erreur chargement corrections en cours:', e.message)
      setPendingCorrections([])
    } finally {
      setPendingCorrectionsLoading(false)
    }
  }

  function formatCorrectionAmount(row) {
    const n = Number(row.amount || 0)
    const abs = Math.abs(n).toFixed(2).replace('.', ',')
    if (row.adjustment_type === 'complement' || row.pay_type === 'REGULARISATION') return `+${abs} €`
    return `-${abs} €`
  }

  function startEditCorrection(row) {
    setEditingCorrectionId(row.id)
    setEditCorrectionAmount(formatDecimalInput(Math.abs(Number(row.amount || 0))))
    setEditCorrectionReason(String(row.reason || ''))
    setEditCorrectionType(row.adjustment_type === 'complement' || row.pay_type === 'REGULARISATION' ? 'complement' : 'avoir')
  }

  function cancelEditCorrection() {
    setEditingCorrectionId(null)
    setEditCorrectionAmount('')
    setEditCorrectionReason('')
    setEditCorrectionType('complement')
  }

  async function reloadPendingCorrections() {
    const res = await fetch('/api/comptabilite/avoirs?pending=1')
    const data = await res.json()
    setPendingCorrections(data.avoirs || [])
    setPendingCorrectionsCount((data.avoirs || []).length)
  }

  async function saveEditCorrection(id) {
    const amount = parseDecimal(editCorrectionAmount)
    if (amount === null || amount <= 0) { alert('Montant invalide'); return }
    if (!editCorrectionReason.trim()) { alert('Le motif est obligatoire'); return }
    const label = editCorrectionType === 'complement' ? 'complément' : 'avoir'
    const signedLabel = `${editCorrectionType === 'complement' ? '+' : '-'}${amount.toFixed(2).replace('.', ',')} €`
    if (!confirm(`Confirmer l'enregistrement de ce ${label} pour ${signedLabel} ?`)) return
    setCorrectionSavingId(id)
    try {
      const res = await fetch(`/api/comptabilite/correction/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount,
          reason: editCorrectionReason.trim(),
          adjustment_type: editCorrectionType,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur serveur')
      cancelEditCorrection()
      await reloadPendingCorrections()
    } catch (e) {
      alert('❌ ' + e.message)
    } finally {
      setCorrectionSavingId(null)
    }
  }

  async function deleteCorrection(row) {
    if (!confirm(`Supprimer cette correction (#${row.id}) ?`)) return
    setCorrectionDeletingId(row.id)
    try {
      const res = await fetch(`/api/comptabilite/correction/${row.id}`, { method: 'DELETE' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur serveur')
      if (editingCorrectionId === row.id) cancelEditCorrection()
      await reloadPendingCorrections()
    } catch (e) {
      alert('❌ ' + e.message)
    } finally {
      setCorrectionDeletingId(null)
    }
  }

  async function notifyCorrectionUser(row) {
    const already = !!row.correction_notified_at
    const label = already ? 'Renvoyer la notification à' : 'Notifier'
    if (!confirm(`${label} ${row.first_name || ''} ${row.last_name || ''} (${row.email || 'sans email'}) ?`)) return
    if (!row.email) { alert('Cet utilisateur n\'a pas d\'adresse email'); return }
    setCorrectionNotifyingId(row.id)
    try {
      const res = await fetch(`/api/comptabilite/correction/${row.id}/notify`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur serveur')
      await reloadPendingCorrections()
      alert(`✅ ${data.message || 'Notification envoyée'}`)
    } catch (e) {
      alert('❌ ' + e.message)
    } finally {
      setCorrectionNotifyingId(null)
    }
  }

  function parseDec(v) {
    return parseDecimal(v)
  }

  function fillCorrectionFromPrestation(p) {
    setCorrectionSelectedPrestation(p)
    const stored = parseFloat(p.remuneration_infi || p.remuneration_med || p.remuneration || 0)
    setCorrectionRemuneration(stored > 0 ? String(stored) : '')
    setCorrectionGardeHours(p.garde_hours != null && p.garde_hours !== '' ? String(p.garde_hours) : '')
    setCorrectionSortieHours(p.sortie_hours != null && p.sortie_hours !== '' ? String(p.sortie_hours) : '')
    setCorrectionOvertimeHours(p.overtime_hours != null && p.overtime_hours !== '' ? String(p.overtime_hours) : '')
    setCorrectionReason(`Correction facture ${p.invoice_number || '#' + p.id}`)
    setCorrectionAmount(stored > 0 ? String(stored) : '')
  }

  async function submitCorrectionManual() {
    if (!correctionSelectedPrestation) return
    const remu = parseDec(correctionRemuneration)
    if (remu === null || remu < 0) { alert('Montant total invalide'); return }
    if (!correctionReason.trim()) { alert('La raison est obligatoire'); return }
    setCorrectionSubmitting(true)
    try {
      const res = await fetch('/api/comptabilite/correct-prestation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prestation_id: correctionSelectedPrestation.id,
          remuneration: remu,
          garde_hours: parseDec(correctionGardeHours),
          sortie_hours: parseDec(correctionSortieHours),
          overtime_hours: parseDec(correctionOvertimeHours),
          reason: correctionReason,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur serveur')
      alert(`✅ Correction enregistrée. Elle sera prise en compte à la prochaine extraction de facturation.`)
      resetCorrectionWizard()
      fetchInvoices()
      fetchPendingCorrectionsCount()
    } catch (e) {
      alert('❌ Erreur : ' + e.message)
    } finally {
      setCorrectionSubmitting(false)
    }
  }

  function resetCorrectionWizard() {
    setCorrectionWizardOpen(false)
    setCorrectionStep(1)
    setCorrectionAllPrestations([])
    setCorrectionSelectedUserId('')
    setCorrectionSelectedInvoice('')
    setCorrectionSelectedPrestation(null)
    setCorrectionAmount('')
    setCorrectionReason('')
    setCorrectionRemuneration('')
    setCorrectionGardeHours('')
    setCorrectionSortieHours('')
    setCorrectionOvertimeHours('')
    setCorrectionAdjustmentType('complement')
  }

  async function openCorrectionWizard() {
    setCorrectionWizardOpen(true)
    setCorrectionStep(1)
    setCorrectionSelectedUserId('')
    setCorrectionSelectedInvoice('')
    setCorrectionSelectedPrestation(null)
    setCorrectionAmount('')
    setCorrectionReason('')
    setCorrectionRemuneration('')
    setCorrectionGardeHours('')
    setCorrectionSortieHours('')
    setCorrectionOvertimeHours('')
    setCorrectionAdjustmentType('complement')
    setCorrectionLoadingData(true)
    try {
      const res = await fetch('/api/comptabilite/prestations?status=all')
      const data = await res.json()
      const all = (Array.isArray(data) ? data : data.prestations || []).filter(p =>
        p && (p.status === 'Facturé' || p.status === 'Payé')
      )
      setCorrectionAllPrestations(all)
    } catch (e) {
      console.error('Erreur chargement prestations correction:', e.message)
      setCorrectionAllPrestations([])
    } finally {
      setCorrectionLoadingData(false)
    }
  }

  async function submitCorrectionAvoir() {
    if (!correctionSelectedPrestation) return
    const amount = parseDec(correctionAmount)
    if (!correctionAmount || amount === null || amount <= 0) { alert('Montant invalide'); return }
    if (!correctionReason.trim()) { alert('La raison est obligatoire'); return }
    const label = correctionAdjustmentType === 'complement' ? 'complément' : 'avoir'
    const signedLabel = `${correctionAdjustmentType === 'complement' ? '+' : '-'}${amount.toFixed(2).replace('.', ',')} €`
    if (!confirm(`Confirmer la création de ce ${label} pour ${signedLabel} ?`)) return
    setCorrectionSubmitting(true)
    try {
      const res = await fetch('/api/comptabilite/create-avoir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prestation_id: correctionSelectedPrestation.id,
          amount,
          reason: correctionReason,
          adjustment_type: correctionAdjustmentType,
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur serveur')
      alert(`✅ ${data.message}`)
      resetCorrectionWizard()
      fetchInvoices()
      fetchPendingCorrectionsCount()
    } catch (e) {
      alert('❌ Erreur : ' + e.message)
    } finally {
      setCorrectionSubmitting(false)
    }
  }

  async function openManualInvoice() {
    setManualInvoiceOpen(true)
    setManualStep(1)
    setManualType('garde')
    setSuggestedRate(null)
    setManualUserSearch('')
    setSelectedManualUser(null)
    setSelectedManualAnalytic(null)
    setManualForm({
      date: new Date().toISOString().split('T')[0],
      total_duration: '', garde_hours: '', sortie_hours: '', overtime_hours: '',
      hours_actual: '', unit_price: '', comments: '',
      period_from: new Date().toISOString().split('T')[0],
      period_to: new Date().toISOString().split('T')[0],
      forfait_amount: '',
    })
    try {
      const res = await fetch('/api/admin/users')
      const data = await res.json()
      setAllUsers((data.users || []).filter(u => u.is_active))
    } catch (e) {
      console.error('Failed loading users', e)
    }
  }

  async function goToStep3() {
    setManualStep(3)
    if (!selectedManualUser?.id) return
    try {
      // Fetch the rate directly from the activity for the selected analytic
      if (selectedManualAnalytic?.id) {
        const rateRes = await fetch(`/api/admin/activity-rate?analytic_id=${selectedManualAnalytic.id}`)
        const rateData = await rateRes.json()
        if (rateData.rate) {
          const isMed = (selectedManualUser.role || '').toUpperCase().includes('MED')
          const rate = isMed
            ? (Number(rateData.rate.remuneration_med) || Number(rateData.rate.remuneration_infi) || null)
            : (Number(rateData.rate.remuneration_infi) || Number(rateData.rate.remuneration_med) || null)
          if (rate) setSuggestedRate(rate)
          const pt = (rateData.rate.pay_type || '').toLowerCase()
          if (pt.includes('simple') || pt.includes('permanence') || pt.includes('astreinte')) setManualType('simple')
          else setManualType('garde')
        }
      }
    } catch(e) { /* ignore */ }
  }

  async function submitManualInvoice() {
    if (!selectedManualUser) return alert('Veuillez sélectionner un utilisateur')

    // Forfait mode
    if (manualType === 'forfait') {
      if (!manualForm.period_from || !manualForm.period_to) return alert('Veuillez saisir la période')
      if (manualForm.period_to < manualForm.period_from) return alert('La date de fin doit être après la date de début')
      if (!manualForm.forfait_amount || Number(manualForm.forfait_amount) <= 0) return alert('Le montant du forfait doit être positif')
      setManualInvoiceSubmitting(true)
      try {
        const res = await fetch('/api/admin/manual-invoice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: selectedManualUser.id,
            analytic_id: selectedManualAnalytic?.id || null,
            activity_label: selectedManualAnalytic?.name || '',
            date: manualForm.period_from,
            is_forfait: true,
            forfait_amount: Number(manualForm.forfait_amount),
            period_from: manualForm.period_from,
            period_to: manualForm.period_to,
            comments: manualForm.comments,
          }),
        })
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}))
          throw new Error(errData.error || 'Erreur lors de la génération')
        }
        const blob = await res.blob()
        const url = window.URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `facture-forfait-${manualForm.period_from}-${manualForm.period_to}.pdf`
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        window.URL.revokeObjectURL(url)
        setManualInvoiceOpen(false)
        fetchInvoices()
      } catch (err) {
        alert('❌ Erreur : ' + err.message)
      } finally {
        setManualInvoiceSubmitting(false)
      }
      return
    }

    if (!manualForm.date) return alert('Veuillez saisir la date de la prestation')
    if (!manualForm.unit_price || Number(manualForm.unit_price) <= 0) return alert('Le prix unitaire doit être positif')

    // Calcul des heures selon le type
    let gardeH, sortieH, overtimeH
    if (manualType === 'garde') {
      const totDur = manualForm.total_duration ? Number(manualForm.total_duration) : null
      const sortie = Number(manualForm.sortie_hours) || 0
      const ot = Number(manualForm.overtime_hours) || 0
      if (totDur !== null) {
        if (sortie <= totDur) {
          gardeH = totDur - sortie
          sortieH = sortie
          overtimeH = ot
        } else {
          gardeH = 0
          sortieH = totDur
          overtimeH = (sortie - totDur) + ot
        }
      } else {
        gardeH = Number(manualForm.garde_hours) || 0
        sortieH = sortie
        overtimeH = ot
      }
      if (gardeH + sortieH === 0) return alert('Au moins des heures de garde ou de sortie sont requises')
    } else {
      gardeH = Number(manualForm.hours_actual) || 0
      sortieH = 0
      overtimeH = Number(manualForm.overtime_hours) || 0
      if (gardeH === 0) return alert('Les heures réelles sont requises')
    }

    setManualInvoiceSubmitting(true)
    try {
      const res = await fetch('/api/admin/manual-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: selectedManualUser.id,
          analytic_id: selectedManualAnalytic?.id || null,
          activity_label: selectedManualAnalytic?.name || '',
          date: manualForm.date,
          garde_hours: gardeH,
          sortie_hours: sortieH,
          overtime_hours: overtimeH,
          unit_price: Number(manualForm.unit_price),
          comments: manualForm.comments,
        }),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || 'Erreur lors de la génération')
      }
      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `facture-manuelle-${manualForm.date}.pdf`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)
      setManualInvoiceOpen(false)
      fetchInvoices()
    } catch (err) {
      alert('❌ Erreur : ' + err.message)
    } finally {
      setManualInvoiceSubmitting(false)
    }
  }

  async function deleteInvoice(id) {
    if (!confirm('Supprimer définitivement cette facture ? Cette action est irréversible.')) return
    try {
      const res = await fetch(`/api/admin/prestations/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Erreur lors de la suppression')
      fetchInvoices()
    } catch (err) {
      alert('Erreur : ' + err.message)
    }
  }

  function openSendInvoice(inv) {
    setSendInvPrestation(inv)
    const stored = (() => { try { return JSON.parse(localStorage.getItem('gi_saved_emails') || '[]') } catch(e) { return [] } })()
    const list = Array.isArray(stored) ? stored : []
    setSendInvSavedEmails(list)
    setSendInvEmailTo(list.join('; '))
    setSendInvSubject(`Facture ${inv.invoice_number || '#' + inv.id} — ${inv.analytic_name || ''}`.trim().replace(/ —\s*$/, '') + ` — ${new Date().toLocaleDateString('fr-FR')}`)
    setSendInvOpen(true)
  }

  async function repairInvoicePdf(inv) {
    const ids = Array.isArray(inv.prestation_ids) && inv.prestation_ids.length > 0
      ? inv.prestation_ids
      : (inv.id ? [inv.id] : [])
    if (ids.length === 0) return alert('Impossible d\'identifier les prestations de cette facture')
    if (!inv.invoice_number) return alert('Cette facture n\'a pas de numéro — régénération impossible')
    if (!confirm(`Régénérer le PDF individuel pour la facture ${inv.invoice_number} ?`)) return

    setRepairingInvoiceId(inv.id)
    try {
      const res = await fetch('/api/comptabilite/export-single-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prestation_ids: ids,
          existing_invoice_number: inv.invoice_number,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Erreur lors de la régénération')
      alert(`✅ PDF régénéré pour la facture ${inv.invoice_number}`)
      fetchInvoices()
    } catch (err) {
      alert('❌ Erreur : ' + err.message)
    } finally {
      setRepairingInvoiceId(null)
    }
  }

  async function sendInvoiceEmail() {
    if (!sendInvPrestation) return
    const emailList = sendInvEmailTo.split(';').map(e => e.trim()).filter(Boolean)
    if (emailList.length === 0) return alert('Saisissez au moins une adresse email')
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    for (const e of emailList) {
      if (!emailRegex.test(e)) return alert(`Adresse invalide : ${e}`)
    }
    setSendInvSending(true)
    try {
      const res = await fetch('/api/admin/send-invoice-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prestation_id: sendInvPrestation.id,
          email_to: sendInvEmailTo.trim(),
          subject: sendInvSubject,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur serveur')
      alert(`✅ ${data.message}`)
      setSendInvOpen(false)
      fetchInvoices()
    } catch (err) {
      alert('❌ ' + err.message)
    } finally {
      setSendInvSending(false)
    }
  }

  // Fetch invoices on component mount
  useEffect(() => {
    fetchInvoices()
    fetchPendingCorrectionsCount()
    async function loadAnalytics() {
      try {
        const r = await fetch('/api/analytics')
        if (!r.ok) return
        const d = await r.json()
        setAnalytics(d.items || d || [])
      } catch(e) { /* ignore */ }
    }
    loadAnalytics()
  }, [])

  async function fetchInvoices() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/invoices')
      if (!res.ok) throw new Error('Erreur lors de la récupération des factures')
      const data = await res.json()
      setInvoices(Array.isArray(data) ? data : data.invoices || [])
    } catch (err) {
      setError(err.message)
      setInvoices([])
    } finally {
      setLoading(false)
    }
  }

  const filteredInvoices = (invoices || []).filter(inv => {
    if (!inv) return false
    if (statusFilter !== 'tous' && inv.status !== statusFilter) return false
    if (analyticFilter && String(inv.analytic_id) !== analyticFilter) return false
    const dateVal = (inv.date || inv.created_at || '').slice(0, 10)
    if (filterDateFrom && dateVal < filterDateFrom) return false
    if (filterDateTo && dateVal > filterDateTo) return false
    const query = (searchQuery || '').toLowerCase()
    if (query) {
      const userName = (inv.user_name || '').toLowerCase()
      const company = (inv.company_name || '').toLowerCase()
      const number = inv.invoice_number != null ? inv.invoice_number.toString() : ''
      const email = (inv.email || '').toLowerCase()
      const analytic = (inv.analytic_name || '').toLowerCase()
      if (!userName.includes(query) && !company.includes(query) && !number.includes(query) && !email.includes(query) && !analytic.includes(query)) return false
    }
    return true
  })

  const totalAmount = filteredInvoices.reduce((sum, inv) => sum + (parseFloat(inv.amount)||0) + (parseFloat(inv.expense_amount)||0), 0)
  const stats = {
    total: filteredInvoices.length,
    pending: filteredInvoices.filter(i => ['En attente', "En attente d'envoie", 'pending'].includes(i.status)).length,
    paid: filteredInvoices.filter(i => ['payé', 'Payé', 'paid', 'Validé'].includes(i.status)).length,
    overdue: filteredInvoices.filter(i => i.status === 'Envoyé à la facturation').length
  }

  return (
    <>
    <div className="admin-layout">
      <AdminHeader />
      <div className="admin-container">
        <AdminSidebar />
        <main className="admin-main">
          {/* Header Section */}
          <div style={{marginBottom: 32, display:'flex', justifyContent:'space-between', alignItems:'flex-start'}}>
            <div>
              <h1 style={{fontSize: 28, fontWeight: 700, color:'var(--text)', marginBottom: 8}}>
                💰 Gestion de la Facturation
              </h1>
              <p style={{color: '#6b7280', fontSize: 14}}>
                Gérez vos factures, paiements et relevés de comptes
              </p>
            </div>
            <div style={{display:'flex',gap:10,marginTop:4,flexWrap:'wrap'}}>
              <button
                onClick={() => router.push('/admin/generate-invoices')}
                style={{
                  padding: '12px 22px',
                  background: '#059669',
                  color: 'white',
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 700,
                  boxShadow: '0 2px 6px rgba(5,150,105,0.3)',
                  whiteSpace: 'nowrap',
                }}
              >
                📅 Générer par période
              </button>
              <button
                onClick={openPendingCorrectionsModal}
                style={{
                  padding: '12px 22px',
                  background: pendingCorrectionsCount > 0 ? '#0366d6' : '#6b7280',
                  color: 'white',
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 700,
                  boxShadow: pendingCorrectionsCount > 0 ? '0 2px 6px rgba(3,102,214,0.3)' : '0 2px 6px rgba(107,114,128,0.25)',
                  whiteSpace: 'nowrap',
                  position: 'relative',
                }}
              >
                📋 Corrections en cours
                {pendingCorrectionsCount > 0 && (
                  <span style={{
                    marginLeft: 8,
                    background:'var(--card)',
                    color: '#0366d6',
                    borderRadius: 999,
                    padding: '2px 8px',
                    fontSize: 12,
                    fontWeight: 800,
                  }}>
                    {pendingCorrectionsCount}
                  </span>
                )}
              </button>
              <button
                onClick={openCorrectionWizard}
                style={{
                  padding: '12px 22px',
                  background: '#f59e0b',
                  color: 'white',
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 700,
                  boxShadow: '0 2px 6px rgba(245,158,11,0.3)',
                  whiteSpace: 'nowrap',
                }}
              >
                ⚠️ Correction facture
              </button>
              <button
                onClick={openManualInvoice}
                style={{
                  padding: '12px 22px',
                  background: '#7c3aed',
                  color: 'white',
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 700,
                  boxShadow: '0 2px 6px rgba(124,58,237,0.3)',
                  whiteSpace: 'nowrap',
                }}
              >
                ✍️ Facture manuelle
              </button>
            </div>
          </div>

          {/* Statistics Cards */}
          <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, marginBottom: 32}}>
            <StatCard 
              label="Factures totales" 
              value={stats.total} 
              icon="📊"
              color="#3b82f6"
            />
            <StatCard 
              label="En attente" 
              value={stats.pending} 
              icon="⏳"
              color="#f59e0b"
            />
            <StatCard 
              label="Payées" 
              value={stats.paid} 
              icon="✅"
              color="#10b981"
            />
            <StatCard 
              label="En retard" 
              value={stats.overdue} 
              icon="⚠️"
              color="#ef4444"
            />
            <StatCard 
              label="Montant total" 
              value={`${totalAmount.toFixed(2)} €`} 
              icon="💵"
              color="#8b5cf6"
            />
          </div>

          {/* Filters Section */}
          <div style={{
            background:'var(--card)',
            borderRadius: 8,
            padding: 20,
            marginBottom: 24,
            border: '1px solid #e5e7eb',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
          }}>
            <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16}}>
              {/* Search */}
              <div>
                <label style={{display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color:'var(--text-secondary)'}}>
                  🔍 Rechercher
                </label>
                <input 
                  type="text"
                  placeholder="Nom, email, numéro de facture..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    border: '1px solid #d1d5db',
                    borderRadius: 6,
                    fontSize: 14
                  }}
                />
              </div>

              {/* Status Filter */}
              <div>
                <label style={{display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color:'var(--text-secondary)'}}>
                  📋 Statut
                </label>
                <select 
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    border: '1px solid #d1d5db',
                    borderRadius: 6,
                    fontSize: 14,
                    background:'var(--card)'
                  }}
                >
                  <option value="tous">Tous les statuts</option>
                  <option value="Envoyé à la facturation">Envoyé à la facturation</option>
                  <option value="payé">Payée</option>
                  <option value="En attente">En attente</option>
                  <option value="rejeté">Rejetée</option>
                </select>
              </div>

              {/* Analytic Filter */}
              <div>
                <label style={{display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color:'var(--text-secondary)'}}>
                  📊 Analytique
                </label>
                <select value={analyticFilter} onChange={e => setAnalyticFilter(e.target.value)} style={{width: '100%', padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 14, background:'var(--card)'}}>
                  <option value="">Tous analytiques</option>
                  {analytics.map(a => <option key={a.id} value={String(a.id)}>{a.name}</option>)}
                </select>
              </div>
              {/* Date From */}
              <div>
                <label style={{display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color:'var(--text-secondary)'}}>📅 Du</label>
                <input type="date" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)} style={{width: '100%', padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 14}} />
              </div>
              {/* Date To */}
              <div>
                <label style={{display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color:'var(--text-secondary)'}}>Au</label>
                <input type="date" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)} style={{width: '100%', padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 14}} />
              </div>
            </div>
          </div>

          {/* Invoices Table */}
          <div style={{
            background:'var(--card)',
            borderRadius: 8,
            border: '1px solid #e5e7eb',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            overflow: 'hidden'
          }}>
            {loading ? (
              <div style={{padding: 40, textAlign: 'center', color: '#6b7280'}}>
                <div style={{fontSize: 14}}>⏳ Chargement des factures...</div>
              </div>
            ) : error ? (
              <div style={{padding: 20, background: '#fee2e2', color: '#991b1b', borderRadius: 6, margin: 16}}>
                <strong>❌ Erreur :</strong> {error}
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div style={{padding: 40, textAlign: 'center', color: '#6b7280'}}>
                <div style={{fontSize: 32, marginBottom: 8}}>📭</div>
                <div style={{fontSize: 14}}>Aucune facture trouvée</div>
              </div>
            ) : (
              <div style={{overflowX: 'auto'}}>
                <table style={{width: '100%', borderCollapse: 'collapse'}}>
                  <thead>
                    <tr style={{background:'var(--row-alt)', borderBottom: '2px solid #e5e7eb'}}>
                      <th style={{padding: 12, textAlign: 'left', fontSize: 13, fontWeight: 600, color:'var(--text-secondary)'}}>N° Facture</th>
                      <th style={{padding: 12, textAlign: 'left', fontSize: 13, fontWeight: 600, color:'var(--text-secondary)'}}>Analytique</th>
                      <th style={{padding: 12, textAlign: 'left', fontSize: 13, fontWeight: 600, color:'var(--text-secondary)'}}>Client</th>
                      <th style={{padding: 12, textAlign: 'left', fontSize: 13, fontWeight: 600, color:'var(--text-secondary)'}}>Montant</th>
                      <th style={{padding: 12, textAlign: 'left', fontSize: 13, fontWeight: 600, color:'var(--text-secondary)'}}>Date</th>
                      <th style={{padding: 12, textAlign: 'left', fontSize: 13, fontWeight: 600, color:'var(--text-secondary)'}}>Statut</th>
                      <th style={{padding: 12, textAlign: 'center', fontSize: 13, fontWeight: 600, color:'var(--text-secondary)'}}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInvoices.map((invoice, idx) => {
                      const inv = invoice || {};
                      const displayInvoiceNumber = inv.invoice_number || '—';
                      const displayName = inv.user_name || ((inv.first_name || '') + ' ' + (inv.last_name || '')).trim() || '—';
                      const amountTotal = (parseFloat(inv.amount)||0) + (parseFloat(inv.expense_amount)||0);
                      const amountDisplay = amountTotal > 0 ? amountTotal.toFixed(2) + ' €' : '—';
                      const createdDate = inv.created_at ? new Date(inv.created_at) : null;
                      const createdDisplay = createdDate && !isNaN(createdDate.getTime()) ? createdDate.toLocaleDateString('fr-FR') : '—';
                      const status = inv.status || '—';

                      const isArchive = inv.source === 'disk_archive'
                      const rowKey = inv.invoice_number || inv.id || idx

                      return (
                        <tr key={rowKey} style={{borderBottom: '1px solid #e5e7eb', transition: 'background 0.2s', background: isArchive ? '#fffbeb' : undefined}}>
                          <td style={{padding: 12, fontSize: 13, fontWeight: 600, color:'var(--text)'}}>
                            {displayInvoiceNumber}
                            {isArchive && <span style={{marginLeft:6,fontSize:10,fontWeight:600,color:'#92400e',background:'#fef3c7',padding:'2px 6px',borderRadius:4}}>Archive</span>}
                          </td>
                          <td style={{padding: 12, fontSize: 13, color:'var(--text-secondary)'}}>{inv.analytic_name || '—'}</td>
                          <td style={{padding: 12, fontSize: 13, color:'var(--text-secondary)'}}>
                            <div style={{fontWeight: 500}}>{displayName}</div>
                          </td>
                          <td style={{padding: 12, fontSize: 13, fontWeight: 600, color:'var(--text)'}}>{amountDisplay}</td>
                          <td style={{padding: 12, fontSize: 13, color:'var(--text-secondary)'}}>{createdDisplay}</td>
                          <td style={{padding: 12, fontSize: 13}}><StatusBadge status={status} /></td>
                          <td style={{padding: 12, textAlign: 'center', fontSize: 12}}>
                            <div style={{display: 'flex', gap: 6, justifyContent: 'center'}}>
                              {inv.pdf_url ? (
                                <>
                                  <button type="button" onClick={async () => {
                                    try { await openAuthenticatedUrl(inv.pdf_url) }
                                    catch (e) { alert(e.message || 'Impossible d\'ouvrir le PDF') }
                                  }} style={{padding:'6px 10px',background:'#3b82f6',color:'#fff',borderRadius:4,border:'none',cursor:'pointer',fontSize:11,fontWeight:600}}>Voir</button>
                                  <button type="button" onClick={async () => {
                                    try { await openAuthenticatedUrl(inv.pdf_url, { download: true, filename: 'facture.pdf' }) }
                                    catch (e) { alert(e.message || 'Impossible de télécharger le PDF') }
                                  }} style={{padding:'6px 10px',background:'#6b7280',color:'#fff',borderRadius:4,border:'none',cursor:'pointer',fontSize:11,fontWeight:600}}>Télécharger</button>
                                  <button
                                    onClick={() => inv.id && !isArchive && openSendInvoice(inv)}
                                    disabled={isArchive}
                                    title={isArchive ? 'Archive PDF' : 'Envoyer par email'}
                                    style={{padding:'6px 10px',background:'#059669',color:'#fff',border:'none',borderRadius:4,cursor:inv.id?'pointer':'not-allowed',fontSize:11,fontWeight:600}}
                                    onMouseEnter={e => { if (inv.id) e.currentTarget.style.background='#047857' }}
                                    onMouseLeave={e => { if (inv.id) e.currentTarget.style.background='#059669' }}
                                  >✉️ Envoyer</button>
                                </>
                              ) : (
                                <button
                                  onClick={() => inv.id && repairInvoicePdf(inv)}
                                  disabled={repairingInvoiceId === inv.id}
                                  title="Régénérer le PDF individuel"
                                  style={{padding:'6px 10px',background:repairingInvoiceId===inv.id?'#fde68a':'#f59e0b',color:'#fff',border:'none',borderRadius:4,cursor:repairingInvoiceId===inv.id?'default':'pointer',fontSize:11,fontWeight:600}}
                                >
                                  {repairingInvoiceId === inv.id ? '⏳...' : '🔄 Régénérer PDF'}
                                </button>
                              )}
                              <button
                                onClick={() => inv.id && !isArchive && setEditingInvoice(inv.id)}
                                title={isArchive ? 'Archive PDF — non éditable' : 'Éditer'}
                                disabled={isArchive}
                                style={{
                                  padding: '6px 10px',
                                  background: '#8b5cf6',
                                  color: 'white',
                                  border: 'none',
                                  borderRadius: 4,
                                  cursor: inv.id ? 'pointer' : 'not-allowed',
                                  fontSize: 11,
                                  fontWeight: 600,
                                  transition: 'background 0.2s'
                                }}
                                onMouseEnter={(e) => { if (inv.id) e.target.style.background = '#7c3aed' }}
                                onMouseLeave={(e) => { if (inv.id) e.target.style.background = '#8b5cf6' }}
                              >
                                ✏️
                              </button>
                              <button
                                onClick={() => inv.id && !isArchive && deleteInvoice(inv.id)}
                                title={isArchive ? 'Archive PDF — non supprimable' : 'Supprimer'}
                                disabled={isArchive}
                                style={{
                                  padding: '6px 10px',
                                  background: '#ef4444',
                                  color: 'white',
                                  border: 'none',
                                  borderRadius: 4,
                                  cursor: inv.id ? 'pointer' : 'not-allowed',
                                  fontSize: 11,
                                  fontWeight: 600,
                                  transition: 'background 0.2s'
                                }}
                                onMouseEnter={(e) => { if (inv.id) e.target.style.background = '#dc2626' }}
                                onMouseLeave={(e) => { if (inv.id) e.target.style.background = '#ef4444' }}
                              >
                                🗑️
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>

      {/* Send Individual Invoice Modal */}
      {sendInvOpen && sendInvPrestation && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.6)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1600}}
          onClick={() => !sendInvSending && setSendInvOpen(false)}>
          <div style={{background:'var(--card)',borderRadius:14,width:'95%',maxWidth:480,padding:'28px 32px',boxShadow:'0 24px 64px rgba(0,0,0,0.3)'}}
            onClick={e => e.stopPropagation()}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:22}}>
              <h2 style={{margin:0,fontSize:18,fontWeight:700,color:'var(--text)'}}>✉️ Envoyer la facture</h2>
              <button onClick={() => setSendInvOpen(false)} disabled={sendInvSending}
                style={{border:'none',background:'var(--row-alt)',borderRadius:8,width:32,height:32,cursor:'pointer',fontSize:15,color:'#6b7280'}}>✕</button>
            </div>

            <div style={{padding:'10px 14px',background:'#f0fdf4',border:'1px solid #86efac',borderRadius:8,marginBottom:20,fontSize:13,color:'#065f46'}}>
              📄 <strong>Facture {sendInvPrestation.invoice_number || '#' + sendInvPrestation.id}</strong>
              {sendInvPrestation.analytic_name ? ` — ${sendInvPrestation.analytic_name}` : ''}
            </div>

            <div style={{marginBottom:16}}>
              <label style={{display:'block',fontSize:12,fontWeight:700,color:'var(--text-secondary)',marginBottom:6}}>
                DESTINATAIRE(S) <span style={{color:'#dc2626'}}>*</span>
              </label>
              {sendInvSavedEmails.length > 0 && (
                <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:8}}>
                  {sendInvSavedEmails.map(em => {
                    const active = sendInvEmailTo.split(';').map(s => s.trim()).includes(em)
                    return (
                      <button key={em} onClick={() => {
                        const current = sendInvEmailTo.split(';').map(s => s.trim()).filter(Boolean)
                        setSendInvEmailTo(active ? current.filter(e => e !== em).join('; ') : [...current, em].join('; '))
                      }} style={{padding:'4px 10px',borderRadius:20,border:`1px solid ${active?'#2563eb':'#d1d5db'}`,background:active?'#dbeafe':'#f9fafb',color:active?'#1e40af':'#6b7280',fontSize:11,fontWeight:600,cursor:'pointer'}}>
                        {active ? '✓ ' : '+ '}{em}
                      </button>
                    )
                  })}
                </div>
              )}
              <input
                type="text"
                placeholder="email@exemple.com ; autre@exemple.com"
                value={sendInvEmailTo}
                onChange={e => setSendInvEmailTo(e.target.value)}
                autoFocus
                style={{width:'100%',padding:'11px 14px',border:'2px solid #e5e7eb',borderRadius:8,fontSize:14,boxSizing:'border-box'}}
              />
              <div style={{fontSize:11,color:'#9ca3af',marginTop:4}}>Séparez plusieurs adresses par des points-virgules</div>
            </div>

            <div style={{marginBottom:24}}>
              <label style={{display:'block',fontSize:12,fontWeight:700,color:'var(--text-secondary)',marginBottom:6}}>OBJET</label>
              <input
                type="text"
                value={sendInvSubject}
                onChange={e => setSendInvSubject(e.target.value)}
                style={{width:'100%',padding:'11px 14px',border:'1px solid #e5e7eb',borderRadius:8,fontSize:14,boxSizing:'border-box'}}
              />
            </div>

            <div style={{display:'flex',justifyContent:'flex-end',gap:10}}>
              <button onClick={() => setSendInvOpen(false)} disabled={sendInvSending}
                style={{padding:'10px 20px',background:'var(--row-alt)',border:'none',borderRadius:7,cursor:'pointer',fontSize:14,color:'var(--text-secondary)'}}>
                Annuler
              </button>
              <button onClick={sendInvoiceEmail} disabled={sendInvSending || !sendInvEmailTo.trim()}
                style={{padding:'10px 20px',background:sendInvSending||!sendInvEmailTo.trim()?'#9ca3af':'#059669',color:'#fff',border:'none',borderRadius:7,cursor:sendInvSending||!sendInvEmailTo.trim()?'not-allowed':'pointer',fontSize:14,fontWeight:700}}>
                {sendInvSending ? '⏳ Envoi...' : '✉️ Envoyer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Corrections en cours Modal */}
      {pendingCorrectionsOpen && (
        <div style={{position:'fixed',left:0,top:0,right:0,bottom:0,background:'rgba(0,0,0,0.6)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1450}} onClick={() => setPendingCorrectionsOpen(false)}>
          <div style={{background:'var(--card)',borderRadius:16,width:'95%',maxWidth:720,maxHeight:'88vh',overflow:'hidden',display:'flex',flexDirection:'column',boxShadow:'0 24px 64px rgba(0,0,0,0.25)'}} onClick={e => e.stopPropagation()}>
            <div style={{padding:'20px 24px',borderBottom:'1px solid #e5e7eb',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
              <div>
                <h2 style={{margin:0,fontSize:18,fontWeight:700,color:'var(--text)'}}>📋 Corrections facture en cours</h2>
                <p style={{margin:'6px 0 0',fontSize:13,color:'#6b7280'}}>Avoirs et compléments en attente — seront intégrés à la prochaine génération de facturation</p>
              </div>
              <button onClick={() => setPendingCorrectionsOpen(false)} style={{border:'none',background:'var(--row-alt)',borderRadius:8,width:32,height:32,cursor:'pointer',fontSize:15,color:'#6b7280'}}>✕</button>
            </div>
            <div style={{padding:'16px 24px',overflowY:'auto',flex:1}}>
              {pendingCorrectionsLoading ? (
                <div style={{padding:32,textAlign:'center',color:'#6b7280'}}>⏳ Chargement...</div>
              ) : pendingCorrections.length === 0 ? (
                <div style={{padding:32,textAlign:'center',color:'#6b7280',background:'var(--row-alt)',borderRadius:12}}>
                  ✅ Aucune correction en attente
                </div>
              ) : (
                <div style={{display:'flex',flexDirection:'column',gap:12}}>
                  {pendingCorrections.map((row) => {
                    const isEditing = editingCorrectionId === row.id
                    const isSaving = correctionSavingId === row.id
                    const isDeleting = correctionDeletingId === row.id
                    const isNotifying = correctionNotifyingId === row.id
                    const isNotified = !!row.correction_notified_at
                    return (
                    <div key={row.id} style={{padding:16,border:'1px solid #e5e7eb',borderRadius:12,background: isEditing ? '#fffbeb' : '#fff'}}>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,flexWrap:'wrap'}}>
                        <div>
                          <div style={{fontWeight:700,fontSize:15,color:'var(--text)'}}>
                            {row.adjustment_type === 'complement' ? '➕ Complément' : '➖ Avoir'}
                            <span style={{marginLeft:8,color: row.adjustment_type === 'complement' ? '#16a34a' : '#dc2626'}}>
                              {formatCorrectionAmount(row)}
                            </span>
                          </div>
                          <div style={{fontSize:13,color:'var(--text-secondary)',marginTop:6}}>
                            {row.first_name} {row.last_name}
                            {row.email ? <span style={{color:'#9ca3af'}}> — {row.email}</span> : null}
                          </div>
                        </div>
                        <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
                          <span style={{display:'inline-block',padding:'4px 10px',borderRadius:999,background:'#fef3c7',color:'#92400e',fontSize:12,fontWeight:700}}>
                            En attente facturation
                          </span>
                          {isNotified && (
                            <span style={{display:'inline-block',padding:'4px 10px',borderRadius:999,background:'#dcfce7',color:'#166534',fontSize:12,fontWeight:700}} title={row.correction_notified_by ? `Par ${row.correction_notified_by}` : undefined}>
                              ✉️ Notifié le {new Date(row.correction_notified_at).toLocaleString('fr-FR')}
                            </span>
                          )}
                          {!isEditing && (
                            <>
                              <button type="button" onClick={() => notifyCorrectionUser(row)} disabled={isDeleting || isSaving || isNotifying || !row.email}
                                style={{padding:'6px 12px',background: isNotified ? '#f0fdf4' : '#ecfdf5',color:'#047857',border:`1px solid ${isNotified ? '#86efac' : '#6ee7b7'}`,borderRadius:6,cursor: row.email ? 'pointer' : 'not-allowed',fontSize:12,fontWeight:600,opacity: row.email ? 1 : 0.5}}>
                                {isNotifying ? '...' : isNotified ? 'Renvoyer' : 'Notifier'}
                              </button>
                              <button type="button" onClick={() => startEditCorrection(row)} disabled={isDeleting || isSaving || isNotifying}
                                style={{padding:'6px 12px',background:'#eff6ff',color:'#1d4ed8',border:'1px solid #bfdbfe',borderRadius:6,cursor:'pointer',fontSize:12,fontWeight:600}}>
                                Modifier
                              </button>
                              <button type="button" onClick={() => deleteCorrection(row)} disabled={isDeleting || isSaving || isNotifying}
                                style={{padding:'6px 12px',background:'#fef2f2',color:'#b91c1c',border:'1px solid #fecaca',borderRadius:6,cursor:'pointer',fontSize:12,fontWeight:600}}>
                                {isDeleting ? '...' : 'Supprimer'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isEditing ? (
                        <div style={{marginTop:14,padding:14,background:'var(--card)',borderRadius:10,border:'1px solid #fcd34d',display:'grid',gap:12}}>
                          <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
                            <label style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer',padding:'8px 12px',borderRadius:8,border:editCorrectionType==='complement'?'2px solid #16a34a':'1px solid #d1d5db',background:editCorrectionType==='complement'?'#f0fdf4':'#fff'}}>
                              <input type="radio" name={`corrType-${row.id}`} checked={editCorrectionType==='complement'} onChange={() => setEditCorrectionType('complement')} />
                              Complément (+)
                            </label>
                            <label style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer',padding:'8px 12px',borderRadius:8,border:editCorrectionType==='avoir'?'2px solid #dc2626':'1px solid #d1d5db',background:editCorrectionType==='avoir'?'#fef2f2':'#fff'}}>
                              <input type="radio" name={`corrType-${row.id}`} checked={editCorrectionType==='avoir'} onChange={() => setEditCorrectionType('avoir')} />
                              Avoir (-)
                            </label>
                          </div>
                          <div>
                            <label style={{display:'block',fontSize:12,fontWeight:600,color:'var(--text-secondary)',marginBottom:4}}>Montant (€)</label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={editCorrectionAmount}
                              onChange={e => setEditCorrectionAmount(sanitizeDecimalTyping(e.target.value))}
                              onBlur={() => {
                                const n = parseDecimal(editCorrectionAmount)
                                if (n !== null) setEditCorrectionAmount(formatDecimalInput(n))
                              }}
                              placeholder="ex: 227,50"
                              style={{width:'100%',maxWidth:200,padding:'9px 12px',border:'1px solid #d1d5db',borderRadius:8,fontSize:14,boxSizing:'border-box'}}
                            />
                            <div style={{fontSize:12,color:'#6b7280',marginTop:6}}>
                              Montant qui sera enregistré :{' '}
                              <strong style={{color: editCorrectionType === 'complement' ? '#16a34a' : '#dc2626'}}>
                                {editCorrectionType === 'complement' ? '+' : '-'}
                                {Math.abs(parseDecimal(editCorrectionAmount) || 0).toFixed(2).replace('.', ',')} €
                              </strong>
                            </div>
                          </div>
                          <div>
                            <label style={{display:'block',fontSize:12,fontWeight:600,color:'var(--text-secondary)',marginBottom:4}}>Motif</label>
                            <textarea value={editCorrectionReason} onChange={e => setEditCorrectionReason(e.target.value)} rows={2}
                              style={{width:'100%',padding:'9px 12px',border:'1px solid #d1d5db',borderRadius:8,fontSize:14,boxSizing:'border-box',resize:'vertical'}} />
                          </div>
                          <div style={{display:'flex',gap:8}}>
                            <button type="button" onClick={() => saveEditCorrection(row.id)} disabled={isSaving}
                              style={{padding:'8px 16px',background:isSaving?'#9ca3af':'#059669',color:'#fff',border:'none',borderRadius:6,cursor:'pointer',fontWeight:700,fontSize:13}}>
                              {isSaving ? 'Enregistrement...' : 'Enregistrer'}
                            </button>
                            <button type="button" onClick={cancelEditCorrection} disabled={isSaving}
                              style={{padding:'8px 16px',background:'var(--row-alt)',border:'none',borderRadius:6,cursor:'pointer',fontWeight:500,fontSize:13}}>
                              Annuler
                            </button>
                          </div>
                        </div>
                      ) : (
                      <div style={{marginTop:10,fontSize:13,color:'#6b7280',display:'grid',gap:4}}>
                        <div>Prestation correction : <strong>#{row.id}</strong></div>
                        {row.orig_invoice_number && (
                          <div>Facture d&apos;origine : <strong>{row.orig_invoice_number}</strong></div>
                        )}
                        {row.analytic_name && <div>Analytique : {row.analytic_name}</div>}
                        {row.reason && <div>Motif : {row.reason}</div>}
                        {isNotified && (
                          <div style={{color:'#059669',fontSize:12,fontWeight:600}}>
                            Notification envoyée le {new Date(row.correction_notified_at).toLocaleString('fr-FR')}
                            {row.correction_notified_by ? ` — ${row.correction_notified_by}` : ''}
                          </div>
                        )}
                        <div style={{color:'#9ca3af',fontSize:12}}>
                          Créé le {row.created_at ? new Date(row.created_at).toLocaleString('fr-FR') : '—'}
                        </div>
                      </div>
                      )}
                    </div>
                    )
                  })}
                </div>
              )}
            </div>
            <div style={{padding:'14px 24px',borderTop:'1px solid #e5e7eb',display:'flex',justifyContent:'flex-end',gap:10}}>
              <button onClick={() => setPendingCorrectionsOpen(false)} style={{padding:'9px 16px',background:'var(--row-alt)',border:'none',borderRadius:6,cursor:'pointer',fontWeight:500}}>Fermer</button>
              <button onClick={() => { setPendingCorrectionsOpen(false); openCorrectionWizard() }} style={{padding:'9px 16px',background:'#f59e0b',color:'#fff',border:'none',borderRadius:6,cursor:'pointer',fontWeight:700}}>Nouvelle correction</button>
            </div>
          </div>
        </div>
      )}

      {/* Correction Wizard Modal */}
      {correctionWizardOpen && (
        <div style={{position:'fixed',left:0,top:0,right:0,bottom:0,background:'rgba(0,0,0,0.6)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1500}} onClick={resetCorrectionWizard}>
          <div style={{background:'var(--card)',borderRadius:14,width:'95%',maxWidth:520,maxHeight:'90vh',overflow:'auto',padding:'24px 28px',boxShadow:'0 24px 64px rgba(0,0,0,0.3)'}} onClick={e => e.stopPropagation()}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:18}}>
              <div>
                <h2 style={{margin:0,fontSize:18,fontWeight:700,color:'var(--text)'}}>⚠️ Correction facture</h2>
                <div style={{display:'flex',alignItems:'center',gap:6,marginTop:8}}>
                  {[1,2,3].map(s => (
                    <div key={s} style={{height:4,width:36,borderRadius:2,background:correctionStep>=s?'#f59e0b':'#e5e7eb',transition:'background 0.2s'}} />
                  ))}
                  <span style={{fontSize:11,color:'#9ca3af',marginLeft:4}}>Étape {correctionStep} / 3</span>
                </div>
              </div>
              <button onClick={resetCorrectionWizard} style={{border:'none',background:'var(--row-alt)',borderRadius:8,width:32,height:32,cursor:'pointer',fontSize:15,display:'flex',alignItems:'center',justifyContent:'center'}}>✕</button>
            </div>

            {correctionLoadingData ? (
              <div style={{textAlign:'center',padding:32,color:'#6b7280'}}>⏳ Chargement des prestations...</div>
            ) : (
              <>
                {/* STEP 1: Prestataire */}
                {correctionStep === 1 && (() => {
                  const userIds = [...new Set(correctionAllPrestations.map(p => p.user_id))]
                  const users = userIds.map(uid => {
                    const p = correctionAllPrestations.find(x => x.user_id === uid)
                    return { user_id: uid, name: p?.user_name || p?.email || 'Prestataire #'+uid }
                  }).sort((a,b) => a.name.localeCompare(b.name))
                  return (
                    <div>
                      <p style={{color:'var(--text-secondary)',marginBottom:16,fontSize:14}}>Sélectionnez le prestataire dont vous souhaitez corriger une facture.</p>
                      {correctionAllPrestations.length === 0 ? (
                        <div style={{color:'#6b7280',fontSize:13,padding:16,background:'var(--row-alt)',borderRadius:8,textAlign:'center'}}>Aucune prestation facturée ou payée trouvée.</div>
                      ) : (
                        <div style={{display:'flex',flexDirection:'column',gap:8,maxHeight:320,overflowY:'auto'}}>
                          {users.map(u => (
                            <button key={u.user_id} onClick={() => { setCorrectionSelectedUserId(u.user_id); setCorrectionStep(2) }}
                              style={{padding:'12px 16px',border:'2px solid #e5e7eb',borderRadius:8,background:'var(--card)',cursor:'pointer',textAlign:'left',transition:'all 0.15s'}}
                              onMouseEnter={e => { e.currentTarget.style.borderColor='#f59e0b'; e.currentTarget.style.background='#fffbeb' }}
                              onMouseLeave={e => { e.currentTarget.style.borderColor='#e5e7eb'; e.currentTarget.style.background='#fff' }}
                            >
                              <div style={{fontWeight:700,fontSize:14,color:'var(--text)'}}>👤 {u.name}</div>
                              <div style={{fontSize:12,color:'#6b7280',marginTop:3}}>{correctionAllPrestations.filter(p => p.user_id === u.user_id).length} prestation(s) facturée(s)</div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })()}

                {/* STEP 2: Invoice */}
                {correctionStep === 2 && (() => {
                  const userPrestations = correctionAllPrestations.filter(p => p.user_id === correctionSelectedUserId)
                  const invoices = [...new Set(userPrestations.map(p => p.invoice_number).filter(Boolean))].sort()
                  const userName = userPrestations[0]?.user_name || ''
                  return (
                    <div>
                      <button onClick={() => setCorrectionStep(1)} style={{background:'none',border:'none',cursor:'pointer',color:'#6b7280',fontSize:13,marginBottom:12,padding:0}}>← Retour</button>
                      <p style={{color:'var(--text-secondary)',marginBottom:16,fontSize:14}}>Factures de <strong>{userName}</strong> — sélectionnez celle à corriger.</p>
                      {invoices.length === 0 ? (
                        <div style={{color:'#6b7280',fontSize:13,padding:12,background:'var(--row-alt)',borderRadius:8}}>Aucune facture numérotée trouvée pour ce prestataire.</div>
                      ) : (
                        <div style={{display:'flex',flexDirection:'column',gap:8}}>
                          {invoices.map(inv => {
                            const invPrestations = userPrestations.filter(p => p.invoice_number === inv)
                            const invTotal = invPrestations.reduce((s,p) => s + (parseFloat(p.remuneration)||0), 0)
                            return (
                              <button key={inv} onClick={() => { setCorrectionSelectedInvoice(inv); setCorrectionStep(3) }}
                                style={{padding:'12px 16px',border:'2px solid #e5e7eb',borderRadius:8,background:'var(--card)',cursor:'pointer',textAlign:'left',transition:'all 0.15s'}}
                                onMouseEnter={e => { e.currentTarget.style.borderColor='#f59e0b'; e.currentTarget.style.background='#fffbeb' }}
                                onMouseLeave={e => { e.currentTarget.style.borderColor='#e5e7eb'; e.currentTarget.style.background='#fff' }}
                              >
                                <div style={{fontWeight:700,fontSize:14,color:'var(--text)'}}>📄 Facture {inv}</div>
                                <div style={{fontSize:12,color:'#6b7280',marginTop:4}}>{invPrestations.length} prestation(s) · {invTotal.toFixed(2)}€ total</div>
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })()}

                {/* STEP 3: Prestation + amount/reason */}
                {correctionStep === 3 && (() => {
                  const invPrestations = correctionAllPrestations.filter(p => p.user_id === correctionSelectedUserId && p.invoice_number === correctionSelectedInvoice)
                  return (
                    <div>
                      <button onClick={() => { setCorrectionStep(2); setCorrectionSelectedPrestation(null); setCorrectionAmount(''); setCorrectionReason(''); setCorrectionRemuneration(''); setCorrectionGardeHours(''); setCorrectionSortieHours(''); setCorrectionOvertimeHours('') }} style={{background:'none',border:'none',cursor:'pointer',color:'#6b7280',fontSize:13,marginBottom:12,padding:0}}>← Retour</button>
                      {!correctionSelectedPrestation ? (
                        <>
                          <p style={{color:'var(--text-secondary)',marginBottom:16,fontSize:14}}>Sélectionnez la prestation à corriger.</p>
                          <div style={{display:'flex',flexDirection:'column',gap:8,maxHeight:260,overflowY:'auto'}}>
                            {invPrestations.map(p => (
                              <button key={p.id} onClick={() => fillCorrectionFromPrestation(p)}
                                style={{padding:'12px 16px',border:'2px solid #e5e7eb',borderRadius:8,background:'var(--card)',cursor:'pointer',textAlign:'left',transition:'all 0.15s'}}
                                onMouseEnter={e => { e.currentTarget.style.borderColor='#f59e0b'; e.currentTarget.style.background='#fffbeb' }}
                                onMouseLeave={e => { e.currentTarget.style.borderColor='#e5e7eb'; e.currentTarget.style.background='#fff' }}
                              >
                                <div style={{fontWeight:600,fontSize:13,color:'var(--text)'}}>{p.activity_type || p.analytic_name || 'Prestation #'+p.id}</div>
                                <div style={{fontSize:12,color:'#6b7280',marginTop:3}}>
                                  📅 {p.date ? new Date(p.date).toLocaleDateString('fr-FR') : '-'} &nbsp;·&nbsp;
                                  <strong style={{color:'var(--text)'}}>{(parseFloat(p.remuneration||0)).toFixed(2)}€</strong> &nbsp;·&nbsp;
                                  {p.status}
                                </div>
                              </button>
                            ))}
                          </div>
                        </>
                      ) : (
                        <>
                          <div style={{background:'#fef3c7',borderRadius:8,padding:12,marginBottom:16,fontSize:13,color:'#78350f'}}>
                            Prestation <strong>#{correctionSelectedPrestation.id}</strong>
                            {correctionSelectedPrestation.activity_type ? ` — ${correctionSelectedPrestation.activity_type}` : ''}
                            <br />Facture <strong>{correctionSelectedInvoice}</strong>
                          </div>

                          <p style={{fontWeight:600,margin:'0 0 10px',fontSize:14}}>Saisie manuelle des montants</p>
                          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,marginBottom:14}}>
                            <div>
                              <label style={{display:'block',fontSize:12,fontWeight:600,marginBottom:4}}>Montant total (€) *</label>
                              <input type="text" inputMode="decimal" value={correctionRemuneration} onChange={e => setCorrectionRemuneration(e.target.value)}
                                placeholder="ex: 157.50" style={{width:'100%',padding:'10px 12px',border:'1px solid #d1d5db',borderRadius:6,boxSizing:'border-box'}} />
                            </div>
                            <div>
                              <label style={{display:'block',fontSize:12,fontWeight:600,marginBottom:4}}>Heures garde</label>
                              <input type="text" inputMode="decimal" value={correctionGardeHours} onChange={e => setCorrectionGardeHours(e.target.value)}
                                placeholder="ex: 7" style={{width:'100%',padding:'10px 12px',border:'1px solid #d1d5db',borderRadius:6,boxSizing:'border-box'}} />
                            </div>
                            <div>
                              <label style={{display:'block',fontSize:12,fontWeight:600,marginBottom:4}}>Heures sortie</label>
                              <input type="text" inputMode="decimal" value={correctionSortieHours} onChange={e => setCorrectionSortieHours(e.target.value)}
                                placeholder="ex: 3" style={{width:'100%',padding:'10px 12px',border:'1px solid #d1d5db',borderRadius:6,boxSizing:'border-box'}} />
                            </div>
                            <div>
                              <label style={{display:'block',fontSize:12,fontWeight:600,marginBottom:4}}>Heures supplémentaires</label>
                              <input type="text" inputMode="decimal" value={correctionOvertimeHours} onChange={e => setCorrectionOvertimeHours(e.target.value)}
                                placeholder="ex: 1" style={{width:'100%',padding:'10px 12px',border:'1px solid #d1d5db',borderRadius:6,boxSizing:'border-box'}} />
                            </div>
                          </div>

                          <div style={{marginBottom:14}}>
                            <label style={{display:'block',fontWeight:600,marginBottom:4,fontSize:13}}>Raison *</label>
                            <input type="text" value={correctionReason} onChange={e => setCorrectionReason(e.target.value)}
                              style={{width:'100%',padding:'10px 12px',border:'1px solid #d1d5db',borderRadius:6,boxSizing:'border-box'}} />
                          </div>

                          <div style={{marginBottom:20}}>
                            <button onClick={submitCorrectionManual} disabled={correctionSubmitting}
                              style={{padding:'9px 16px',borderRadius:6,border:'none',background:correctionSubmitting?'#9ca3af':'#0366d6',color:'#fff',cursor:'pointer',fontWeight:700}}>
                              {correctionSubmitting ? '...' : 'Enregistrer la correction'}
                            </button>
                            <p style={{fontSize:12,color:'#6b7280',margin:'8px 0 0'}}>Prise en compte à la prochaine extraction — le PDF actuel n&apos;est pas modifié.</p>
                          </div>

                          <hr style={{border:'none',borderTop:'1px solid #e5e7eb',margin:'16px 0'}} />
                          <p style={{fontWeight:600,margin:'0 0 10px',fontSize:14}}>Régularisation sur la prochaine facture</p>
                          <div style={{display:'flex',gap:8,marginBottom:12,flexWrap:'wrap'}}>
                            <label style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer',padding:'8px 12px',borderRadius:8,border:correctionAdjustmentType==='complement'?'2px solid #16a34a':'1px solid #d1d5db',background:correctionAdjustmentType==='complement'?'#f0fdf4':'#fff'}}>
                              <input type="radio" name="adjTypeF" checked={correctionAdjustmentType==='complement'} onChange={() => setCorrectionAdjustmentType('complement')} />
                              <span style={{fontSize:13}}>Complément — on lui doit</span>
                            </label>
                            <label style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer',padding:'8px 12px',borderRadius:8,border:correctionAdjustmentType==='avoir'?'2px solid #dc2626':'1px solid #d1d5db',background:correctionAdjustmentType==='avoir'?'#fef2f2':'#fff'}}>
                              <input type="radio" name="adjTypeF" checked={correctionAdjustmentType==='avoir'} onChange={() => setCorrectionAdjustmentType('avoir')} />
                              <span style={{fontSize:13}}>Avoir — trop payé</span>
                            </label>
                          </div>
                          <div style={{marginBottom:14}}>
                            <label style={{display:'block',fontWeight:600,marginBottom:4,fontSize:13}}>Montant (€)</label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={correctionAmount}
                              onChange={e => setCorrectionAmount(sanitizeDecimalTyping(e.target.value))}
                              onBlur={() => {
                                const n = parseDec(correctionAmount)
                                if (n !== null) setCorrectionAmount(formatDecimalInput(n))
                              }}
                              placeholder="ex: 227,50"
                              style={{width:'100%',padding:'10px 12px',border:'1px solid #d1d5db',borderRadius:6,boxSizing:'border-box'}}
                            />
                            <div style={{fontSize:12,color:'#6b7280',marginTop:4}}>
                              Sera inscrit comme{' '}
                              <strong style={{color: correctionAdjustmentType === 'complement' ? '#16a34a' : '#dc2626'}}>
                                {correctionAmount
                                  ? `${correctionAdjustmentType === 'complement' ? '+' : '-'}${Math.abs(parseDec(correctionAmount) || 0).toFixed(2).replace('.', ',')}€`
                                  : (correctionAdjustmentType === 'complement' ? '+X,XX€' : '-X,XX€')}
                              </strong>{' '}
                              sur la prochaine facture
                            </div>
                          </div>
                          <div style={{display:'flex',justifyContent:'space-between',gap:8}}>
                            <button onClick={() => { setCorrectionSelectedPrestation(null); setCorrectionAmount(''); setCorrectionReason(''); setCorrectionRemuneration(''); setCorrectionGardeHours(''); setCorrectionSortieHours(''); setCorrectionOvertimeHours(''); setCorrectionAdjustmentType('complement') }} style={{padding:'9px 16px',background:'var(--row-alt)',border:'none',borderRadius:6,cursor:'pointer',fontWeight:500}}>Choisir une autre</button>
                            <button onClick={submitCorrectionAvoir} disabled={correctionSubmitting} style={{padding:'9px 20px',background:correctionSubmitting?'#9ca3af':(correctionAdjustmentType==='complement'?'#16a34a':'#f59e0b'),color:'#fff',border:'none',borderRadius:6,cursor:'pointer',fontWeight:700}}>
                              {correctionSubmitting ? 'Création...' : (correctionAdjustmentType === 'complement' ? 'Créer le complément' : 'Créer l\'avoir')}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )
                })()}
              </>
            )}

            <div style={{marginTop:20,textAlign:'right'}}>
              <button onClick={resetCorrectionWizard} style={{padding:'8px 14px',background:'var(--row-alt)',border:'none',borderRadius:6,cursor:'pointer',color:'var(--text-secondary)',fontSize:13}}>Fermer</button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Invoice Modal */}
      {manualInvoiceOpen && (
        <div style={{position:'fixed',left:0,top:0,right:0,bottom:0,background:'rgba(0,0,0,0.65)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1400}} onClick={() => !manualInvoiceSubmitting && setManualInvoiceOpen(false)}>
          <div style={{background:'var(--card)',borderRadius:16,width:'95%',maxWidth: manualStep===2 ? 660 : 500,maxHeight:'92vh',overflow:'auto',padding:'28px 32px',boxShadow:'0 24px 64px rgba(0,0,0,0.3)',transition:'max-width 0.2s'}} onClick={e => e.stopPropagation()}>

            {/* Header + progress */}
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:22}}>
              <div>
                <h2 style={{margin:0,fontSize:18,fontWeight:700,color:'var(--text)'}}>✍️ Facture manuelle</h2>
                <div style={{display:'flex',alignItems:'center',gap:6,marginTop:10}}>
                  {[1,2,3].map(s => (
                    <div key={s} style={{height:4,width:36,borderRadius:2,background:manualStep>=s?'#7c3aed':'#e5e7eb',transition:'background 0.2s'}} />
                  ))}
                  <span style={{fontSize:11,color:'#9ca3af',marginLeft:4}}>Étape {manualStep} / 3</span>
                </div>
              </div>
              <button onClick={() => setManualInvoiceOpen(false)} disabled={manualInvoiceSubmitting} style={{border:'none',background:'var(--row-alt)',borderRadius:8,width:32,height:32,fontSize:15,cursor:'pointer',color:'#6b7280',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>✕</button>
            </div>

            {/* ── ÉTAPE 1 : Prestataire ── */}
            {manualStep === 1 && (
              <div>
                <p style={{fontSize:13,color:'#6b7280',margin:'0 0 16px'}}>👤 <strong>Qui facture-t-on ?</strong> Recherchez le prestataire.</p>
                <input
                  type="text"
                  placeholder="Nom, prénom ou email..."
                  value={manualUserSearch}
                  onChange={e => setManualUserSearch(e.target.value)}
                  autoFocus
                  style={{width:'100%',padding:'12px 14px',border:'2px solid #e5e7eb',borderRadius:10,fontSize:14,boxSizing:'border-box',outline:'none'}}
                />
                {!selectedManualUser && manualUserSearch.length >= 1 && (
                  <div style={{marginTop:6,border:'1px solid #e5e7eb',borderRadius:10,overflow:'hidden',boxShadow:'0 4px 12px rgba(0,0,0,0.08)',maxHeight:260,overflowY:'auto'}}>
                    {allUsers
                      .filter(u => `${u.first_name||''} ${u.last_name||''} ${u.email||''} ${u.company||''}`.toLowerCase().includes(manualUserSearch.toLowerCase()))
                      .slice(0, 8)
                      .map(u => (
                        <button key={u.id}
                          onClick={() => { setSelectedManualUser(u); setManualUserSearch('') }}
                          style={{width:'100%',display:'flex',alignItems:'center',gap:12,padding:'11px 16px',border:'none',background:'none',cursor:'pointer',borderBottom:'1px solid #f3f4f6',textAlign:'left'}}
                          onMouseEnter={e => e.currentTarget.style.background='#f5f3ff'}
                          onMouseLeave={e => e.currentTarget.style.background='none'}
                        >
                          <div style={{width:34,height:34,borderRadius:'50%',background:'#ede9fe',display:'flex',alignItems:'center',justifyContent:'center',fontSize:13,fontWeight:700,color:'#7c3aed',flexShrink:0}}>
                            {(u.first_name||u.company||u.email||'?')[0].toUpperCase()}
                          </div>
                          <div>
                            <div style={{fontWeight:600,fontSize:14,color:'var(--text)'}}>{u.company || `${u.first_name||''} ${u.last_name||''}`.trim() || u.email}</div>
                            <div style={{fontSize:12,color:'#9ca3af'}}>{u.email}</div>
                          </div>
                        </button>
                      ))
                    }
                  </div>
                )}
                {selectedManualUser && (
                  <div style={{marginTop:12,padding:'14px 16px',background:'#f5f3ff',border:'2px solid #7c3aed',borderRadius:10,display:'flex',alignItems:'center',justifyContent:'space-between'}}>
                    <div style={{display:'flex',alignItems:'center',gap:12}}>
                      <div style={{width:38,height:38,borderRadius:'50%',background:'#7c3aed',display:'flex',alignItems:'center',justifyContent:'center',fontSize:14,fontWeight:700,color:'white',flexShrink:0}}>
                        {(selectedManualUser.first_name||selectedManualUser.company||selectedManualUser.email||'?')[0].toUpperCase()}
                      </div>
                      <div>
                        <div style={{fontWeight:700,fontSize:14,color:'var(--text)'}}>{selectedManualUser.company || `${selectedManualUser.first_name||''} ${selectedManualUser.last_name||''}`.trim()}</div>
                        <div style={{fontSize:12,color:'#6b7280'}}>{selectedManualUser.email}</div>
                      </div>
                    </div>
                    <button onClick={() => setSelectedManualUser(null)} style={{border:'none',background:'#fee2e2',color:'#991b1b',borderRadius:6,padding:'5px 10px',cursor:'pointer',fontSize:12,fontWeight:600}}>Changer</button>
                  </div>
                )}
                <div style={{marginTop:24,display:'flex',justifyContent:'flex-end'}}>
                  <button onClick={() => setManualStep(2)} disabled={!selectedManualUser}
                    style={{padding:'11px 28px',background:selectedManualUser?'#7c3aed':'#e5e7eb',color:selectedManualUser?'white':'#9ca3af',border:'none',borderRadius:8,cursor:selectedManualUser?'pointer':'not-allowed',fontSize:14,fontWeight:700}}>
                    Suivant →
                  </button>
                </div>
              </div>
            )}

            {/* ── ÉTAPE 2 : Analytique ── */}
            {manualStep === 2 && (
              <div>
                <button onClick={() => setManualStep(1)} style={{border:'none',background:'none',color:'#7c3aed',cursor:'pointer',fontSize:13,fontWeight:600,padding:0,marginBottom:14}}>← Retour</button>
                <p style={{fontSize:13,color:'#6b7280',margin:'0 0 14px'}}>📊 <strong>Quelle activité ?</strong> Sélectionnez une analytique ou passez.</p>
                <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:10,maxHeight:320,overflowY:'auto',paddingRight:4}}>
                  {analytics.filter(a => a.is_active !== false).map(a => {
                    const isSel = selectedManualAnalytic?.id === a.id
                    return (
                      <div key={a.id}
                        onClick={() => setSelectedManualAnalytic(isSel ? null : a)}
                        style={{padding:'12px 14px',border:`2px solid ${isSel?'#7c3aed':'#e5e7eb'}`,borderRadius:10,cursor:'pointer',background:isSel?'#f5f3ff':'white',transition:'all 0.15s',boxShadow:isSel?'0 0 0 3px #ede9fe':'none'}}
                        onMouseEnter={e => { if(!isSel){e.currentTarget.style.borderColor='#c4b5fd'} }}
                        onMouseLeave={e => { if(!isSel){e.currentTarget.style.borderColor='#e5e7eb'} }}
                      >
                        <div style={{fontSize:10,fontWeight:700,color:isSel?'#7c3aed':'#9ca3af',marginBottom:4,letterSpacing:'0.05em'}}>{a.code||'—'}</div>
                        <div style={{fontSize:13,fontWeight:700,color:isSel?'#5b21b6':'#1f2937',lineHeight:1.3}}>{a.name}</div>
                        {a.analytic && <div style={{fontSize:11,color:'#6b7280',marginTop:3}}>{a.analytic}</div>}
                      </div>
                    )
                  })}
                </div>
                <div style={{marginTop:20,display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                  <button onClick={() => { setSelectedManualAnalytic(null); goToStep3() }} style={{border:'none',background:'none',color:'#9ca3af',cursor:'pointer',fontSize:13}}>Passer cette étape</button>
                  <button onClick={() => goToStep3()} style={{padding:'11px 28px',background:'#7c3aed',color:'white',border:'none',borderRadius:8,cursor:'pointer',fontSize:14,fontWeight:700}}>Suivant →</button>
                </div>
              </div>
            )}

            {/* ── ÉTAPE 3 : Héures + Tarif ── */}
            {manualStep === 3 && (() => {
              // Compute hours for live preview
              const totDur = manualForm.total_duration ? Number(manualForm.total_duration) : null
              const sortieVal = manualForm.sortie_hours !== '' ? Number(manualForm.sortie_hours) : null
              const simpleVal = manualForm.hours_actual !== '' ? Number(manualForm.hours_actual) : null
              const price = Number(manualForm.unit_price) || 0

              let previewGardeH = 0, previewSortieH = 0, previewOtH = Number(manualForm.overtime_hours)||0
              if (manualType === 'garde') {
                if (totDur !== null && sortieVal !== null) {
                  if (sortieVal <= totDur) { previewGardeH = totDur - sortieVal; previewSortieH = sortieVal }
                  else { previewGardeH = 0; previewSortieH = totDur; previewOtH += sortieVal - totDur }
                } else {
                  previewGardeH = Number(manualForm.garde_hours)||0
                  previewSortieH = sortieVal || 0
                }
              } else {
                previewGardeH = simpleVal || 0
              }
              const totalH = previewGardeH + previewSortieH + previewOtH
              const totalEur = totalH * price

              return (
              <div>
                <button onClick={() => setManualStep(2)} style={{border:'none',background:'none',color:'#7c3aed',cursor:'pointer',fontSize:13,fontWeight:600,padding:0,marginBottom:14}}>← Retour</button>

                {/* Summary chips */}
                <div style={{display:'flex',gap:8,marginBottom:18,flexWrap:'wrap'}}>
                  <div style={{padding:'5px 12px',background:'#f5f3ff',border:'1px solid #c4b5fd',borderRadius:20,fontSize:12,fontWeight:600,color:'#5b21b6'}}>
                    👤 {selectedManualUser?.company || `${selectedManualUser?.first_name||''} ${selectedManualUser?.last_name||''}`.trim()}
                  </div>
                  {selectedManualAnalytic && (
                    <div style={{padding:'5px 12px',background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:20,fontSize:12,fontWeight:600,color:'#1d4ed8'}}>
                      📊 {selectedManualAnalytic.name}
                    </div>
                  )}
                </div>

                {/* Date / Period */}
                {manualType === 'forfait' ? (
                  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:16}}>
                    <div>
                      <label style={{display:'block',fontSize:11,fontWeight:700,color:'#6b7280',marginBottom:6,letterSpacing:'0.06em'}}>📅 PÉRIODE DU *</label>
                      <input type="date" value={manualForm.period_from} onChange={e => setManualForm(f=>({...f,period_from:e.target.value}))}
                        style={{width:'100%',padding:'11px 14px',border:'2px solid #e5e7eb',borderRadius:8,fontSize:14,boxSizing:'border-box'}} />
                    </div>
                    <div>
                      <label style={{display:'block',fontSize:11,fontWeight:700,color:'#6b7280',marginBottom:6,letterSpacing:'0.06em'}}>AU *</label>
                      <input type="date" value={manualForm.period_to} onChange={e => setManualForm(f=>({...f,period_to:e.target.value}))}
                        style={{width:'100%',padding:'11px 14px',border:'2px solid #e5e7eb',borderRadius:8,fontSize:14,boxSizing:'border-box'}} />
                    </div>
                  </div>
                ) : (
                  <div style={{marginBottom:16}}>
                    <label style={{display:'block',fontSize:11,fontWeight:700,color:'#6b7280',marginBottom:6,letterSpacing:'0.06em'}}>📅 DATE DE LA PRESTATION *</label>
                    <input type="date" value={manualForm.date} onChange={e => setManualForm(f=>({...f,date:e.target.value}))}
                      style={{width:'100%',padding:'11px 14px',border:'2px solid #e5e7eb',borderRadius:8,fontSize:14,boxSizing:'border-box'}} />
                  </div>
                )}

                {/* Hours section - identical to ManualHourEntry modal */}
                <div style={{marginBottom:16,padding:14,border:'1px solid #e5e7eb',borderRadius:10,background:'var(--row-alt)'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:14}}>
                    <div style={{fontWeight:700,fontSize:14,color:'var(--text)'}}>📊 Heures de travail</div>
                    {/* Type toggle */}
                    <div style={{display:'flex',gap:4,background:'#e5e7eb',borderRadius:8,padding:3}}>
                      {[['garde','🌙 Garde'],['simple','⏱️ Simple'],['forfait','📋 Forfait']].map(([t,label]) => (
                        <button key={t} onClick={() => setManualType(t)}
                          style={{padding:'5px 14px',border:'none',borderRadius:6,cursor:'pointer',fontSize:12,fontWeight:700,transition:'all 0.15s',
                            background:manualType===t?'white':'transparent',
                            color:manualType===t?'#7c3aed':'#6b7280',
                            boxShadow:manualType===t?'0 1px 3px rgba(0,0,0,0.12)':'none'
                          }}>{label}</button>
                      ))}
                    </div>
                  </div>

                  {manualType === 'garde' ? (
                    <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                      {/* Total duration (optional reference) */}
                      <div style={{padding:10,background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:8}}>
                        <div style={{fontSize:12,color:'#1d4ed8',fontWeight:600,marginBottom:6}}>DURÉE TOTALE (réf.)</div>
                        <input type="number" step="0.25" min="0" placeholder="0"
                          value={manualForm.total_duration}
                          onChange={e => setManualForm(f=>({...f,total_duration:e.target.value}))}
                          style={{width:'100%',padding:'8px 10px',border:'1px solid #bfdbfe',borderRadius:6,fontSize:14,fontWeight:700,background:'var(--card)',boxSizing:'border-box'}} />
                        {manualForm.total_duration && <div style={{fontSize:11,color:'#1d4ed8',marginTop:4}}>Durée de référence</div>}
                      </div>

                      {/* Sortie hours */}
                      <div>
                        <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>HEURES SORTIE</div>
                        <input type="number" step="0.25" min="0" placeholder="0"
                          value={manualForm.sortie_hours}
                          onChange={e => setManualForm(f=>({...f,sortie_hours:e.target.value}))}
                          style={{width:'100%',padding:'8px 10px',border:'1px solid #d1d5db',borderRadius:6,fontSize:14,boxSizing:'border-box'}} />
                      </div>

                      {/* Auto-calc garde if total_duration set */}
                      {totDur !== null && sortieVal !== null ? (
                        sortieVal <= totDur ? (
                          <div style={{padding:10,background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:8}}>
                            <div style={{fontSize:12,color:'#15803d',fontWeight:600,marginBottom:4}}>🧮 HEURES GARDE (calculées)</div>
                            <div style={{fontSize:18,fontWeight:700,color:'#15803d'}}>{(totDur - sortieVal).toFixed(2)}h</div>
                            <div style={{fontSize:11,color:'#15803d'}}>{totDur}h − {sortieVal}h sortie</div>
                          </div>
                        ) : (
                          <div style={{padding:10,background:'#fff7ed',border:'1px solid #fed7aa',borderRadius:8}}>
                            <div style={{fontSize:12,color:'#c2410c',fontWeight:600}}>⚠️ H. SUP AUTO</div>
                            <div style={{fontSize:13,color:'#c2410c'}}>Sortie : {totDur.toFixed(2)}h capée</div>
                            <div style={{fontSize:15,fontWeight:700,color:'#f97316'}}>+{(sortieVal - totDur).toFixed(2)}h supp.</div>
                          </div>
                        )
                      ) : (
                        /* Manual garde input when no total_duration */
                        <div>
                          <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>🌙 HEURES GARDE</div>
                          <input type="number" step="0.25" min="0" placeholder="0"
                            value={manualForm.garde_hours}
                            onChange={e => setManualForm(f=>({...f,garde_hours:e.target.value}))}
                            style={{width:'100%',padding:'8px 10px',border:'1px solid #d1d5db',borderRadius:6,fontSize:14,boxSizing:'border-box'}} />
                        </div>
                      )}

                      {/* Overtime */}
                      <div>
                        <div style={{fontSize:12,color:'#f97316',fontWeight:600,marginBottom:6}}>HEURES SUPP. (manuel)</div>
                        <input type="number" step="0.25" min="0" placeholder="0"
                          value={manualForm.overtime_hours}
                          onChange={e => setManualForm(f=>({...f,overtime_hours:e.target.value}))}
                          style={{width:'100%',padding:'8px 10px',border:'1px solid #fed7aa',borderRadius:6,fontSize:14,boxSizing:'border-box'}} />
                      </div>
                    </div>
                  ) : manualType === 'forfait' ? (
                    /* Forfait mode */
                    <div>
                      <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>MONTANT FORFAIT (€) *</div>
                      <input type="number" min="0" step="0.01" placeholder="Ex : 150.00"
                        value={manualForm.forfait_amount}
                        onChange={e => setManualForm(f=>({...f,forfait_amount:e.target.value}))}
                        style={{width:'100%',padding:'11px 14px',border:'2px solid #e5e7eb',borderRadius:8,fontSize:16,fontWeight:700,boxSizing:'border-box'}} />
                      {manualForm.forfait_amount && Number(manualForm.forfait_amount) > 0 && (
                        <div style={{marginTop:8,padding:'8px 12px',background:'#f0fdf4',border:'1px solid #86efac',borderRadius:8,fontSize:13,color:'#15803d',fontWeight:700}}>
                          Montant forfait : {Number(manualForm.forfait_amount).toFixed(2)} €
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Simple mode */
                    <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                      <div>
                        <div style={{fontSize:12,color:'#6b7280',fontWeight:600,marginBottom:6}}>HEURES RÉELLES</div>
                        <input type="number" step="0.25" min="0" placeholder="0"
                          value={manualForm.hours_actual}
                          onChange={e => setManualForm(f=>({...f,hours_actual:e.target.value}))}
                          style={{width:'100%',padding:'8px 10px',border:'1px solid #d1d5db',borderRadius:6,fontSize:14,boxSizing:'border-box'}} />
                      </div>
                      <div>
                        <div style={{fontSize:12,color:'#f97316',fontWeight:600,marginBottom:6}}>HEURES SUPP.</div>
                        <input type="number" step="0.25" min="0" placeholder="0"
                          value={manualForm.overtime_hours}
                          onChange={e => setManualForm(f=>({...f,overtime_hours:e.target.value}))}
                          style={{width:'100%',padding:'8px 10px',border:'1px solid #fed7aa',borderRadius:6,fontSize:14,boxSizing:'border-box'}} />
                      </div>
                    </div>
                  )}
                </div>

                {manualType !== 'forfait' && (
                  <>
                    {/* Unit price */}
                    <div style={{marginBottom:suggestedRate?8:16}}>
                      <label style={{display:'block',fontSize:11,fontWeight:700,color:'#6b7280',marginBottom:6,letterSpacing:'0.06em'}}>💶 PRIX / HEURE (€) *</label>
                      <input type="number" min="0" step="0.01" placeholder="Ex : 25.50"
                        value={manualForm.unit_price}
                        onChange={e => setManualForm(f=>({...f,unit_price:e.target.value}))}
                        style={{width:'100%',padding:'11px 14px',border:'2px solid #e5e7eb',borderRadius:8,fontSize:14,boxSizing:'border-box'}} />
                    </div>
                    {suggestedRate && !manualForm.unit_price && (
                      <div style={{marginBottom:16,display:'flex',alignItems:'center',gap:8,padding:'8px 12px',background:'var(--thead-bg)',border:'1px solid #fde68a',borderRadius:8}}>
                        <span style={{fontSize:12,color:'#92400e'}}>💡 Taux de l'activité : <strong>{suggestedRate} €/h</strong></span>
                        <button onClick={() => setManualForm(f=>({...f,unit_price:String(suggestedRate)}))} style={{fontSize:11,padding:'3px 10px',background:'#f59e0b',color:'white',border:'none',borderRadius:6,cursor:'pointer',fontWeight:700}}>Utiliser</button>
                      </div>
                    )}
                  </>
                )}

                {/* Live total */}
                {totalH > 0 && price > 0 && (
                  <div style={{marginBottom:16,padding:'10px 14px',background:'#f0fdf4',border:'1px solid #86efac',borderRadius:8}}>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                      <span style={{fontSize:13,color:'#15803d'}}>Total estimé</span>
                      <strong style={{fontSize:20,color:'#15803d'}}>{totalEur.toFixed(2)} €</strong>
                    </div>
                    {manualType === 'garde' ? (
                      <div style={{fontSize:11,color:'#15803d',marginTop:4,display:'flex',gap:8,flexWrap:'wrap'}}>
                        {previewGardeH>0 && <span>{previewGardeH.toFixed(2)}h garde</span>}
                        {previewSortieH>0 && <span>+ {previewSortieH.toFixed(2)}h sortie</span>}
                        {previewOtH>0 && <span>+ {previewOtH.toFixed(2)}h supp.</span>}
                        <span>× {price} €/h</span>
                      </div>
                    ) : (
                      <div style={{fontSize:11,color:'#15803d',marginTop:4}}>{previewGardeH.toFixed(2)}h réelles{previewOtH>0?` + ${previewOtH.toFixed(2)}h supp.`:''} × {price} €/h</div>
                    )}
                  </div>
                )}

                {/* Comments */}
                <div style={{marginBottom:20}}>
                  <label style={{display:'block',fontSize:11,fontWeight:700,color:'#6b7280',marginBottom:6,letterSpacing:'0.06em'}}>💬 NOTE (optionnel)</label>
                  <textarea placeholder="Commentaire interne..." value={manualForm.comments} onChange={e=>setManualForm(f=>({...f,comments:e.target.value}))} rows={2}
                    style={{width:'100%',padding:'10px 14px',border:'1px solid #e5e7eb',borderRadius:8,fontSize:13,resize:'vertical',boxSizing:'border-box',fontFamily:'inherit'}} />
                </div>

                <button onClick={submitManualInvoice} disabled={manualInvoiceSubmitting}
                  style={{width:'100%',padding:'13px',background:manualInvoiceSubmitting?'#9ca3af':'#7c3aed',color:'white',border:'none',borderRadius:10,cursor:manualInvoiceSubmitting?'not-allowed':'pointer',fontSize:15,fontWeight:700,boxShadow:'0 4px 12px rgba(124,58,237,0.3)'}}>
                  {manualInvoiceSubmitting ? '⏳ Génération en cours...' : '📄 Générer la facture PDF'}
                </button>
              </div>
              )
            })()}

          </div>
        </div>
      )}
    </>
  )
}

function StatCard({ label, value, icon, color }) {
  return (
    <div style={{
      background:'var(--card)',
      border: `2px solid ${color}20`,
      borderRadius: 8,
      padding: 20,
      boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
    }}>
      <div style={{fontSize: 24, marginBottom: 8}}>{icon}</div>
      <div style={{fontSize: 12, color: '#6b7280', marginBottom: 6}}>{label}</div>
      <div style={{fontSize: 20, fontWeight: 700, color}}>
        {value}
      </div>
    </div>
  )
}

function StatusBadge({ status }) {
  const statusConfig = {
    'Envoyé à la facturation': { bg: '#dbeafe', color: '#1e40af', label: '📤 Envoyé à la facturation' },
    "En attente d'envoie": { bg: '#fef3c7', color: '#92400e', label: "⏳ En attente d'envoi" },
    'En attente': { bg: '#fef3c7', color: '#92400e', label: '⏳ En attente' },
    'payé': { bg: '#dcfce7', color: '#166534', label: '✅ Payée' },
    'Payé': { bg: '#dcfce7', color: '#166534', label: '✅ Payée' },
    'rejeté': { bg: '#fee2e2', color: '#991b1b', label: '❌ Rejetée' },
    'Rejeté': { bg: '#fee2e2', color: '#991b1b', label: '❌ Rejetée' },
    'Validé': { bg: '#dcfce7', color: '#166534', label: '✅ Validé' },
    'pending': { bg: '#fef3c7', color: '#92400e', label: '⏳ En attente' },
    'paid': { bg: '#dcfce7', color: '#166534', label: '✅ Payée' },
  }
  const config = statusConfig[status] || { bg: '#f3f4f6', color:'var(--text-secondary)', label: status || '—' }
  return (
    <span style={{background: config.bg, color: config.color, padding: '4px 8px', borderRadius: 4, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap'}}>
      {config.label}
    </span>
  )
}
