import React, { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/router'
import AdminHeader from '../../components/AdminHeader'
import AdminSidebar from '../../components/AdminSidebar'
import { openAuthenticatedUrl, AuthenticatedPdfIframe } from '../../hooks/useAuthenticatedBlobUrl'

function loadSavedEmails() {
  try {
    const stored = JSON.parse(localStorage.getItem('gi_saved_emails') || '[]')
    if (Array.isArray(stored)) {
      return stored.map(e => String(e || '').trim()).filter(Boolean)
    }
    if (typeof stored === 'string' && stored.trim()) {
      return stored.split(/[;,]+/).map(e => e.trim()).filter(Boolean)
    }
  } catch (e) { /* ignore */ }
  return []
}

export default function GenerateInvoicesPage() {
  const router = useRouter()

  // Prestations
  const [prestations, setPrestations] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Filters
  const [filterStatus, setFilterStatus] = useState('sent_to_billing')
  const [searchQuery, setSearchQuery] = useState('')
  const [filterDateFrom, setFilterDateFrom] = useState('')
  const [filterDateTo, setFilterDateTo] = useState('')
  const [filterAnalytic, setFilterAnalytic] = useState('')
  const [analytics, setAnalytics] = useState([])

  // Export state
  const [exportingAll, setExportingAll] = useState(false)
  const [exportingIds, setExportingIds] = useState({})

  // Export progress modal
  const [exportProgressOpen, setExportProgressOpen] = useState(false)
  const [exportPhase, setExportPhase] = useState(null) // generating | review | finalizing | done | error
  const [exportProgressTotal, setExportProgressTotal] = useState(0)
  const [exportProgressCurrent, setExportProgressCurrent] = useState(0)
  const [exportProgressCurrentName, setExportProgressCurrentName] = useState('')
  const [exportProgressError, setExportProgressError] = useState(null)
  const [exportProgressDownloadUrl, setExportProgressDownloadUrl] = useState(null)
  const [exportProgressFilename, setExportProgressFilename] = useState('')
  const [exportPreviewItems, setExportPreviewItems] = useState([])
  const [exportPreviewIndex, setExportPreviewIndex] = useState(0)
  const [exportPendingFinalize, setExportPendingFinalize] = useState(null)
  const [previewActionLoading, setPreviewActionLoading] = useState(false)
  const [missingRelated, setMissingRelated] = useState([])
  const [missingRelatedLoading, setMissingRelatedLoading] = useState(false)
  const [correctModalOpen, setCorrectModalOpen] = useState(false)
  const [correctFormPrestations, setCorrectFormPrestations] = useState([])
  const [correctOriginalPrestations, setCorrectOriginalPrestations] = useState([])
  const [correctActiveCell, setCorrectActiveCell] = useState(null) // `${id}:${field}`
  const [correctReason, setCorrectReason] = useState('')
  const [correctTargetIndex, setCorrectTargetIndex] = useState(null)
  const [recompiling, setRecompiling] = useState(false)
  const [recompilingByAnalytic, setRecompilingByAnalytic] = useState(false)
  const [recompilingAll, setRecompilingAll] = useState(false)

  // Revert-to-billing modal
  const [revertModalOpen, setRevertModalOpen] = useState(false)
  const [revertInvoices, setRevertInvoices] = useState([]) // [{ invoice_number, count }]
  const [revertLoadingInvoices, setRevertLoadingInvoices] = useState(false)
  const [revertFrom, setRevertFrom] = useState('')
  const [revertTo, setRevertTo] = useState('')
  const [reverting, setReverting] = useState(false)

  // Compiled PDFs history
  const [exportFiles, setExportFiles] = useState([])
  const [loadingFiles, setLoadingFiles] = useState(false)

  // Send email
  const [sendEmailOpen, setSendEmailOpen] = useState(false)
  const [emailTarget, setEmailTarget] = useState(null) // { url, filename }
  const [emailTo, setEmailTo] = useState('')
  const [emailSubject, setEmailSubject] = useState('')
  const [sendingEmail, setSendingEmail] = useState(false)

  // Settings — saved emails
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [savedEmails, setSavedEmails] = useState([])
  const [settingsInput, setSettingsInput] = useState('')

  useEffect(() => {
    setSavedEmails(loadSavedEmails())
  }, [])

  function persistEmails(list) {
    setSavedEmails(list)
    localStorage.setItem('gi_saved_emails', JSON.stringify(list))
  }

  function toggleSavedEmail(em) {
    const current = emailTo.split(';').map(s => s.trim()).filter(Boolean)
    if (current.includes(em)) {
      setEmailTo(current.filter(e => e !== em).join('; '))
    } else {
      setEmailTo([...current, em].join('; '))
    }
  }

  function addSavedEmail() {
    const email = settingsInput.trim()
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!email || !emailRegex.test(email)) return alert('Adresse email invalide')
    if (savedEmails.includes(email)) return
    persistEmails([...savedEmails, email])
    setSettingsInput('')
  }

  function removeSavedEmail(email) {
    persistEmails(savedEmails.filter(e => e !== email))
  }

  // Load analytics list
  useEffect(() => {
    async function loadAnalytics() {
      try {
        const r = await fetch('/api/analytics')
        if (!r.ok) return
        const d = await r.json()
        setAnalytics(d.items || d || [])
      } catch (e) { /* ignore */ }
    }
    loadAnalytics()
  }, [])

  // Fetch prestations when filters change
  useEffect(() => {
    fetchPrestations()
  }, [filterStatus, filterDateFrom, filterDateTo])

  // Load compiled PDFs history
  useEffect(() => {
    fetchExportFiles()
  }, [])

  // Pendant la validation : détecter les demandes manquantes (même prestataire + analytique)
  useEffect(() => {
    if (exportPhase !== 'review') {
      setMissingRelated([])
      setMissingRelatedLoading(false)
      return
    }
    const item = exportPreviewItems[exportPreviewIndex]
    if (!item?.user_id) {
      setMissingRelated([])
      return
    }
    let cancelled = false
    ;(async () => {
      setMissingRelatedLoading(true)
      try {
        const r = await fetch('/api/comptabilite/missing-related-prestations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: item.user_id,
            analytic_id: item.analytic_id,
            exclude_ids: item.prestation_ids || [],
            date_from: filterDateFrom || item.date_from || null,
            date_to: filterDateTo || item.date_to || null,
          }),
        })
        if (cancelled) return
        if (!r.ok) {
          setMissingRelated([])
          return
        }
        const d = await r.json()
        setMissingRelated(d.missing || [])
      } catch (_) {
        if (!cancelled) setMissingRelated([])
      } finally {
        if (!cancelled) setMissingRelatedLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [exportPhase, exportPreviewIndex, exportPreviewItems, filterDateFrom, filterDateTo])

  async function fetchPrestations() {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      params.append('status', filterStatus === 'all' ? 'all' : filterStatus)
      if (filterDateFrom) params.append('date_from', filterDateFrom)
      if (filterDateTo) params.append('date_to', filterDateTo)
      const res = await fetch(`/api/comptabilite/prestations?${params.toString()}`)
      if (!res.ok) throw new Error('Erreur lors de la récupération')
      const data = await res.json()
      setPrestations(Array.isArray(data) ? data : data.prestations || [])
    } catch (err) {
      setError(err.message)
      setPrestations([])
    } finally {
      setLoading(false)
    }
  }

  async function fetchExportFiles() {
    setLoadingFiles(true)
    try {
      const res = await fetch('/api/admin/list-exports')
      const data = await res.json()
      setExportFiles(data.files || [])
    } catch (e) {
      setExportFiles([])
    } finally {
      setLoadingFiles(false)
    }
  }

  // Computed
  const safePrestations = (prestations || []).filter(Boolean)

  const analyticOptions = Array.from(
    safePrestations.reduce((map, p) => {
      const id = p.analytic_id != null ? String(p.analytic_id) : 'unassigned'
      const name = p.analytic_name || 'Non assigné'
      if (!map.has(id)) map.set(id, name)
      return map
    }, new Map())
  ).sort((a, b) => a[1].localeCompare(b[1]))

  const filteredPrestations = safePrestations.filter(p => {
    const query = (searchQuery || '').toLowerCase()
    const matchSearch = !query || [p.user_name, p.first_name, p.last_name, p.email, p.activity_type, p.analytic_name]
      .some(v => (v || '').toString().toLowerCase().includes(query))
    const dateVal = (p.date || p.created_at || '').slice(0, 10)
    const matchFrom = !filterDateFrom || dateVal >= filterDateFrom
    const matchTo = !filterDateTo || dateVal <= filterDateTo
    const matchAnalytic = !filterAnalytic || (
      filterAnalytic === 'unassigned' ? p.analytic_id == null : String(p.analytic_id) === filterAnalytic
    )
    return matchSearch && matchFrom && matchTo && matchAnalytic
  })

  function isBillablePending(p) {
    if (p.status !== 'sent_to_billing' && p.status !== 'Envoyé à la facturation') return false
    return !String(p.invoice_number || '').trim()
  }

  function isInterruptedExport(p) {
    if (p.status !== 'sent_to_billing' && p.status !== 'Envoyé à la facturation') return false
    return !!String(p.invoice_number || '').trim()
  }

  const pendingCount = filteredPrestations.filter(isBillablePending).length
  const pendingAmount = filteredPrestations.filter(isBillablePending).reduce((s, p) => s + (parseFloat(p.remuneration) || 0), 0)
  const interruptedItems = filteredPrestations.filter(isInterruptedExport)
  const interruptedCount = interruptedItems.length

  async function releaseInterruptedExports() {
    if (!interruptedItems.length) return
    if (!confirm(`Libérer ${interruptedItems.length} demande(s) bloquée(s) par un export interrompu ?\nElles redeviendront exportables (numéro de facture retiré).`)) return
    try {
      const r = await fetch('/api/comptabilite/rollback-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prestation_ids: interruptedItems.map(p => p.id) }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || d.message || 'Rollback échoué')
      alert(`${d.rolled_back || interruptedItems.length} demande(s) libérée(s).`)
      await fetchPrestations()
    } catch (e) {
      alert('Erreur: ' + (e.message || 'inconnue'))
    }
  }

  function resetExportModal() {
    setExportProgressOpen(false)
    setExportPhase(null)
    setExportProgressTotal(0)
    setExportProgressCurrent(0)
    setExportProgressCurrentName('')
    setExportProgressError(null)
    setExportProgressDownloadUrl(null)
    setExportProgressFilename('')
    setExportPreviewItems([])
    setExportPreviewIndex(0)
    setExportPendingFinalize(null)
    setPreviewActionLoading(false)
    setMissingRelated([])
    setMissingRelatedLoading(false)
    setCorrectModalOpen(false)
    setCorrectFormPrestations([])
    setCorrectOriginalPrestations([])
    setCorrectActiveCell(null)
    setCorrectReason('')
    setCorrectTargetIndex(null)
  }

  function snapshotPrestation(p) {
    const isMed = String(p.user_role || '').toUpperCase().includes('MED')
    const gardeH = Number(p.garde_hours || 0)
    const sortieH = Number(p.sortie_hours || 0)
    const baseH = Number(p.hours_actual || 0)
    const storedTotal = isMed
      ? Number(p.remuneration_med || p.remuneration_infi || 0)
      : Number(p.remuneration_infi || p.remuneration_med || 0)
    const sortieRate = isMed
      ? Number(p.remuneration_sortie_med || p.act_sortie_med || p.remuneration_sortie_infi || p.act_sortie_infi || 0)
      : Number(p.remuneration_sortie_infi || p.act_sortie_infi || p.remuneration_sortie_med || p.act_sortie_med || 0)
    let hourlyRate = isMed
      ? Number(p.act_garde_med || p.act_garde_infi || 0)
      : Number(p.act_garde_infi || p.act_garde_med || 0)

    // Dériver le taux depuis le montant actuel / heures actuelles (jamais l'inverse à l'édition)
    if (gardeH > 0) {
      const sortieAmt = +(sortieRate * sortieH).toFixed(2)
      if (storedTotal > 0 && storedTotal >= sortieAmt - 0.01) {
        hourlyRate = Number(((storedTotal - sortieAmt) / gardeH).toFixed(2))
      }
    } else if (baseH > 0 && storedTotal > 0) {
      hourlyRate = Number((storedTotal / baseH).toFixed(2))
    }

    return {
      id: p.id,
      date: p.date,
      activity_type: p.activity_type || p.ebrigade_activity_name || '',
      user_role: p.user_role || '',
      garde_hours: p.garde_hours ?? '',
      sortie_hours: p.sortie_hours ?? '',
      overtime_hours: p.overtime_hours ?? '',
      hours_actual: p.hours_actual ?? '',
      hourly_rate: hourlyRate || '',
      sortie_rate: sortieRate || '',
      remuneration: storedTotal || p.remuneration || '',
      expense_amount: p.expense_amount ?? '',
      travel_allowance: p.travel_allowance ?? '',
    }
  }

  function numCorrect(v) {
    if (v === null || v === undefined || v === '') return 0
    const n = Number(String(v).replace(',', '.'))
    return Number.isFinite(n) ? n : 0
  }

  /** Montant = taux fixes × heures (le taux ne doit jamais être recalculé ici). */
  function recomputeCorrectRemuneration(row) {
    const gardeH = numCorrect(row.garde_hours)
    const sortieH = numCorrect(row.sortie_hours)
    const baseH = numCorrect(row.hours_actual)
    const hourly = numCorrect(row.hourly_rate)
    const sortieRate = numCorrect(row.sortie_rate)
    if (gardeH > 0 || sortieH > 0) {
      return +((hourly * gardeH) + (sortieRate * sortieH)).toFixed(2)
    }
    if (baseH > 0) {
      return +(hourly * baseH).toFixed(2)
    }
    return row.remuneration
  }

  function updateCorrectFormField(prestationId, field, value) {
    setCorrectFormPrestations(rows =>
      rows.map(r => {
        if (r.id !== prestationId) return r
        const next = { ...r, [field]: value }
        // Heures ou taux changent → on met à jour UNIQUEMENT le montant (taux inchangés si on touche les heures)
        if (['hourly_rate', 'sortie_rate', 'garde_hours', 'sortie_hours', 'hours_actual'].includes(field)) {
          next.remuneration = recomputeCorrectRemuneration(next)
        }
        return next
      })
    )
  }

  async function regeneratePreviewInvoice(index, item, prestationsSnapshot) {
    const res = await fetch('/api/comptabilite/export-single-invoice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prestation_ids: item.prestation_ids,
        existing_invoice_number: item.invoice_number,
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.message || data.error || 'Erreur régénération PDF')

    setExportPreviewItems(items => items.map((it, i) => (
      i === index
        ? {
            ...it,
            filename: data.filename,
            user_pdf_url: data.user_pdf_url,
            invoice_number: data.invoice_number,
            user_name: data.user_name || it.user_name,
            user_email: data.user_email ?? it.user_email,
            prestations: prestationsSnapshot || it.prestations,
            corrected: true,
          }
        : it
    )))

    setExportPendingFinalize(prev => {
      if (!prev) return prev
      const oldFilename = item.filename
      const filenames = prev.filenames.map(f => (f === oldFilename ? data.filename : f))
      return { ...prev, filenames }
    })
  }

  async function excludePreviewInvoice(index) {
    const item = exportPreviewItems[index]
    if (!item) return
    if (!confirm(`Exclure la facture ${item.invoice_number} (${item.user_name}) du lot ?\n\nElle restera « À facturer » sans numéro.`)) return

    setPreviewActionLoading(true)
    try {
      await rollbackExportedPrestations(item.prestation_ids)
      const newItems = exportPreviewItems.filter((_, i) => i !== index)
      const newFilenames = (exportPendingFinalize?.filenames || []).filter(f => f !== item.filename)
      const excluded = new Set(item.prestation_ids || [])
      const newIds = (exportPendingFinalize?.prestationIds || []).filter(id => !excluded.has(id))

      if (newItems.length === 0) {
        alert('Toutes les factures ont été exclues. Export annulé.')
        resetExportModal()
        await fetchPrestations()
        return
      }

      setExportPreviewItems(newItems)
      setExportPendingFinalize(prev => prev ? { ...prev, filenames: newFilenames, prestationIds: newIds } : null)
      setExportPreviewIndex(Math.min(index, newItems.length - 1))
      await fetchPrestations()
    } catch (err) {
      alert('❌ ' + err.message)
    } finally {
      setPreviewActionLoading(false)
    }
  }

  function openCorrectModal(index) {
    const item = exportPreviewItems[index]
    if (!item) return
    const snap = (item.prestations || []).map(p => ({ ...p }))
    setCorrectTargetIndex(index)
    setCorrectFormPrestations(snap.map(p => ({ ...p })))
    setCorrectOriginalPrestations(snap.map(p => ({ ...p })))
    setCorrectActiveCell(null)
    setCorrectReason('')
    setCorrectModalOpen(true)
  }

  function isCorrectFieldDirty(prestationId, field) {
    const cur = correctFormPrestations.find(p => p.id === prestationId)
    const orig = correctOriginalPrestations.find(p => p.id === prestationId)
    if (!cur || !orig) return false
    return String(cur[field] ?? '') !== String(orig[field] ?? '')
  }

  function getCorrectDirtyFields(prestationId) {
    return CORRECT_FIELD_OPTIONS
      .map(([field]) => field)
      .filter(field => isCorrectFieldDirty(prestationId, field))
  }

  function getCorrectDirtyCount() {
    return correctFormPrestations.reduce((n, p) => n + getCorrectDirtyFields(p.id).length, 0)
  }

  async function submitCorrectPreview() {
    if (correctTargetIndex == null) return
    const item = exportPreviewItems[correctTargetIndex]
    if (!item) return

    const updates = correctFormPrestations
      .map(p => {
        const dirty = getCorrectDirtyFields(p.id)
        if (!dirty.length) return null
        const row = { id: p.id }
        for (const field of dirty) row[field] = p[field]
        // Si on touche les heures, on envoie aussi les taux (ancrage) pour que le serveur
        // recalcule montant = taux × heures sans dériver un nouveau taux.
        const hoursTouched = dirty.some(f => ['garde_hours', 'sortie_hours', 'hours_actual'].includes(f))
        if (hoursTouched) {
          row.hourly_rate = p.hourly_rate
          row.sortie_rate = p.sortie_rate
          row.remuneration = recomputeCorrectRemuneration(p)
        }
        return row
      })
      .filter(Boolean)

    if (!updates.length) {
      alert('Aucune valeur modifiée. Cliquez une ligne pour corriger (ex. heures garde, montant…).')
      return
    }

    setPreviewActionLoading(true)
    try {
      const editRes = await fetch('/api/comptabilite/preview-edit-prestations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates, reason: correctReason }),
      })
      const editData = await editRes.json().catch(() => ({}))
      if (!editRes.ok) throw new Error(editData.message || editData.error || 'Erreur correction')

      await regeneratePreviewInvoice(correctTargetIndex, item, correctFormPrestations.map(p => ({ ...p })))

      setCorrectModalOpen(false)
      setCorrectTargetIndex(null)
      setCorrectActiveCell(null)
      await fetchPrestations()
    } catch (err) {
      alert('❌ ' + err.message)
    } finally {
      setPreviewActionLoading(false)
    }
  }

  async function rollbackExportedPrestations(prestationIds) {
    if (!prestationIds?.length) return
    await fetch('/api/comptabilite/rollback-export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prestation_ids: prestationIds }),
    })
  }

  async function cancelExportPreview() {
    if (exportPhase === 'done') {
      resetExportModal()
      return
    }
    if (exportPhase === 'review') {
      if (!confirm('Annuler l\'export ? Les numéros de facture générés seront effacés.')) return
      try {
        await rollbackExportedPrestations(exportPendingFinalize?.prestationIds)
        await fetchPrestations()
      } catch (err) {
        console.error('[generate-invoices] cancel rollback failed', err)
      }
    }
    resetExportModal()
  }

  async function confirmExportFinalize() {
    if (!exportPendingFinalize) return

    // Before finalizing, scan all preview invoices for missing related demandes (same user + analytic)
    try {
      const alerts = []
      for (const item of exportPreviewItems) {
        if (!item.user_id) continue
        const r = await fetch('/api/comptabilite/missing-related-prestations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: item.user_id,
            analytic_id: item.analytic_id,
            exclude_ids: item.prestation_ids || [],
            date_from: filterDateFrom || item.date_from || null,
            date_to: filterDateTo || item.date_to || null,
          }),
        })
        if (!r.ok) continue
        const d = await r.json()
        if (d.count > 0) {
          alerts.push(`${item.user_name} (${item.analytic_name || 'analytique'}) : ${d.count} demande(s) absente(s)`)
        }
      }
      if (alerts.length) {
        const ok = confirm(
          `Attention — prestations manquantes détectées sur cette analytique :\n\n` +
          alerts.slice(0, 8).join('\n') +
          (alerts.length > 8 ? `\n… et ${alerts.length - 8} autre(s)` : '') +
          `\n\nValider quand même la compilation ?`
        )
        if (!ok) return
      }
    } catch (_) { /* fail open */ }

    setExportPhase('finalizing')
    setExportProgressCurrentName('Compilation en cours...')
    try {
      const finalRes = await fetch('/api/comptabilite/finalize-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pdf_filenames: exportPendingFinalize.filenames,
          all_prestation_ids: exportPendingFinalize.prestationIds,
          analytic_name: exportPendingFinalize.analyticName || '',
        }),
      })
      if (!finalRes.ok) {
        const e = await finalRes.json().catch(() => ({}))
        throw new Error(e.error || 'Erreur lors de la finalisation')
      }
      const finalData = await finalRes.json()
      const emails = loadSavedEmails()
      setExportProgressDownloadUrl(finalData.download_url)
      setExportProgressFilename(finalData.compilation_filename)
      setSavedEmails(emails)
      setEmailTo(emails.join('; '))
      setEmailSubject(`Compilation de factures — ${new Date().toLocaleDateString('fr-FR')}`)
      setEmailTarget({ url: finalData.download_url, filename: finalData.compilation_filename })
      setExportPhase('done')
      await fetchExportFiles()
      await fetchPrestations()
    } catch (err) {
      setExportProgressError(err.message)
      setExportPhase('error')
    }
  }

  // Helper : génère les PDF puis affiche la prévisualisation avant finalisation
  async function exportWithProgress(groups, analyticName) {
    setExportProgressOpen(true)
    setExportPhase('generating')
    setExportProgressTotal(groups.length)
    setExportProgressCurrent(0)
    setExportProgressCurrentName('')
    setExportProgressError(null)
    setExportProgressDownloadUrl(null)
    setExportProgressFilename('')
    setExportPreviewItems([])
    setExportPreviewIndex(0)
    setExportPendingFinalize(null)
    setMissingRelated([])
    setMissingRelatedLoading(false)

    const exportedPrestationIds = []
    const previewItems = []
    const filenames = []
    try {
      for (let i = 0; i < groups.length; i++) {
        const userPrestations = groups[i]
        const f = userPrestations[0]
        const name = f.company_name ||
          [f.first_name, f.last_name].filter(Boolean).join(' ') ||
          f.email || `Utilisateur ${i + 1}`
        setExportProgressCurrent(i + 1)
        setExportProgressCurrentName(name)

        const res = await fetch('/api/comptabilite/export-single-invoice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prestation_ids: userPrestations.map(p => p.id) }),
        })
        if (!res.ok) {
          const e = await res.json().catch(() => ({}))
          throw new Error(e.message || e.error || `Erreur pour ${name}`)
        }
        const data = await res.json()
        filenames.push(data.filename)
        exportedPrestationIds.push(...userPrestations.map(p => p.id))
        previewItems.push({
          filename: data.filename,
          user_pdf_url: data.user_pdf_url,
          invoice_number: data.invoice_number,
          user_name: data.user_name || name,
          user_email: data.user_email,
          user_id: f.user_id || null,
          analytic_id: f.analytic_id ?? null,
          prestation_count: userPrestations.length,
          prestation_ids: userPrestations.map(p => p.id),
          prestations: userPrestations.map(snapshotPrestation),
          analytic_name: userPrestations[0]?.analytic_name || analyticName || '',
          date_from: userPrestations.map(p => (p.date || '').slice(0, 10)).filter(Boolean).sort()[0] || null,
          date_to: userPrestations.map(p => (p.date || '').slice(0, 10)).filter(Boolean).sort().slice(-1)[0] || null,
        })
      }

      if (exportedPrestationIds.length === 0) {
        throw new Error('Aucune prestation exportée')
      }

      setExportPreviewItems(previewItems)
      setExportPreviewIndex(0)
      setExportPendingFinalize({
        filenames,
        prestationIds: exportedPrestationIds,
        analyticName: analyticName || '',
      })
      setExportPhase('review')
      setExportProgressCurrentName('')
    } catch (err) {
      if (exportedPrestationIds.length > 0) {
        try {
          await rollbackExportedPrestations(exportedPrestationIds)
        } catch (rollbackErr) {
          console.error('[generate-invoices] rollback failed', rollbackErr)
        }
      }
      setExportProgressError(err.message)
      setExportPhase('error')
    }
  }

  // Export all pending prestations
  async function exportAll() {
    const pending = filteredPrestations.filter(isBillablePending)
    if (pending.length === 0) return alert('Aucune prestation à facturer dans la sélection')
    const userCount = new Set(pending.map(p => p.user_id)).size
    if (!confirm(`📤 Générer les factures pour ${pending.length} prestation(s) — ${userCount} prestataire(s) ?\n\nVous pourrez prévisualiser chaque PDF avant validation.`)) return

    setExportingAll(true)
    try {
      const groupMap = new Map()
      for (const p of pending) {
        const key = `${p.user_id}-${p.analytic_id ?? 'null'}`
        if (!groupMap.has(key)) groupMap.set(key, [])
        groupMap.get(key).push(p)
      }
      await exportWithProgress([...groupMap.values()], null)
    } finally {
      setExportingAll(false)
    }
  }

  // Export one analytic group
  async function exportForAnalytic(analyticId, analyticName, items) {
    const billable = items.filter(isBillablePending)
    if (billable.length === 0) return alert('Aucune prestation facturable (déjà numérotée ou mauvais statut)')
    if (!confirm(`📄 Exporter ${billable.length} prestation(s) pour « ${analyticName} » ?\n\nVous pourrez prévisualiser chaque facture avant validation.`)) return
    setExportingIds(p => ({ ...p, [analyticId]: true }))
    try {
      const groupMap = new Map()
      for (const p of billable) {
        if (!groupMap.has(p.user_id)) groupMap.set(p.user_id, [])
        groupMap.get(p.user_id).push(p)
      }
      await exportWithProgress([...groupMap.values()], analyticName)
    } finally {
      setExportingIds(p => { const n = { ...p }; delete n[analyticId]; return n })
    }
  }

  // Recompile by analytic for a specific compilation file
  async function recompileByAnalyticForFile(f) {
    const match = f.filename && f.filename.match(/(\d{13})/)
    const compilationTs = match ? parseInt(match[1]) : null
    if (!compilationTs) return alert('Impossible d\'identifier le timestamp de la compilation')
    setRecompilingAll(true)
    try {
      const pdf_ts_min = compilationTs - 2 * 60 * 60 * 1000
      const pdf_ts_max = compilationTs
      const params = new URLSearchParams({ status: 'invoiced', pdf_ts_min: String(pdf_ts_min), pdf_ts_max: String(pdf_ts_max) })
      const res = await fetch(`/api/comptabilite/prestations?${params}`)
      if (!res.ok) throw new Error('Erreur chargement prestations')
      const data = await res.json()
      const invoiced = (Array.isArray(data) ? data : data.prestations || []).filter(p => p && p.status === 'Facturé')
      if (invoiced.length === 0) { alert(`Aucune prestation trouvée pour cette compilation`); return }
      const analyticMap = new Map()
      for (const p of invoiced) {
        const key = p.analytic_id != null ? String(p.analytic_id) : 'null'
        if (!analyticMap.has(key)) analyticMap.set(key, { name: p.analytic_name || 'Non assigné', ids: [] })
        analyticMap.get(key).ids.push(p.id)
      }
      const analytics = Array.from(analyticMap.values())
      const date = f.created_at ? new Date(f.created_at).toISOString().split('T')[0] : ''
      if (!confirm(`📂 Décompiler ${invoiced.length} facture(s) en ${analytics.length} PDF(s) par analytique ?\nAucun statut ne sera modifié.`)) return
      for (const analytic of analytics) {
        const r = await fetch('/api/comptabilite/recompile-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prestation_ids: analytic.ids, regenerate: true }),
        })
        if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.error || `Erreur pour ${analytic.name}`) }
        const blob = await r.blob()
        const safeName = analytic.name.replace(/[^a-zA-Z0-9_-]/g, '_')
        downloadBlob(blob, `Recompilation_${safeName}_${date}.pdf`)
        await new Promise(resolve => setTimeout(resolve, 600))
      }
    } catch (err) {
      alert('❌ ' + err.message)
    } finally {
      setRecompilingAll(false)
    }
  }

  // Recompile by analytic from server — fetches all Facturé regardless of current filter
  async function recompileByAnalyticAll() {
    setRecompilingAll(true)
    try {
      const res = await fetch('/api/comptabilite/prestations?status=invoiced')
      if (!res.ok) throw new Error('Erreur chargement prestations')
      const data = await res.json()
      const invoiced = (Array.isArray(data) ? data : data.prestations || []).filter(p => p && p.status === 'Facturé')
      if (invoiced.length === 0) { alert('Aucune prestation facturée trouvée'); return }
      const analyticMap = new Map()
      for (const p of invoiced) {
        const key = p.analytic_id != null ? String(p.analytic_id) : 'null'
        if (!analyticMap.has(key)) analyticMap.set(key, { name: p.analytic_name || 'Non assigné', ids: [] })
        analyticMap.get(key).ids.push(p.id)
      }
      const analytics = Array.from(analyticMap.values())
      if (!confirm(`📂 Décompiler toutes les factures en ${analytics.length} PDF(s) — un par analytique ?\nAucun statut ne sera modifié.`)) return
      for (const analytic of analytics) {
        const r = await fetch('/api/comptabilite/recompile-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prestation_ids: analytic.ids, regenerate: true }),
        })
        if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.error || `Erreur pour ${analytic.name}`) }
        const blob = await r.blob()
        const safeName = analytic.name.replace(/[^a-zA-Z0-9_-]/g, '_')
        downloadBlob(blob, `Recompilation_${safeName}_${new Date().toISOString().split('T')[0]}.pdf`)
        await new Promise(resolve => setTimeout(resolve, 600))
      }
    } catch (err) {
      alert('❌ ' + err.message)
    } finally {
      setRecompilingAll(false)
    }
  }

  // Recompile by analytic — one PDF per analytic, no status change
  async function recompileByAnalytic() {
    const invoiced = filteredPrestations.filter(p => p.status === 'Facturé')
    if (invoiced.length === 0) return alert('Aucune prestation facturée dans la sélection')
    const analyticMap = new Map()
    for (const p of invoiced) {
      const key = p.analytic_id != null ? String(p.analytic_id) : 'null'
      if (!analyticMap.has(key)) analyticMap.set(key, { analytic_id: p.analytic_id ?? null, name: p.analytic_name || 'Non assigné', ids: [] })
      analyticMap.get(key).ids.push(p.id)
    }
    const analytics = Array.from(analyticMap.values())
    if (!confirm(`📂 Décompiler en ${analytics.length} PDF(s) — un par analytique ?\nAucun statut ne sera modifié.`)) return
    setRecompilingByAnalytic(true)
    try {
      for (const analytic of analytics) {
        const res = await fetch('/api/comptabilite/recompile-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prestation_ids: analytic.ids, regenerate: true }),
        })
        if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || `Erreur pour ${analytic.name}`) }
        const blob = await res.blob()
        const safeName = analytic.name.replace(/[^a-zA-Z0-9_-]/g, '_')
        downloadBlob(blob, `Recompilation_${safeName}_${new Date().toISOString().split('T')[0]}.pdf`)
        await new Promise(r => setTimeout(r, 600))
      }
      await fetchExportFiles()
    } catch (err) {
      alert('❌ ' + err.message)
    } finally {
      setRecompilingByAnalytic(false)
    }
  }

  // Recompile existing invoiced PDFs
  async function recompilePdf() {
    const invoiced = filteredPrestations.filter(p => p.status === 'Facturé')
    if (invoiced.length === 0) return alert('Aucune prestation facturée dans la sélection')
    if (!confirm(`📄 Recompiler un PDF avec les ${invoiced.length} facture(s) existantes ? Aucun statut ne changera.`)) return
    setRecompiling(true)
    try {
      const body = {
        prestation_ids: invoiced.map(p => p.id),
        ...(filterAnalytic && filterAnalytic !== 'unassigned' ? { analytic_id: Number(filterAnalytic) } : {}),
      }
      const res = await fetch('/api/comptabilite/recompile-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        throw new Error(e.error || 'Erreur recompilation')
      }
      const blob = await res.blob()
      downloadBlob(blob, `Recompilation_${new Date().toISOString().split('T')[0]}.pdf`)
      await fetchExportFiles()
    } catch (err) {
      alert('❌ ' + err.message)
    } finally {
      setRecompiling(false)
    }
  }

  function downloadBlob(blob, filename) {
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = filename
    document.body.appendChild(a); a.click()
    document.body.removeChild(a)
    window.URL.revokeObjectURL(url)
  }

  function openSendEmail({ url, filename }) {
    const emails = loadSavedEmails()
    setSavedEmails(emails)
    setEmailTarget({ url, filename })
    setEmailTo(emails.join('; '))
    setEmailSubject(`Compilation de factures — ${new Date().toLocaleDateString('fr-FR')}`)
    setSendEmailOpen(true)
  }

  async function sendCompilationEmail() {
    const filename = (emailTarget && emailTarget.filename) || exportProgressFilename
    if (!filename || !emailTo.trim()) return
    const emailList = emailTo.split(';').map(e => e.trim()).filter(Boolean)
    if (emailList.length === 0) return alert('Saisissez au moins une adresse email')
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    for (const e of emailList) {
      if (!emailRegex.test(e)) return alert(`Adresse invalide : ${e}`)
    }
    setSendingEmail(true)
    try {
      const res = await fetch('/api/admin/send-pdf-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pdf_path: filename,
          email_to: emailTo.trim(),
          subject: emailSubject,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur serveur')
      alert(`✅ ${data.message}`)
      setSendEmailOpen(false)
      if (exportPhase === 'done') resetExportModal()
    } catch (err) {
      alert('❌ ' + err.message)
    } finally {
      setSendingEmail(false)
    }
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' o'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' Ko'
    return (bytes / (1024 * 1024)).toFixed(1) + ' Mo'
  }

  // Revert prestations to "Envoyé à la facturation" by invoice number range
  async function openRevertModal() {
    setRevertModalOpen(true)
    setRevertLoadingInvoices(true)
    setRevertFrom('')
    setRevertTo('')
    try {
      const res = await fetch('/api/comptabilite/prestations?status=invoiced')
      if (!res.ok) throw new Error('Erreur chargement')
      const data = await res.json()
      const all = Array.isArray(data) ? data : data.prestations || []
      // Grouper par invoice_number avec compte
      const map = new Map()
      for (const p of all) {
        if (!p.invoice_number) continue
        if (!map.has(p.invoice_number)) map.set(p.invoice_number, 0)
        map.set(p.invoice_number, map.get(p.invoice_number) + 1)
      }
      // Trier par partie numérique (format AAAA-NNNNN)
      const sorted = [...map.entries()]
        .map(([inv, cnt]) => ({ invoice_number: inv, count: cnt }))
        .sort((a, b) => {
          const na = parseInt((a.invoice_number.split('-')[1] || '0'), 10)
          const nb = parseInt((b.invoice_number.split('-')[1] || '0'), 10)
          return na - nb
        })
      setRevertInvoices(sorted)
      if (sorted.length > 0) {
        setRevertFrom(sorted[0].invoice_number)
        setRevertTo(sorted[sorted.length - 1].invoice_number)
      }
    } catch (err) {
      alert('❌ Erreur chargement des factures: ' + err.message)
      setRevertModalOpen(false)
    } finally {
      setRevertLoadingInvoices(false)
    }
  }

  function getSelectedRevertInvoices() {
    if (!revertFrom || !revertTo || revertInvoices.length === 0) return []
    const fromIdx = revertInvoices.findIndex(i => i.invoice_number === revertFrom)
    const toIdx = revertInvoices.findIndex(i => i.invoice_number === revertTo)
    if (fromIdx === -1 || toIdx === -1) return []
    const [start, end] = fromIdx <= toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx]
    return revertInvoices.slice(start, end + 1)
  }

  async function submitRevert() {
    const selected = getSelectedRevertInvoices()
    if (selected.length === 0) { alert('Aucune facture sélectionnée'); return }
    const totalPrestations = selected.reduce((s, i) => s + i.count, 0)
    const invoiceList = selected.map(i => i.invoice_number).join(', ')
    if (!confirm(`⚠️ Remettre ${totalPrestations} prestation(s) de ${selected.length} facture(s) en statut "Envoyé à la facturation" ?\n\nFactures : ${invoiceList}\n\nCette action efface les PDFs et numéros de factures. Elle est irréversible.`)) return
    setReverting(true)
    try {
      const res = await fetch('/api/comptabilite/revert-to-billing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoice_numbers: selected.map(i => i.invoice_number) }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Erreur serveur')
      alert(`✅ ${data.message}`)
      setRevertModalOpen(false)
      fetchPrestations()
    } catch (err) {
      alert('❌ ' + err.message)
    } finally {
      setReverting(false)
    }
  }

  // Group filtered prestations by analytic
  const groups = Object.entries(
    filteredPrestations.reduce((acc, p) => {
      const id = p.analytic_id != null ? String(p.analytic_id) : 'unassigned'
      const name = p.analytic_name || 'Non assigné'
      const key = `${id}|${name}`
      if (!acc[key]) acc[key] = { analyticId: id, analyticName: name, items: [] }
      acc[key].items.push(p)
      return acc
    }, {})
  )

  return (
    <>
      <div className="admin-layout">
        <AdminHeader />
        <div className="admin-container">
          <AdminSidebar />
          <main className="admin-main">

            {/* Header */}
            <div style={{ marginBottom: 28, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <button
                  onClick={() => router.push('/admin/facturation')}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', fontSize: 13, marginBottom: 8, padding: 0, display: 'flex', alignItems: 'center', gap: 4 }}
                >
                  ← Retour à la facturation
                </button>
                <h1 style={{ fontSize: 26, fontWeight: 700, color:'var(--text)', margin: 0, marginBottom: 6 }}>
                  📅 Génération des factures par période
                </h1>
                <p style={{ color: '#6b7280', fontSize: 14, margin: 0 }}>
                  Sélectionnez une période, prévisualisez et générez les factures
                </p>
              </div>
              <button
                onClick={() => setSettingsOpen(true)}
                style={{ padding: '9px 16px', background:'var(--card)', border: '1px solid #d1d5db', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600, color:'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6, boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }}
              >
                ⚙️ Paramètres
              </button>
            </div>

            {/* Stat cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 24 }}>
              <StatCard label="En attente" value={pendingCount} icon="📤" color="#f59e0b" sub={`${pendingAmount.toFixed(2)} €`} />
              <StatCard label="Total dans la sélection" value={filteredPrestations.length} icon="🧾" color="#3b82f6" sub={`${filteredPrestations.reduce((s, p) => s + (parseFloat(p.remuneration) || 0), 0).toFixed(2)} €`} />
              <StatCard label="Exports interrompus" value={interruptedCount} icon="⚠️" color="#dc2626" sub={interruptedCount ? 'À libérer' : 'Aucun'} />
              <StatCard label="Compilations générées" value={exportFiles.length} icon="📂" color="#8b5cf6" sub="PDF disponibles" />
            </div>

            {interruptedCount > 0 && filterStatus === 'sent_to_billing' && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 14, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 13, color: '#991b1b', lineHeight: 1.45 }}>
                  <strong>{interruptedCount} demande(s)</strong> ont un numéro de facture suite à un export interrompu — elles n’étaient plus visibles / exportables.
                </div>
                <button type="button" onClick={releaseInterruptedExports} style={{ padding: '8px 14px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 6, fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  Libérer pour re-facturer
                </button>
              </div>
            )}

            {/* Filters */}
            <div style={{ background:'var(--card)', borderRadius: 8, padding: 20, marginBottom: 20, border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
                <div>
                  <label style={labelStyle}>🔍 Rechercher</label>
                  <input type="text" placeholder="Nom, email, activité..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>📋 Statut</label>
                  <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={inputStyle}>
                    <option value="sent_to_billing">À facturer</option>
                    <option value="invoiced">Facturées</option>
                    <option value="all">Toutes</option>
                  </select>
                </div>
                <div>
                  <label style={labelStyle}>📅 Du</label>
                  <input type="date" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>Au</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input type="date" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)} style={{ ...inputStyle, flex: 1 }} />
                    {(filterDateFrom || filterDateTo) && (
                      <button onClick={() => { setFilterDateFrom(''); setFilterDateTo('') }} style={{ padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 6, background:'var(--row-alt)', cursor: 'pointer', fontSize: 13, color:'var(--text-secondary)' }}>✕</button>
                    )}
                  </div>
                </div>
                <div>
                  <label style={labelStyle}>📊 Analytique</label>
                  <select value={filterAnalytic} onChange={e => setFilterAnalytic(e.target.value)} style={inputStyle}>
                    <option value="">Toutes</option>
                    {analyticOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {/* Action buttons */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
              {filterStatus === 'invoiced' && filteredPrestations.filter(p => p.status === 'Facturé').length > 0 && (
                <>
                  <button onClick={recompileByAnalytic} disabled={recompilingByAnalytic || recompiling} style={btnStyle('#7c3aed', recompilingByAnalytic || recompiling)}>
                    {recompilingByAnalytic ? '⏳ Décompilation...' : '📂 Décompiler par analytique'}
                  </button>
                  <button onClick={recompilePdf} disabled={recompiling || recompilingByAnalytic} style={btnStyle('#0891b2', recompiling || recompilingByAnalytic)}>
                    {recompiling ? '⏳ Compilation...' : `📄 Recompiler PDF (${filteredPrestations.filter(p => p.status === 'Facturé').length})`}
                  </button>
                </>
              )}
              <button onClick={openRevertModal} style={btnStyle('#dc2626', false)}>
                ↩ Remettre en attente
              </button>
            </div>

            {/* Prestations grouped by analytic */}
            {loading ? (
              <div style={{ padding: 40, textAlign: 'center', color: '#6b7280', background:'var(--card)', borderRadius: 8 }}>⏳ Chargement...</div>
            ) : error ? (
              <div style={{ padding: 20, background: '#fee2e2', color: '#991b1b', borderRadius: 6 }}><strong>❌</strong> {error}</div>
            ) : filteredPrestations.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: '#6b7280', background:'var(--card)', borderRadius: 8 }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>📭</div>
                <div>Aucune prestation trouvée avec ces filtres</div>
              </div>
            ) : (
              groups.map(([groupKey, { analyticId, analyticName, items }]) => {
                const groupTotal = items.reduce((s, p) => s + (parseFloat(p.remuneration) || 0), 0)
                const billableItems = items.filter(isBillablePending)
                const isPending = billableItems.length > 0
                return (
                  <div key={groupKey} style={{ marginBottom: 32 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <h2 style={{ fontSize: 17, fontWeight: 700, color:'var(--text)', margin: 0, marginBottom: 3 }}>📊 {analyticName}</h2>
                        <p style={{ fontSize: 12, color: '#6b7280', margin: 0 }}>{items.length} prestation{items.length > 1 ? 's' : ''} · {groupTotal.toFixed(2)} €</p>
                      </div>
                      {isPending && (
                        <button
                          onClick={() => exportForAnalytic(analyticId, analyticName, items)}
                          disabled={!!exportingIds[analyticId]}
                          style={btnStyle('#10b981', !!exportingIds[analyticId])}
                        >
                          {exportingIds[analyticId] ? '⏳ Export...' : `📄 Exporter (${billableItems.length})`}
                        </button>
                      )}
                    </div>
                    <div style={{ background:'var(--card)', borderRadius: 8, border: '1px solid #e5e7eb', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
                      <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                          <thead>
                            <tr style={{ background:'var(--row-alt)', borderBottom: '2px solid #e5e7eb' }}>
                              {['Collaborateur', 'Activité', 'Montant', 'Date', 'Statut'].map(h => (
                                <th key={h} style={{ padding: '10px 12px', textAlign: 'left', fontSize: 12, fontWeight: 700, color: '#6b7280', whiteSpace: 'nowrap' }}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((p, i) => (
                              <tr key={p.id || i} style={{ borderBottom: '1px solid #f3f4f6' }}>
                                <td style={{ padding: '10px 12px', fontSize: 13, fontWeight: 600, color:'var(--text)' }}>
                                  {p.user_name || `${p.first_name || ''} ${p.last_name || ''}`.trim() || '—'}
                                </td>
                                <td style={{ padding: '10px 12px', fontSize: 13, color:'var(--text-secondary)' }}>{p.activity_type || '—'}</td>
                                <td style={{ padding: '10px 12px', fontSize: 13, fontWeight: 600, color: '#059669' }}>{(parseFloat(p.remuneration) || 0).toFixed(2)} €</td>
                                <td style={{ padding: '10px 12px', fontSize: 13, color: '#6b7280', whiteSpace: 'nowrap' }}>
                                  {p.date ? new Date(p.date).toLocaleDateString('fr-FR') : '—'}
                                </td>
                                <td style={{ padding: '10px 12px', fontSize: 13 }}>
                                  <StatusBadge status={p.status} />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )
              })
            )}

            {/* ── Compilations générées ─────────────────────────────── */}
            <div style={{ marginTop: 48 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div>
                  <h2 style={{ fontSize: 19, fontWeight: 700, color:'var(--text)', margin: 0, marginBottom: 4 }}>📂 Compilations générées</h2>
                  <p style={{ color: '#6b7280', fontSize: 13, margin: 0 }}>Tous les PDFs compilés disponibles sur le serveur</p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={fetchExportFiles} style={{ padding: '8px 14px', background:'var(--row-alt)', border: '1px solid #e5e7eb', borderRadius: 7, cursor: 'pointer', fontSize: 13, color:'var(--text-secondary)' }}>
                    🔄 Actualiser
                  </button>
                </div>
              </div>

              {loadingFiles ? (
                <div style={{ padding: 24, textAlign: 'center', color: '#9ca3af', background:'var(--card)', borderRadius: 8, border: '1px solid #e5e7eb' }}>⏳ Chargement...</div>
              ) : exportFiles.length === 0 ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#9ca3af', background:'var(--card)', borderRadius: 8, border: '1px solid #e5e7eb' }}>
                  <div style={{ fontSize: 28, marginBottom: 6 }}>📭</div>
                  <div style={{ fontSize: 13 }}>Aucune compilation générée pour l'instant</div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {exportFiles.map(f => (
                    <div key={f.filename} style={{ background:'var(--card)', border: '1px solid #e5e7eb', borderRadius: 8, padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <span style={{ fontSize: 22 }}>📄</span>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13, color:'var(--text)' }}>{f.filename}</div>
                          <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>
                            {new Date(f.created_at).toLocaleString('fr-FR')} · {formatBytes(f.size)}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" onClick={async () => {
                          try { await openAuthenticatedUrl(f.url) }
                          catch (e) { alert(e.message || 'Impossible d\'ouvrir le PDF') }
                        }}
                          style={{ padding: '7px 14px', background: '#3b82f6', color: 'white', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                          👁️ Voir
                        </button>
                        <button type="button" onClick={async () => {
                          try { await openAuthenticatedUrl(f.url, { download: true, filename: f.filename || 'export.pdf' }) }
                          catch (e) { alert(e.message || 'Impossible de télécharger') }
                        }}
                          style={{ padding: '7px 14px', background: '#6b7280', color: 'white', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                          ⬇️ Télécharger
                        </button>
                        <button onClick={() => openSendEmail(f)}
                          style={{ padding: '7px 14px', background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                          ✉️ Envoyer
                        </button>
                        <button onClick={() => recompileByAnalyticForFile(f)} disabled={recompilingAll}
                          style={{ padding: '7px 14px', background: recompilingAll ? '#ede9fe' : '#7c3aed', color: 'white', border: 'none', borderRadius: 6, cursor: recompilingAll ? 'default' : 'pointer', fontSize: 12, fontWeight: 600, opacity: recompilingAll ? 0.7 : 1 }}>
                          {recompilingAll ? '⏳...' : '📂 Décompiler'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </main>
        </div>
      </div>

      {/* ── Revert-to-billing modal ───────────────────────────────────────── */}
      {revertModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1700 }}
          onClick={() => !reverting && setRevertModalOpen(false)}>
          <div style={{ background:'var(--card)', borderRadius: 14, width: '95%', maxWidth: 520, maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 64px rgba(0,0,0,0.3)' }}
            onClick={e => e.stopPropagation()}>

            {/* Header — fixe */}
            <div style={{ padding: '24px 28px 0', flexShrink: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color:'var(--text)' }}>↩ Remettre en attente</h2>
                <button onClick={() => setRevertModalOpen(false)} disabled={reverting}
                  style={{ border: 'none', background:'var(--row-alt)', borderRadius: 8, width: 32, height: 32, cursor: 'pointer', fontSize: 15, color: '#6b7280' }}>✕</button>
              </div>
              <div style={{ padding: '10px 14px', background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: 8, marginBottom: 16, fontSize: 13, color: '#991b1b' }}>
                ⚠️ Cette action remet les prestations en statut <strong>"Envoyé à la facturation"</strong> et efface les PDFs et numéros de factures. Vous pourrez ensuite regénérer avec les bons taux.
              </div>
            </div>

            {/* Corps — scrollable */}
            <div style={{ padding: '0 28px', overflowY: 'auto', flex: 1 }}>
              {revertLoadingInvoices ? (
                <div style={{ textAlign: 'center', padding: '24px 0', color: '#6b7280' }}>⏳ Chargement des factures...</div>
              ) : revertInvoices.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '24px 0', color: '#9ca3af', fontSize: 13 }}>Aucune prestation facturée disponible</div>
              ) : (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 16 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color:'var(--text-secondary)', marginBottom: 6 }}>DE LA FACTURE</label>
                      <select value={revertFrom} onChange={e => setRevertFrom(e.target.value)} style={inputStyle}>
                        {revertInvoices.map(i => (
                          <option key={i.invoice_number} value={i.invoice_number}>
                            {i.invoice_number} ({i.count} prest.)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color:'var(--text-secondary)', marginBottom: 6 }}>À LA FACTURE</label>
                      <select value={revertTo} onChange={e => setRevertTo(e.target.value)} style={inputStyle}>
                        {revertInvoices.map(i => (
                          <option key={i.invoice_number} value={i.invoice_number}>
                            {i.invoice_number} ({i.count} prest.)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Preview — résumé seulement, pas tous les tags */}
                  {(() => {
                    const sel = getSelectedRevertInvoices()
                    const total = sel.reduce((s, i) => s + i.count, 0)
                    if (sel.length === 0) return null
                    const preview = sel.slice(0, 12)
                    const remaining = sel.length - preview.length
                    return (
                      <div style={{ background:'var(--row-alt)', border: '1px solid #e5e7eb', borderRadius: 8, padding: '12px 14px', marginBottom: 16 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color:'var(--text-secondary)', marginBottom: 8 }}>
                          📋 Sélection : {sel.length} facture(s) — {total} prestation(s) au total
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {preview.map(i => (
                            <span key={i.invoice_number} style={{ background: '#fee2e2', color: '#991b1b', padding: '3px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600 }}>
                              {i.invoice_number} × {i.count}
                            </span>
                          ))}
                          {remaining > 0 && (
                            <span style={{ background:'var(--row-alt)', color: '#6b7280', padding: '3px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600 }}>
                              +{remaining} autre(s)...
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })()}
                </>
              )}
            </div>

            {/* Footer — fixe */}
            <div style={{ padding: '16px 28px 24px', flexShrink: 0, borderTop: '1px solid #f3f4f6', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button onClick={() => setRevertModalOpen(false)} disabled={reverting}
                style={{ padding: '10px 20px', background:'var(--row-alt)', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 14, color:'var(--text-secondary)' }}>
                Annuler
              </button>
              <button onClick={submitRevert} disabled={reverting || revertLoadingInvoices || getSelectedRevertInvoices().length === 0}
                style={btnStyle('#dc2626', reverting || revertLoadingInvoices || getSelectedRevertInvoices().length === 0)}>
                {reverting ? '⏳ En cours...' : `↩ Remettre en attente (${getSelectedRevertInvoices().reduce((s, i) => s + i.count, 0)} prest.)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Settings modal ───────────────────────────────────────────── */}
      {settingsOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1700 }}
          onClick={() => setSettingsOpen(false)}>
          <div style={{ background:'var(--card)', borderRadius: 14, width: '95%', maxWidth: 480, padding: '28px 32px', boxShadow: '0 24px 64px rgba(0,0,0,0.3)' }}
            onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color:'var(--text)' }}>⚙️ Paramètres — Adresses mail</h2>
              <button onClick={() => setSettingsOpen(false)}
                style={{ border: 'none', background:'var(--row-alt)', borderRadius: 8, width: 32, height: 32, cursor: 'pointer', fontSize: 15, color: '#6b7280' }}>✕</button>
            </div>

            <p style={{ fontSize: 13, color: '#6b7280', marginTop: 0, marginBottom: 18 }}>
              Ces adresses seront pré-chargées automatiquement lors de l'envoi d'une compilation.
            </p>

            {/* Add new email */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
              <input
                type="email"
                placeholder="nouvelle@adresse.com"
                value={settingsInput}
                onChange={e => setSettingsInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addSavedEmail()}
                style={{ flex: 1, padding: '10px 14px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
              />
              <button onClick={addSavedEmail}
                style={{ padding: '10px 16px', background: '#2563eb', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>
                + Ajouter
              </button>
            </div>

            {/* Saved emails list */}
            {savedEmails.length === 0 ? (
              <div style={{ padding: '20px 0', textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>
                Aucune adresse enregistrée
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {savedEmails.map(em => (
                  <div key={em} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background:'var(--row-alt)', border: '1px solid #e5e7eb', borderRadius: 8 }}>
                    <span style={{ fontSize: 13, color:'var(--text)' }}>✉️ {em}</span>
                    <button onClick={() => removeSavedEmail(em)}
                      style={{ border: 'none', background: '#fee2e2', color: '#dc2626', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                      Supprimer
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 24 }}>
              <button onClick={() => setSettingsOpen(false)}
                style={{ padding: '10px 20px', background: '#111827', color: 'white', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Send email modal ──────────────────────────────────────────── */}
      {sendEmailOpen && emailTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2300 }}
          onClick={() => !sendingEmail && setSendEmailOpen(false)}>
          <div style={{ background:'var(--card)', borderRadius: 14, width: '95%', maxWidth: 480, padding: '28px 32px', boxShadow: '0 24px 64px rgba(0,0,0,0.3)' }}
            onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color:'var(--text)' }}>✉️ Envoyer par mail</h2>
              <button onClick={() => setSendEmailOpen(false)} disabled={sendingEmail}
                style={{ border: 'none', background:'var(--row-alt)', borderRadius: 8, width: 32, height: 32, cursor: 'pointer', fontSize: 15, color: '#6b7280' }}>✕</button>
            </div>

            <div style={{ padding: '10px 14px', background: '#f0fdf4', border: '1px solid #86efac', borderRadius: 8, marginBottom: 20, fontSize: 13, color: '#065f46' }}>
              📎 <strong>{emailTarget.filename}</strong>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color:'var(--text-secondary)', marginBottom: 6 }}>DESTINATAIRE(S) <span style={{ color: '#dc2626' }}>*</span></label>
              {savedEmails.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {savedEmails.map(em => {
                    const active = emailTo.split(';').map(s => s.trim()).includes(em)
                    return (
                      <button key={em} type="button" onClick={() => toggleSavedEmail(em)} style={{ padding: '4px 10px', borderRadius: 20, border: `1px solid ${active ? '#2563eb' : '#d1d5db'}`, background: active ? '#dbeafe' : '#f9fafb', color: active ? '#1e40af' : '#6b7280', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                        {active ? '✓ ' : '+ '}{em}
                      </button>
                    )
                  })}
                </div>
              )}
              <input
                type="text"
                list="gi-saved-emails"
                placeholder="email@exemple.com ; autre@exemple.com"
                value={emailTo}
                onChange={e => setEmailTo(e.target.value)}
                style={{ width: '100%', padding: '11px 14px', border: '2px solid #e5e7eb', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
              />
              <datalist id="gi-saved-emails">
                {savedEmails.map(em => <option key={em} value={em} />)}
              </datalist>
              <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>Séparez plusieurs adresses par des points-virgules</div>
            </div>

            <div style={{ marginBottom: 24 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color:'var(--text-secondary)', marginBottom: 6 }}>OBJET</label>
              <input
                type="text"
                value={emailSubject}
                onChange={e => setEmailSubject(e.target.value)}
                style={{ width: '100%', padding: '11px 14px', border: '1px solid #e5e7eb', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button onClick={() => setSendEmailOpen(false)} disabled={sendingEmail}
                style={{ padding: '10px 20px', background:'var(--row-alt)', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 14, color:'var(--text-secondary)' }}>
                Annuler
              </button>
              <button onClick={sendCompilationEmail} disabled={sendingEmail || !emailTo.trim()}
                style={btnStyle('#2563eb', sendingEmail || !emailTo.trim())}>
                {sendingEmail ? '⏳ Envoi...' : '✉️ Envoyer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Export progress + preview modal ───────────────────────────── */}
      {exportProgressOpen && (() => {
        const previewItem = exportPreviewItems[exportPreviewIndex] || null
        const isReview = exportPhase === 'review'
        const modalWidth = isReview ? 1680 : 480
        const inInvoiceCount = previewItem?.prestation_count || 0
        const periodTotal = missingRelatedLoading ? null : (inInvoiceCount + missingRelated.length)
        const periodComplete = periodTotal != null && missingRelated.length === 0
        return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2100, padding: isReview ? 8 : 16 }}
          onClick={() => exportPhase !== 'finalizing' && exportPhase !== 'generating' && cancelExportPreview()}>
          <div style={{
            background:'var(--card)',
            borderRadius: 14,
            padding: isReview ? '14px 16px' : '32px',
            width: '100%',
            maxWidth: modalWidth,
            height: isReview ? '96vh' : undefined,
            maxHeight: isReview ? '96vh' : '92vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 24px 64px rgba(0,0,0,0.4)',
            overflow: 'hidden',
          }}
            onClick={e => e.stopPropagation()}>

            {exportPhase === 'generating' && (
              <>
                <h2 style={{ margin: '0 0 20px', fontSize: 20, fontWeight: 700, color:'var(--text)' }}>📄 Génération des factures</h2>
                <div style={{ marginBottom: 14, fontSize: 14, color:'var(--text-secondary)' }}>
                  {exportProgressCurrentName
                    ? `⏳ Traitement : ${exportProgressCurrentName}`
                    : '⏳ Initialisation...'}
                </div>
                <div style={{ background:'var(--row-alt)', borderRadius: 6, height: 14, overflow: 'hidden', marginBottom: 10 }}>
                  <div style={{
                    background: '#4f46e5',
                    height: '100%',
                    width: `${exportProgressTotal > 0 ? Math.round((exportProgressCurrent / exportProgressTotal) * 100) : 0}%`,
                    transition: 'width 0.35s ease',
                    borderRadius: 6,
                  }} />
                </div>
                <div style={{ fontSize: 13, color: '#6b7280', textAlign: 'right' }}>
                  {exportProgressCurrent} / {exportProgressTotal} facture(s)
                </div>
              </>
            )}

            {exportPhase === 'review' && previewItem && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, gap: 12, flexShrink: 0 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color:'var(--text)' }}>👁️ Validation des factures</h2>
                    <p style={{ margin: '4px 0 0', fontSize: 13, color: '#6b7280' }}>
                      Vérifiez chaque PDF avant de compiler et marquer « Facturé » — {exportPreviewItems.length} facture(s)
                    </p>
                  </div>
                  <button onClick={cancelExportPreview}
                    style={{ border: 'none', background:'var(--row-alt)', borderRadius: 8, width: 32, height: 32, cursor: 'pointer', fontSize: 15, color: '#6b7280', flexShrink: 0 }}>✕</button>
                </div>

                <div style={{ display: 'flex', gap: 12, flex: 1, minHeight: 0, overflow: 'hidden' }}>
                  <aside style={{ width: 220, flexShrink: 0, overflowY: 'auto', border: '1px solid #e5e7eb', borderRadius: 10, background:'var(--row-alt)' }}>
                    {exportPreviewItems.map((item, i) => (
                      <button key={item.filename} type="button" onClick={() => setExportPreviewIndex(i)}
                        style={{
                          display: 'block',
                          width: '100%',
                          textAlign: 'left',
                          padding: '12px 14px',
                          border: 'none',
                          borderBottom: '1px solid #e5e7eb',
                          background: i === exportPreviewIndex ? '#eef2ff' : 'transparent',
                          cursor: 'pointer',
                        }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color:'var(--text)', marginBottom: 2 }}>{item.user_name}</div>
                        <div style={{ fontSize: 12, color: '#4f46e5', fontWeight: 600 }}>{item.invoice_number}</div>
                        <div style={{ fontSize: 11, color: '#6b7280', marginTop: 4 }}>
                          {item.analytic_name || '—'} · {item.prestation_count} prest.
                          {item.corrected && <span style={{ color: '#059669', fontWeight: 700 }}> · corrigée</span>}
                          {i === exportPreviewIndex && missingRelated.length > 0 && (
                            <span style={{ color: '#b45309', fontWeight: 700 }}> · {missingRelated.length} manquante(s)</span>
                          )}
                        </div>
                      </button>
                    ))}
                  </aside>

                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 10, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700, color:'var(--text)' }}>{previewItem.user_name}</div>
                        <div style={{ fontSize: 13, color: '#6b7280' }}>
                          {previewItem.invoice_number}
                          {previewItem.analytic_name ? ` · ${previewItem.analytic_name}` : ''}
                          {previewItem.user_email ? ` · ${previewItem.user_email}` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span style={{ fontSize: 12, color: '#6b7280', fontWeight: 600 }}>
                          {exportPreviewIndex + 1} / {exportPreviewItems.length}
                        </span>
                        <button type="button" disabled={exportPreviewIndex === 0} onClick={() => setExportPreviewIndex(i => i - 1)}
                          style={{ padding: '7px 12px', border: '1px solid #d1d5db', borderRadius: 6, background:'var(--card)', cursor: exportPreviewIndex === 0 ? 'default' : 'pointer', opacity: exportPreviewIndex === 0 ? 0.5 : 1, fontSize: 12 }}>
                          ← Préc.
                        </button>
                        <button type="button" disabled={exportPreviewIndex >= exportPreviewItems.length - 1} onClick={() => setExportPreviewIndex(i => i + 1)}
                          style={{ padding: '7px 12px', border: '1px solid #d1d5db', borderRadius: 6, background:'var(--card)', cursor: exportPreviewIndex >= exportPreviewItems.length - 1 ? 'default' : 'pointer', opacity: exportPreviewIndex >= exportPreviewItems.length - 1 ? 0.5 : 1, fontSize: 12 }}>
                          Suiv. →
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await openAuthenticatedUrl(`${previewItem.user_pdf_url}&inline=1`)
                            } catch (e) {
                              alert(e.message || 'Impossible d\'ouvrir le PDF')
                            }
                          }}
                          style={{ padding: '7px 12px', background: '#3b82f6', color: 'white', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}
                        >
                          ↗ Ouvrir
                        </button>
                        <button type="button" disabled={previewActionLoading} onClick={() => openCorrectModal(exportPreviewIndex)}
                          style={{ padding: '7px 12px', background: '#f59e0b', color: 'white', border: 'none', borderRadius: 6, cursor: previewActionLoading ? 'default' : 'pointer', fontSize: 12, fontWeight: 600, opacity: previewActionLoading ? 0.6 : 1 }}>
                          ✏️ Corriger
                        </button>
                        <button type="button" disabled={previewActionLoading} onClick={() => excludePreviewInvoice(exportPreviewIndex)}
                          style={{ padding: '7px 12px', background: '#dc2626', color: 'white', border: 'none', borderRadius: 6, cursor: previewActionLoading ? 'default' : 'pointer', fontSize: 12, fontWeight: 600, opacity: previewActionLoading ? 0.6 : 1 }}>
                          ✕ Exclure
                        </button>
                      </div>
                    </div>

                    <div style={{
                      marginBottom: 8,
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: `1px solid ${missingRelatedLoading ? '#e5e7eb' : periodComplete ? '#86efac' : '#fcd34d'}`,
                      background: missingRelatedLoading ? '#f9fafb' : periodComplete ? '#f0fdf4' : '#fffbeb',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                      fontSize: 13,
                    }}>
                      <div style={{ fontWeight: 700, color: missingRelatedLoading ? '#6b7280' : periodComplete ? '#166534' : '#92400e' }}>
                        {missingRelatedLoading
                          ? 'Comptage des demandes de la période…'
                          : periodComplete
                            ? `✓ Demandes période : ${inInvoiceCount} / ${periodTotal} — toutes présentes`
                            : `⚠ Demandes période : ${inInvoiceCount} / ${periodTotal} — ${missingRelated.length} absente(s)`}
                      </div>
                      {!missingRelatedLoading && previewItem.date_from && (
                        <div style={{ fontSize: 12, color: '#6b7280' }}>
                          Période facture : {previewItem.date_from}
                          {previewItem.date_to && previewItem.date_to !== previewItem.date_from ? ` → ${previewItem.date_to}` : ''}
                        </div>
                      )}
                    </div>

                    {missingRelated.length > 0 && (
                      <div style={{
                        marginBottom: 8,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid #fcd34d',
                        background:'var(--thead-bg)',
                        fontSize: 12,
                        color: '#92400e',
                      }}>
                        <ul style={{ margin: 0, paddingLeft: 18, maxHeight: 88, overflowY: 'auto' }}>
                          {missingRelated.slice(0, 12).map((m) => (
                            <li key={m.id} style={{ marginBottom: 2 }}>
                              #{m.id}
                              {m.date ? ` · ${String(m.date).slice(0, 10)}` : ''}
                              {m.status ? ` · ${m.status}` : ''}
                              {m.ebrigade_activity_name ? ` · ${m.ebrigade_activity_name}` : ''}
                              {m.export_interrupted ? ' · export interrompu' : ''}
                            </li>
                          ))}
                          {missingRelated.length > 12 && (
                            <li>… et {missingRelated.length - 12} autre(s)</li>
                          )}
                        </ul>
                      </div>
                    )}

                    <AuthenticatedPdfIframe
                      key={previewItem.filename}
                      title={`Facture ${previewItem.invoice_number}`}
                      src={`${previewItem.user_pdf_url}&inline=1`}
                      style={{ flex: 1, minHeight: 0, width: '100%', border: '1px solid #e5e7eb', borderRadius: 10, background:'var(--row-alt)' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTop: '1px solid #f3f4f6', flexShrink: 0, gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 12, color: '#6b7280' }}>
                    {missingRelated.length > 0
                      ? `Attention : ${missingRelated.length} demande(s) manquante(s) sur ce prestataire — confirmation demandée à la validation.`
                      : 'Les prestations ne seront marquées « Facturé » qu\'après validation.'}
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button type="button" onClick={cancelExportPreview} disabled={previewActionLoading}
                      style={{ padding: '10px 18px', background:'var(--row-alt)', border: 'none', borderRadius: 7, cursor: previewActionLoading ? 'default' : 'pointer', fontSize: 14, color:'var(--text-secondary)', fontWeight: 600, opacity: previewActionLoading ? 0.6 : 1 }}>
                      Annuler tout
                    </button>
                    <button type="button" onClick={confirmExportFinalize} disabled={previewActionLoading || exportPreviewItems.length === 0}
                      style={btnStyle('#10b981', previewActionLoading || exportPreviewItems.length === 0)}>
                      ✅ Valider et compiler ({exportPreviewItems.length})
                    </button>
                  </div>
                </div>
              </>
            )}

            {exportPhase === 'finalizing' && (
              <>
                <h2 style={{ margin: '0 0 20px', fontSize: 20, fontWeight: 700, color:'var(--text)' }}>📄 Finalisation</h2>
                <div style={{ padding: 24, textAlign: 'center', color:'var(--text-secondary)', fontSize: 14 }}>
                  ⏳ Compilation et marquage « Facturé » en cours...
                </div>
              </>
            )}

            {exportPhase === 'error' && (
              <>
                <h2 style={{ margin: '0 0 16px', fontSize: 20, fontWeight: 700, color:'var(--text)' }}>📄 Export interrompu</h2>
                <div style={{ padding: '14px', background: '#fee2e2', borderRadius: 8, marginBottom: 20, color: '#991b1b', fontSize: 13 }}>
                  ❌ {exportProgressError}
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  {exportPendingFinalize?.prestationIds?.length > 0 && exportPreviewItems.length > 0 && (
                    <button onClick={confirmExportFinalize}
                      style={btnStyle('#4f46e5', false)}>
                      Réessayer la finalisation
                    </button>
                  )}
                  <button onClick={resetExportModal}
                    style={{ padding: '10px 22px', background: '#111827', color: 'white', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
                    Fermer
                  </button>
                </div>
              </>
            )}

            {exportPhase === 'done' && exportProgressDownloadUrl && (
              <>
                <h2 style={{ margin: '0 0 16px', fontSize: 20, fontWeight: 700, color:'var(--text)' }}>📄 Export terminé</h2>
                <div style={{ padding: '14px', background: '#dcfce7', borderRadius: 8, marginBottom: 16, color: '#166534', fontSize: 13, fontWeight: 600 }}>
                  ✅ {exportPreviewItems.length || exportProgressTotal} facture(s) validée(s) et compilée(s) !
                </div>
                {exportProgressFilename && (
                  <div style={{ padding: '10px 14px', background: '#f0fdf4', border: '1px solid #86efac', borderRadius: 8, marginBottom: 16, fontSize: 13, color: '#065f46' }}>
                    📎 <strong>{exportProgressFilename}</strong>
                  </div>
                )}
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color:'var(--text-secondary)', marginBottom: 6 }}>DESTINATAIRE(S)</label>
                  {savedEmails.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                      {savedEmails.map(em => {
                        const active = emailTo.split(';').map(s => s.trim()).includes(em)
                        return (
                          <button key={em} type="button" onClick={() => toggleSavedEmail(em)}
                            style={{ padding: '4px 10px', borderRadius: 20, border: `1px solid ${active ? '#2563eb' : '#d1d5db'}`, background: active ? '#dbeafe' : '#f9fafb', color: active ? '#1e40af' : '#6b7280', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                            {active ? '✓ ' : '+ '}{em}
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: '#9ca3af', marginBottom: 8 }}>
                      Aucune adresse préenregistrée — ajoutez-en dans ⚙️ Paramètres.
                    </div>
                  )}
                  <input
                    type="text"
                    list="gi-saved-emails-done"
                    placeholder="email@exemple.com ; autre@exemple.com"
                    value={emailTo}
                    onChange={e => setEmailTo(e.target.value)}
                    style={{ width: '100%', padding: '11px 14px', border: '2px solid #e5e7eb', borderRadius: 8, fontSize: 14, boxSizing: 'border-box' }}
                  />
                  <datalist id="gi-saved-emails-done">
                    {savedEmails.map(em => <option key={em} value={em} />)}
                  </datalist>
                </div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button onClick={resetExportModal} disabled={sendingEmail}
                    style={{ padding: '10px 20px', background:'var(--row-alt)', border: 'none', borderRadius: 7, cursor: sendingEmail ? 'default' : 'pointer', fontSize: 14, color:'var(--text-secondary)' }}>
                    Fermer
                  </button>
                  <button type="button" disabled={sendingEmail} onClick={async () => {
                    try {
                      await openAuthenticatedUrl(exportProgressDownloadUrl, {
                        download: true,
                        filename: exportProgressFilename || 'export.pdf',
                      })
                    } catch (e) {
                      alert(e.message || 'Impossible de télécharger')
                    }
                  }}
                    style={{ padding: '10px 20px', background: '#4f46e5', color: 'white', borderRadius: 7, border: 'none', cursor: sendingEmail ? 'default' : 'pointer', fontSize: 14, fontWeight: 700, display: 'inline-block', opacity: sendingEmail ? 0.7 : 1 }}>
                    ⬇️ Télécharger
                  </button>
                  <button type="button" onClick={sendCompilationEmail} disabled={sendingEmail || !emailTo.trim()}
                    style={btnStyle('#059669', sendingEmail || !emailTo.trim())}>
                    {sendingEmail ? '⏳ Envoi...' : '✉️ Envoyer'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
        )
      })()}

      {/* ── Correction facture (preview) — PDF + lignes type facture ─── */}
      {correctModalOpen && correctTargetIndex != null && exportPreviewItems[correctTargetIndex] && (() => {
        const correctItem = exportPreviewItems[correctTargetIndex]
        const dirtyCount = getCorrectDirtyCount()
        return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2200, padding: 8 }}
          onClick={() => !previewActionLoading && setCorrectModalOpen(false)}>
          <div style={{
            background:'var(--card)',
            borderRadius: 14,
            width: '100%',
            maxWidth: 1680,
            height: '96vh',
            maxHeight: '96vh',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 24px 64px rgba(0,0,0,0.4)',
          }}
            onClick={e => e.stopPropagation()}>

            <div style={{ padding: '12px 16px', borderBottom: '1px solid #e5e7eb', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexShrink: 0 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color:'var(--text)' }}>✏️ Corriger en voyant la facture</h2>
                <p style={{ margin: '3px 0 0', fontSize: 13, color: '#6b7280' }}>
                  {correctItem.invoice_number} — {correctItem.user_name}
                  {correctItem.analytic_name ? ` · ${correctItem.analytic_name}` : ''}
                  {dirtyCount > 0 ? ` · ${dirtyCount} modification(s)` : ''}
                </p>
              </div>
              <button type="button" disabled={previewActionLoading} onClick={() => setCorrectModalOpen(false)}
                style={{ border: 'none', background:'var(--row-alt)', borderRadius: 8, width: 32, height: 32, cursor: 'pointer', fontSize: 15, color: '#6b7280', flexShrink: 0 }}>✕</button>
            </div>

            <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 0, overflow: 'hidden' }}>
              <div style={{ flex: 1.2, minWidth: 0, display: 'flex', flexDirection: 'column', borderRight: '1px solid #e5e7eb', background:'var(--row-alt)', padding: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexShrink: 0 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color:'var(--text-secondary)' }}>PDF facture (référence)</span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await openAuthenticatedUrl(`${correctItem.user_pdf_url}&inline=1`)
                      } catch (e) {
                        alert(e.message || 'Impossible d\'ouvrir le PDF')
                      }
                    }}
                    style={{ padding: '5px 10px', background: '#3b82f6', color: 'white', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 600 }}
                  >
                    ↗ Ouvrir en grand
                  </button>
                </div>
                <AuthenticatedPdfIframe
                  key={`correct-${correctItem.filename}`}
                  title={`Facture ${correctItem.invoice_number}`}
                  src={`${correctItem.user_pdf_url}&inline=1`}
                  style={{ flex: 1, minHeight: 0, width: '100%', border: '1px solid #d1d5db', borderRadius: 8, background:'var(--card)' }}
                />
              </div>

              <div style={{ width: 480, flexShrink: 0, display: 'flex', flexDirection: 'column', background:'var(--row-alt)', minHeight: 0 }}>
                <div style={{ padding: '12px 14px', overflowY: 'auto', flex: 1, minHeight: 0 }}>
                  <div style={{
                    marginBottom: 12,
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    fontSize: 12,
                    color: '#1e40af',
                    lineHeight: 1.45,
                  }}>
                    Cliquez une <strong>ligne</strong> ci-dessous (comme sur la facture) pour la modifier.
                    Les valeurs changées apparaissent en <strong style={{ color: '#b45309' }}>orange</strong>.
                  </div>

                  {correctFormPrestations.map((p) => {
                    const orig = correctOriginalPrestations.find(o => o.id === p.id) || {}
                    const dateLabel = p.date ? new Date(p.date).toLocaleDateString('fr-FR') : '—'
                    return (
                      <div key={p.id} style={{
                        marginBottom: 14,
                        borderRadius: 12,
                        border: '1px solid #e5e7eb',
                        background:'var(--card)',
                        overflow: 'hidden',
                        boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                      }}>
                        <div style={{
                          padding: '10px 12px',
                          background: '#111827',
                          color: '#fff',
                        }}>
                          <div style={{ fontSize: 13, fontWeight: 700 }}>
                            Prestation — {dateLabel}
                          </div>
                          <div style={{ fontSize: 11, opacity: 0.85, marginTop: 2 }}>
                            #{p.id}{p.activity_type ? ` · ${p.activity_type}` : ''}
                          </div>
                        </div>

                        <div style={{ borderTop: '1px solid #e5e7eb' }}>
                          {/* Fake invoice table header */}
                          <div style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 88px 52px',
                            gap: 0,
                            padding: '6px 12px',
                            background:'var(--row-alt)',
                            fontSize: 10,
                            fontWeight: 700,
                            color: '#6b7280',
                            textTransform: 'uppercase',
                            letterSpacing: 0.3,
                          }}>
                            <div>Désignation (comme sur PDF)</div>
                            <div style={{ textAlign: 'right' }}>Valeur</div>
                            <div style={{ textAlign: 'right' }}>Unité</div>
                          </div>

                          {CORRECT_FIELD_OPTIONS.map(([field, label, unit, hint]) => {
                            const cellKey = `${p.id}:${field}`
                            const active = correctActiveCell === cellKey
                            const dirty = isCorrectFieldDirty(p.id, field)
                            const origVal = orig[field]
                            return (
                              <div
                                key={field}
                                role="button"
                                tabIndex={0}
                                onClick={() => !previewActionLoading && setCorrectActiveCell(cellKey)}
                                onKeyDown={e => {
                                  if ((e.key === 'Enter' || e.key === ' ') && !previewActionLoading) {
                                    e.preventDefault()
                                    setCorrectActiveCell(cellKey)
                                  }
                                }}
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: '1fr 88px 52px',
                                  width: '100%',
                                  gap: 0,
                                  padding: '10px 12px',
                                  borderBottom: '1px solid #f3f4f6',
                                  borderLeft: dirty ? '3px solid #f59e0b' : active ? '3px solid #3b82f6' : '3px solid transparent',
                                  background: active ? '#fffbeb' : dirty ? '#fff7ed' : '#fff',
                                  cursor: previewActionLoading ? 'default' : 'pointer',
                                  textAlign: 'left',
                                  alignItems: 'center',
                                  boxSizing: 'border-box',
                                }}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: 13, fontWeight: 700, color:'var(--text)' }}>{label}</div>
                                  <div style={{ fontSize: 11, color: '#6b7280', marginTop: 1 }}>{hint}</div>
                                  {dirty && (
                                    <div style={{ fontSize: 11, color: '#b45309', marginTop: 3, fontWeight: 600 }}>
                                      était {origVal === '' || origVal == null ? '—' : origVal}{unit ? ` ${unit}` : ''} → {p[field] === '' || p[field] == null ? '—' : p[field]}{unit ? ` ${unit}` : ''}
                                    </div>
                                  )}
                                </div>
                                <div style={{ textAlign: 'right' }} onClick={e => e.stopPropagation()}>
                                  {active ? (
                                    <input
                                      autoFocus
                                      type="text"
                                      inputMode="decimal"
                                      value={p[field] ?? ''}
                                      onChange={e => updateCorrectFormField(p.id, field, e.target.value)}
                                      onBlur={() => setCorrectActiveCell(cur => (cur === cellKey ? null : cur))}
                                      onKeyDown={e => {
                                        if (e.key === 'Enter' || e.key === 'Escape') {
                                          e.preventDefault()
                                          setCorrectActiveCell(null)
                                        }
                                      }}
                                      style={{
                                        width: '100%',
                                        padding: '6px 8px',
                                        border: '2px solid #f59e0b',
                                        borderRadius: 6,
                                        fontSize: 14,
                                        fontWeight: 700,
                                        textAlign: 'right',
                                        boxSizing: 'border-box',
                                        background:'var(--card)',
                                      }}
                                    />
                                  ) : (
                                    <span style={{
                                      fontSize: 15,
                                      fontWeight: 800,
                                      color: dirty ? '#b45309' : '#111827',
                                      fontVariantNumeric: 'tabular-nums',
                                    }}>
                                      {p[field] === '' || p[field] == null ? '—' : p[field]}
                                    </span>
                                  )}
                                </div>
                                <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 700, color: '#6b7280' }}>
                                  {unit}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}

                  <div style={{ marginBottom: 4 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color:'var(--text-secondary)', marginBottom: 6 }}>Raison (optionnel)</label>
                    <input
                      type="text"
                      placeholder="Ex. heures garde incorrectes sur le PDF"
                      value={correctReason}
                      onChange={e => setCorrectReason(e.target.value)}
                      style={{ width: '100%', padding: '9px 11px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 13, boxSizing: 'border-box', background:'var(--card)' }}
                    />
                  </div>
                </div>

                <div style={{ padding: '12px 14px', borderTop: '1px solid #e5e7eb', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexShrink: 0, background:'var(--card)', flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 12, color: dirtyCount ? '#b45309' : '#6b7280', fontWeight: 600 }}>
                    {dirtyCount ? `${dirtyCount} valeur(s) à enregistrer` : 'Aucune modification'}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" disabled={previewActionLoading} onClick={() => setCorrectModalOpen(false)}
                      style={{ padding: '9px 14px', background:'var(--row-alt)', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: 13, color:'var(--text-secondary)' }}>
                      Annuler
                    </button>
                    <button type="button" disabled={previewActionLoading || dirtyCount === 0} onClick={submitCorrectPreview}
                      style={btnStyle('#f59e0b', previewActionLoading || dirtyCount === 0)}>
                      {previewActionLoading ? '⏳ Mise à jour...' : '💾 Enregistrer + regénérer'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        )
      })()}
    </>
  )
}

// ── Shared styles ──────────────────────────────────────────────────────────
const CORRECT_FIELD_OPTIONS = [
  ['garde_hours', '🛡 Garde', 'h', 'Ligne « / Garde » sur la facture'],
  ['sortie_hours', '🚑 Sortie', 'h', 'Ligne « / Sortie » sur la facture'],
  ['overtime_hours', '⏱ Heures supplémentaires', 'h', 'Ligne « Heures supplémentaires »'],
  ['hours_actual', '⏱ Heures base', 'h', 'Quantité si pas de garde/sortie'],
  ['hourly_rate', '💲 Taux horaire (garde)', '€/h', 'Prix unitaire affiché sur la ligne Garde'],
  ['sortie_rate', '💲 Taux sortie', '€/h', 'Prix unitaire affiché sur la ligne Sortie'],
  ['remuneration', '💶 Montant total', '€', 'Montant global (recalculé si taux/heures changent)'],
  ['expense_amount', '📎 Note de frais', '€', 'Ligne « Note de frais »'],
  ['travel_allowance', '🚗 Forfait déplacement', '€', 'Ligne « Forfait déplacement »'],
]
const labelStyle = { display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6, color:'var(--text-secondary)' }
const inputStyle = { width: '100%', padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 14, background:'var(--card)', boxSizing: 'border-box' }
const btnStyle = (color, disabled) => ({
  padding: '10px 20px',
  background: disabled ? '#9ca3af' : color,
  color: 'white',
  border: 'none',
  borderRadius: 7,
  cursor: disabled ? 'not-allowed' : 'pointer',
  fontSize: 13,
  fontWeight: 700,
  whiteSpace: 'nowrap',
})

function StatCard({ label, value, icon, color, sub }) {
  return (
    <div style={{ background:'var(--card)', border: `2px solid ${color}20`, borderRadius: 8, padding: 18, boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
      <div style={{ fontSize: 22, marginBottom: 6 }}>{icon}</div>
      <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>{sub}</div>}
    </div>
  )
}

function StatusBadge({ status }) {
  const map = {
    'sent_to_billing': { bg: '#dbeafe', color: '#1e40af', label: '📤 À facturer' },
    'Envoyé à la facturation': { bg: '#dbeafe', color: '#1e40af', label: '📤 À facturer' },
    'Facturé': { bg: '#dcfce7', color: '#166534', label: '✅ Facturé' },
    'invoiced': { bg: '#dcfce7', color: '#166534', label: '✅ Facturé' },
    'Payé': { bg: '#d1fae5', color: '#065f46', label: '💰 Payé' },
    'paid': { bg: '#d1fae5', color: '#065f46', label: '💰 Payé' },
  }
  const cfg = map[status] || { bg: '#f3f4f6', color:'var(--text-secondary)', label: status || '—' }
  return (
    <span style={{ background: cfg.bg, color: cfg.color, padding: '3px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>
      {cfg.label}
    </span>
  )
}
