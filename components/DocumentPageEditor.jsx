import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import styles from './DocumentPageEditor.module.css'
import { sanitizePastedHtml } from '../lib/sanitizeDocumentHtml'
import { DOCUMENT_PAGE_CSS } from '../lib/documentPageCss'

const VARIABLES = [
  { key: 'prenom', label: 'Prénom' },
  { key: 'nom', label: 'Nom' },
  { key: 'nom_complet', label: 'Nom complet' },
  { key: 'email', label: 'Email' },
  { key: 'telephone', label: 'Téléphone' },
  { key: 'adresse', label: 'Adresse' },
  { key: 'ninami', label: "N° INAMI" },
  { key: 'niss', label: 'NISS' },
  { key: 'bce', label: 'BCE' },
  { key: 'societe', label: 'Société' },
  { key: 'compte', label: 'Compte bancaire' },
  { key: 'fonction', label: 'Fonction' },
  { key: 'role', label: 'Rôle' },
  { key: 'date_du_jour', label: 'Date du jour' },
  { key: 'date_inscription', label: 'Date d’inscription' },
  { key: 'signature', label: 'Zone de signature' },
  { key: 'signature_service', label: 'Signature du service' },
]

const FONTS = [
  { value: 'Times New Roman', label: 'Times New Roman' },
  { value: 'Arial', label: 'Arial' },
  { value: 'Calibri', label: 'Calibri' },
  { value: 'Georgia', label: 'Georgia' },
  { value: 'Verdana', label: 'Verdana' },
  { value: 'Tahoma', label: 'Tahoma' },
  { value: 'Courier New', label: 'Courier New' },
  { value: 'Garamond', label: 'Garamond' },
]

const SIZES = ['8pt', '9pt', '10pt', '11pt', '12pt', '14pt', '16pt', '18pt', '20pt', '22pt', '24pt', '28pt', '36pt', '48pt']
const BAND_HEIGHTS = [24, 32, 40, 48, 56, 64, 72, 80, 90]
const ICON_SIZES = [14, 18, 22, 28, 36, 48]
const A4_WIDTH_PX = (210 * 96) / 25.4
const ZOOM_STEPS = [0.5, 0.6, 0.7, 0.75, 0.82, 0.9, 1, 1.1, 1.25, 1.5]
const SPECIAL_CHARS = ['•', '·', '–', '—', '«', '»', '©', '®', '™', '§', '°', '€', '†', '‡', '✓', '✗']

function iconSvg(d, fill = 'currentColor') {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" style="display:block;width:100%;height:100%"><path fill="${fill}" d="${d}"/></svg>`
}

const ICONS = [
  { id: 'phone', label: 'Téléphone', svg: iconSvg('M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1.1-.3 1.2.4 2.5.6 3.8.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.6.6 3.8.1.4 0 .8-.3 1.1L6.6 10.8z') },
  { id: 'email', label: 'Email', svg: iconSvg('M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z') },
  { id: 'fax', label: 'Fax', svg: iconSvg('M19 8h-1V3H6v5H5c-1.7 0-3 1.3-3 3v6h4v4h12v-4h4v-6c0-1.7-1.3-3-3-3zM8 5h8v3H8V5zm8 14H8v-4h8v4zm4-4h-2v-2H6v2H4v-4c0-.6.4-1 1-1h14c.6 0 1 .4 1 1v4z') },
  { id: 'pin', label: 'Adresse', svg: iconSvg('M12 2C8.1 2 5 5.1 5 9c0 5.3 7 13 7 13s7-7.7 7-13c0-3.9-3.1-7-7-7zm0 9.5c-1.4 0-2.5-1.1-2.5-2.5S10.6 6.5 12 6.5s2.5 1.1 2.5 2.5S13.4 11.5 12 11.5z') },
  { id: 'globe', label: 'Web', svg: iconSvg('M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm6.9 6h-3.2c-.4-1.5-1-2.9-1.7-4.1 1.9.6 3.5 2.1 4.9 4.1zM12 4.1c.9 1.3 1.6 2.9 2 4.9H10c.4-2 1.1-3.6 2-4.9zM4.3 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2h3.7c-.1.7-.2 1.3-.2 2s.1 1.3.2 2H4.3zm.8 2h3.2c.4 1.5 1 2.9 1.7 4.1-1.9-.6-3.5-2.1-4.9-4.1zM10 19.9c-.9-1.3-1.6-2.9-2-4.9h4c-.4 2-1.1 3.6-2 4.9zM15.8 16h3.2c-1.4 2-3 3.5-4.9 4.1.7-1.2 1.3-2.6 1.7-4.1zm.6-2c.1-.7.2-1.3.2-2s-.1-1.3-.2-2h3.7c.2.6.3 1.3.3 2s-.1 1.4-.3 2h-3.7zm-.6-6h3.2c-1.4-2-3-3.5-4.9-4.1.7 1.2 1.3 2.6 1.7 4.1z') },
  { id: 'cross', label: 'Croix-Rouge', svg: iconSvg('M19 10h-5V5H10v5H5v4h5v5h4v-5h5v-4z', '#c8102e') },
  { id: 'heart', label: 'Coeur', svg: iconSvg('M12 21s-6.7-4.4-9.3-8.1C.7 10.3 1.2 6.8 4 5.3 6.1 4.2 8.6 4.8 10 6.6L12 9l2-2.4c1.4-1.8 3.9-2.4 6-1.3 2.8 1.5 3.3 5 1.3 7.6C18.7 16.6 12 21 12 21z', '#c8102e') },
  { id: 'user', label: 'Personne', svg: iconSvg('M12 12c2.7 0 5-2.3 5-5s-2.3-5-5-5-5 2.3-5 5 2.3 5 5 5zm0 2c-3.3 0-10 1.7-10 5v3h20v-3c0-3.3-6.7-5-10-5z') },
  { id: 'users', label: 'Groupe', svg: iconSvg('M16 11c1.7 0 3-1.3 3-3s-1.3-3-3-3-3 1.3-3 3 1.3 3 3 3zM8 11c1.7 0 3-1.3 3-3S9.7 5 8 5 5 6.3 5 8s1.3 3 3 3zm0 2c-2.3 0-7 1.2-7 3.5V19h8.2c-.1-.5-.2-1-.2-1.5 0-1.4.5-2.6 1.3-3.6C9.5 13.3 8.6 13 8 13zm8 0c-.4 0-.9.1-1.4.2.9 1 1.4 2.3 1.4 3.8 0 .5-.1 1-.2 1.5H23v-2.5c0-2.3-4.7-3.5-7-3.5z') },
  { id: 'calendar', label: 'Calendrier', svg: iconSvg('M19 4h-1V2h-2v2H8V2H6v2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zm0-12H5V6h14v2z') },
  { id: 'clock', label: 'Horloge', svg: iconSvg('M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm1 11h-4V7h2v4h2v2z') },
  { id: 'check', label: 'Valider', svg: iconSvg('M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z') },
  { id: 'info', label: 'Info', svg: iconSvg('M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z') },
  { id: 'warning', label: 'Attention', svg: iconSvg('M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z') },
  { id: 'star', label: 'Étoile', svg: iconSvg('M12 17.3 18.2 21l-1.6-7.1L22 9.2l-7.2-.6L12 2 9.2 8.6 2 9.2l5.4 4.7L5.8 21z') },
  { id: 'doc', label: 'Document', svg: iconSvg('M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm1 15H9v-2h6v2zm0-4H9v-2h6v2zm-1-5V3.5L18.5 8H14z') },
  { id: 'home', label: 'Maison', svg: iconSvg('M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z') },
  { id: 'shield', label: 'Bouclier', svg: iconSvg('M12 1 3 5v6c0 5.6 3.8 10.7 9 12 5.2-1.3 9-6.4 9-12V5l-9-4z') },
]

function parseBandHeightMm(css, fallback) {
  const raw = cssToObject(css)
  const value = raw.minHeight || raw.height || raw.maxHeight || ''
  const m = String(value).match(/([\d.]+)\s*mm/i)
  if (!m) return fallback
  const n = Math.round(parseFloat(m[1]))
  return Number.isFinite(n) ? Math.max(20, Math.min(90, n)) : fallback
}

function bandHeightStyle(mm) {
  const n = Math.max(20, Math.min(90, Math.round(Number(mm) || 40)))
  return {
    minHeight: `${n}mm`,
    height: `${n}mm`,
    maxHeight: `${n}mm`,
    overflow: 'hidden',
  }
}

function optionalHeightStyle(mm) {
  if (!mm) return {}
  return bandHeightStyle(mm)
}

function exec(command, value = null) {
  document.execCommand('styleWithCSS', false, true)
  document.execCommand(command, false, value)
}

function ToolBtn({ title, onClick, children, wide, active }) {
  return (
    <button
      type="button"
      className={`${wide ? `${styles.btn} ${styles.btnWide}` : styles.btn}${active ? ` ${styles.btnOn}` : ''}`}
      title={title}
      onMouseDown={(e) => {
        e.preventDefault()
        onClick()
      }}
    >
      {children}
    </button>
  )
}

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

function splitDocumentHtml(html) {
  const src = String(html || '')
  if (typeof document === 'undefined') {
    return { header: '<p></p>', body: src || '<p></p>', footer: '<p></p>', headerOn: false, footerOn: false, headerStyle: '', footerStyle: '', bodyStyle: '' }
  }
  const wrap = document.createElement('div')
  wrap.innerHTML = src
  const headerEl = wrap.querySelector('.doc-header')
  const footerEl = wrap.querySelector('.doc-footer')
  const bodyEl = wrap.querySelector('.doc-body')
  const headerOn = !!headerEl
  const footerOn = !!footerEl
  const header = headerEl ? headerEl.innerHTML : '<p></p>'
  const footer = footerEl ? footerEl.innerHTML : '<p></p>'
  const headerStyle = headerEl?.getAttribute('style') || ''
  const footerStyle = footerEl?.getAttribute('style') || ''
  const bodyStyle = bodyEl?.getAttribute('style') || ''
  if (headerEl) headerEl.remove()
  if (footerEl) footerEl.remove()
  if (bodyEl) {
    const extras = []
    let node = bodyEl.nextSibling
    while (node) {
      extras.push(node)
      node = node.nextSibling
    }
    extras.forEach((extra) => {
      extra.remove()
      bodyEl.appendChild(extra)
    })
  }
  const body = bodyEl ? bodyEl.innerHTML : wrap.innerHTML
  return {
    header: header || '<p></p>',
    body: body || '<p></p>',
    footer: footer || '<p></p>',
    headerOn,
    footerOn,
    headerStyle,
    footerStyle,
    bodyStyle,
  }
}

function bandStyleAttr(el) {
  if (!el) return ''
  const raw = String(el.style?.cssText || el.getAttribute('style') || '')
  const cleaned = raw
    .split(';')
    .map((chunk) => chunk.trim())
    .filter((chunk) => {
      if (!chunk) return false
      const key = chunk.split(':')[0].trim().toLowerCase()
      return key && key !== 'display'
    })
    .join(';')
  return cleaned ? ` style="${cleaned.replace(/"/g, '&quot;')}"` : ''
}

function cssToObject(css) {
  const out = {}
  String(css || '').split(';').forEach((chunk) => {
    const idx = chunk.indexOf(':')
    if (idx < 0) return
    const key = chunk.slice(0, idx).trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    const val = chunk.slice(idx + 1).trim()
    if (key && val) out[key] = val
  })
  return out
}

function applyBandStyle(el, css) {
  if (!el) return
  const keepDisplay = el.style.display
  el.style.cssText = String(css || '')
  if (keepDisplay) el.style.display = keepDisplay
}

const FONT_SIZE_MAP = {
  1: '8pt', 2: '10pt', 3: '12pt', 4: '14pt', 5: '18pt', 6: '24pt', 7: '36pt',
}

function replaceFontTags(root, size) {
  if (!root) return
  root.querySelectorAll('font[size="7"]').forEach((font) => {
    const span = document.createElement('span')
    span.style.fontSize = size
    span.innerHTML = font.innerHTML
    font.replaceWith(span)
  })
}

function convertLegacyFontTags(root) {
  if (!root) return
  ;[...root.querySelectorAll('font')].forEach((font) => {
    const span = document.createElement('span')
    const mapped = FONT_SIZE_MAP[font.getAttribute('size')]
    if (mapped) span.style.fontSize = mapped
    if (font.face) span.style.fontFamily = font.face
    if (font.color) span.style.color = font.color
    const inline = font.getAttribute('style')
    if (inline) span.style.cssText = `${span.style.cssText};${inline}`
    span.innerHTML = font.innerHTML
    font.replaceWith(span)
  })
}

function tidyPastedDom(root, region) {
  if (!root) return
  const isBand = region === 'header' || region === 'footer'
  root.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') || ''
    if (/^file:/i.test(src)) {
      img.remove()
      return
    }
    img.removeAttribute('width')
    img.removeAttribute('height')
    img.style.position = 'static'
    img.style.float = 'none'
    img.style.left = ''
    img.style.top = ''
    img.style.maxWidth = '100%'
    img.style.width = 'auto'
    img.style.height = 'auto'
    img.style.maxHeight = isBand ? '28mm' : '80mm'
  })
  if (isBand) {
    root.querySelectorAll('*').forEach((el) => {
      const pos = String(el.style.position || '').toLowerCase()
      if (pos === 'absolute' || pos === 'fixed' || pos === 'sticky') {
        el.style.position = 'static'
        el.style.left = ''
        el.style.top = ''
        el.style.right = ''
        el.style.bottom = ''
        el.style.zIndex = ''
      }
      if (el.style.float) el.style.float = 'none'
    })
    root.querySelectorAll('table').forEach((table) => {
      table.classList.add('doc-layout')
      table.removeAttribute('width')
      table.style.margin = '0'
      if (region === 'footer') {
        table.style.width = 'auto'
        table.style.maxWidth = '100%'
      } else {
        table.style.width = '100%'
      }
    })
    root.querySelectorAll('td, th').forEach((cell) => {
      cell.removeAttribute('width')
      cell.style.border = 'none'
    })
  }
}

function htmlFromClipboard(raw, region) {
  const cleaned = sanitizePastedHtml(raw, region)
  if (typeof document === 'undefined') return cleaned
  const wrap = document.createElement('div')
  wrap.innerHTML = cleaned
  tidyPastedDom(wrap, region)
  return wrap.innerHTML || '<p></p>'
}

function splitBodyPages(html) {
  const src = String(html || '')
  if (!src.trim()) return ['<p></p>']
  const parts = src.split(/<div[^>]*class="[^"]*page-break[^"]*"[^>]*>\s*<\/div>/gi)
  return (parts.length ? parts : [src]).map((part) => {
    const text = String(part || '').trim()
    return text || '<p></p>'
  })
}

function joinBodyPages(pages) {
  return (pages.length ? pages : ['<p></p>']).map((part) => part || '<p></p>').join('<div class="page-break"></div>')
}

export default function DocumentPageEditor({
  value,
  onChange,
  serviceSignature,
  serviceSignatureLabel,
  onServiceSignatureChange,
}) {
  const editorRef = useRef(null)
  const headerRef = useRef(null)
  const footerRef = useRef(null)
  const stageRef = useRef(null)
  const fileRef = useRef(null)
  const serviceFileRef = useRef(null)
  const pendingServiceInsert = useRef(false)
  const imageMode = useRef('logo')
  const skipSync = useRef(false)
  const selectedRef = useRef(null)
  const dragRef = useRef(null)
  const activeRef = useRef('body')
  const headerOnRef = useRef(false)
  const footerOnRef = useRef(false)
  const bodyRefs = useRef([])
  const pagesHtmlRef = useRef(['<p></p>'])
  const pageCountRef = useRef(1)
  const activePageRef = useRef(0)
  const fitModeRef = useRef(false)
  const paginateTimer = useRef(null)
  const paginateLock = useRef(false)
  const suppressPaginate = useRef(false)
  const focusAfterPaginate = useRef(null)
  const [box, setBox] = useState(null)
  const [selectedKind, setSelectedKind] = useState(null)
  const [widgetOpts, setWidgetOpts] = useState(null)
  const [headerOn, setHeaderOn] = useState(false)
  const [footerOn, setFooterOn] = useState(false)
  const [pageCount, setPageCount] = useState(1)
  const [headerSnap, setHeaderSnap] = useState('<p></p>')
  const [footerSnap, setFooterSnap] = useState('<p></p>')
  const [headerBandStyle, setHeaderBandStyle] = useState('')
  const [footerBandStyle, setFooterBandStyle] = useState('')
  const [headerH, setHeaderH] = useState(0)
  const [footerH, setFooterH] = useState(0)
  const [iconOpen, setIconOpen] = useState(false)
  const [iconSize, setIconSize] = useState(22)
  const [viewScale, setViewScale] = useState(1)
  const [fitMode, setFitMode] = useState(false)
  const viewScaleRef = useRef(1)

  function getScale() {
    return viewScaleRef.current || 1
  }

  function computeFitScale() {
    const stage = stageRef.current
    if (!stage) return 0.72
    const availW = Math.max(280, stage.clientWidth - 48)
    return Math.max(0.5, Math.min(availW / A4_WIDTH_PX, 0.9))
  }

  function applyZoom(next, useFit = false) {
    fitModeRef.current = useFit
    setFitMode(useFit)
    const rounded = Math.round(Math.max(0.5, Math.min(1.5, next)) * 100) / 100
    viewScaleRef.current = rounded
    setViewScale(rounded)
    updateBox()
  }

  function zoomBy(direction) {
    const cur = getScale()
    if (direction < 0) {
      const prev = [...ZOOM_STEPS].reverse().find((step) => step < cur - 0.001)
      applyZoom(prev ?? ZOOM_STEPS[0])
      return
    }
    const next = ZOOM_STEPS.find((step) => step > cur + 0.001)
    applyZoom(next ?? ZOOM_STEPS[ZOOM_STEPS.length - 1])
  }

  function isTextBox(el) {
    return !!el?.classList?.contains('doc-textbox')
  }

  function applyTextBoxLook(el) {
    if (!isTextBox(el)) return
    const border = el.getAttribute('data-border') !== '0'
    const fill = el.getAttribute('data-fill') !== '0'
    const color = el.getAttribute('data-fill-color') || '#ffffff'
    el.style.border = border ? '1px solid #111111' : 'none'
    el.style.background = fill ? color : 'transparent'
    el.style.padding = '8px'
  }

  function refreshWidgetOpts(el = selectedRef.current) {
    if (!isTextBox(el) || !el.isConnected) {
      setWidgetOpts(null)
      return
    }
    const r = el.getBoundingClientRect()
    setWidgetOpts({
      border: el.getAttribute('data-border') !== '0',
      fill: el.getAttribute('data-fill') !== '0',
      fillColor: el.getAttribute('data-fill-color') || '#ffffff',
      width: Math.round(parseFloat(el.style.width) || r.width),
      height: Math.round(parseFloat(el.style.height) || r.height),
    })
  }

  function regionRoots() {
    return [headerRef.current, footerRef.current, ...bodyRefs.current].filter(Boolean)
  }

  function regionOf(el) {
    return el?.closest?.('[data-doc-region]') || bodyRefs.current[activePageRef.current] || editorRef.current
  }

  function currentPage() {
    if (activeRef.current === 'header' && headerOnRef.current) return headerRef.current
    if (activeRef.current === 'footer' && footerOnRef.current) return footerRef.current
    return bodyRefs.current[activePageRef.current] || bodyRefs.current[0] || editorRef.current
  }

  function htmlLooksEmpty(html) {
    const wrap = document.createElement('div')
    wrap.innerHTML = String(html || '')
    return isBodyEmpty(wrap)
  }

  function collectBodyHtml() {
    const n = Math.max(pageCountRef.current || 0, (pagesHtmlRef.current || []).length)
    const out = []
    for (let i = 0; i < n; i += 1) {
      const live = bodyRefs.current[i]
      const stored = pagesHtmlRef.current[i] || ''
      if (live && !isBodyEmpty(live)) out.push(live.innerHTML || '<p></p>')
      else if (!htmlLooksEmpty(stored)) out.push(stored)
      else out.push((live && live.innerHTML) || stored || '<p></p>')
    }
    return out
  }

  function syncBandClones() {
    setHeaderSnap(headerRef.current?.innerHTML || '<p></p>')
    setFooterSnap(footerRef.current?.innerHTML || '<p></p>')
    setHeaderBandStyle(headerRef.current?.getAttribute('style') || headerRef.current?.style?.cssText || '')
    setFooterBandStyle(footerRef.current?.getAttribute('style') || footerRef.current?.style?.cssText || '')
  }

  function isBodyEmpty(el) {
    if (!el) return true
    if (el.querySelector('img, table, .doc-textbox, .doc-box, svg')) return false
    return !String(el.innerText || '').replace(/\u00a0/g, ' ').trim()
  }

  function bodyOverflows(el) {
    if (!el || el.clientHeight < 40) return false
    return el.scrollHeight > el.clientHeight + 4
  }

  function unwrapSingleWrapper(body) {
    let guard = 0
    while (body && body.children.length === 1 && guard < 12) {
      guard += 1
      const only = body.children[0]
      const tag = only.tagName
      if (!['DIV', 'SPAN', 'FONT', 'CENTER', 'SECTION', 'ARTICLE'].includes(tag)) break
      if (only.classList.contains('signature-block') || only.classList.contains('doc-textbox') || only.classList.contains('doc-box')) break
      if (only.querySelector('.doc-textbox, img[style*="absolute"]')) break
      if (!only.children.length) break
      while (only.firstChild) body.appendChild(only.firstChild)
      only.remove()
    }
  }

  function lastMovableBlock(body) {
    const kids = [...body.children]
    if (kids.length < 2) return null
    return kids[kids.length - 1]
  }

  function splitOverflowingBlock(body) {
    if (!bodyOverflows(body) || body.children.length !== 1) return
    unwrapSingleWrapper(body)
    if (body.children.length !== 1) return
    const only = body.children[0]
    if (only.tagName === 'TABLE') {
      const rows = [...only.querySelectorAll(':scope > tbody > tr, :scope > tr')]
      if (rows.length < 2) return
      const lastRow = rows[rows.length - 1]
      const newTable = only.cloneNode(false)
      const srcParent = lastRow.parentNode
      const destParent = srcParent && srcParent.tagName === 'TBODY'
        ? document.createElement('tbody')
        : newTable
      lastRow.remove()
      if (destParent !== newTable) newTable.appendChild(destParent)
      destParent.appendChild(lastRow)
      const thead = only.querySelector(':scope > thead')
      if (thead) newTable.insertBefore(thead.cloneNode(true), newTable.firstChild)
      body.appendChild(newTable)
      return
    }
    const breaks = [...only.querySelectorAll('br')]
    if (!breaks.length) return
    const br = breaks[breaks.length - 1]
    const nextBlock = document.createElement(only.tagName === 'DIV' ? 'div' : 'p')
    let node = br.nextSibling
    br.remove()
    while (node) {
      const after = node.nextSibling
      nextBlock.appendChild(node)
      node = after
    }
    if (!nextBlock.childNodes.length) nextBlock.innerHTML = '<br>'
    body.appendChild(nextBlock)
  }

  function restoreCaretIn(el) {
    if (!el) return
    el.focus()
    const sel = window.getSelection()
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    sel.removeAllRanges()
    sel.addRange(range)
  }

  function paginateOverflow() {
    if (paginateLock.current || suppressPaginate.current) return
    const first = bodyRefs.current[0]
    if (!first || first.clientHeight < 40) return
    paginateLock.current = true
    let createdPage = false
    try {
      for (let i = 0; i < 30; i += 1) {
        const body = bodyRefs.current[i]
        if (!body) break
        unwrapSingleWrapper(body)
        if (!bodyOverflows(body)) continue
        const moved = []
        while (bodyOverflows(body)) {
          splitOverflowingBlock(body)
          const last = lastMovableBlock(body)
          if (!last) break
          moved.unshift(last)
          last.remove()
        }
        if (!moved.length) continue
        const next = bodyRefs.current[i + 1]
        if (!next) {
          const html = moved.map((node) => node.outerHTML).join('')
          const bodies = collectBodyHtml()
          bodies.splice(i + 1, 0, html)
          pagesHtmlRef.current = bodies
          pageCountRef.current = bodies.length
          createdPage = true
          focusAfterPaginate.current = i + 1
          skipSync.current = true
          setPageCount(bodies.length)
          onChange?.(serializeHtml())
          activePageRef.current = i + 1
          break
        }
        moved.forEach((node) => next.insertBefore(node, next.firstChild))
        restoreCaretIn(moved[moved.length - 1])
        activePageRef.current = i + 1
      }

      if (!createdPage) {
        for (let i = 0; i < pageCountRef.current - 1; i += 1) {
          const body = bodyRefs.current[i]
          const next = bodyRefs.current[i + 1]
          if (!body || !next) continue
          while (next.children.length) {
            const firstChild = next.children[0]
            body.appendChild(firstChild)
            if (bodyOverflows(body)) {
              next.insertBefore(firstChild, next.firstChild)
              break
            }
          }
        }
        while (pageCountRef.current > 1) {
          const idx = pageCountRef.current - 1
          const last = bodyRefs.current[idx]
          const stored = pagesHtmlRef.current[idx] || ''
          if ((last && !isBodyEmpty(last)) || !htmlLooksEmpty(stored)) break
          const bodies = collectBodyHtml().slice(0, -1)
          pagesHtmlRef.current = bodies
          pageCountRef.current = bodies.length
          skipSync.current = true
          setPageCount(bodies.length)
          onChange?.(serializeHtml())
          break
        }
      }
    } finally {
      paginateLock.current = false
    }
  }

  function queuePaginate() {
    if (suppressPaginate.current) return
    if (paginateTimer.current) cancelAnimationFrame(paginateTimer.current)
    paginateTimer.current = requestAnimationFrame(() => {
      paginateTimer.current = null
      paginateOverflow()
    })
  }

  function prepareWidgets() {
    regionRoots().forEach((root) => {
      root.querySelectorAll('img').forEach((img) => {
        img.classList.add('doc-img')
        img.setAttribute('contenteditable', 'false')
        img.draggable = false
      })
      root.querySelectorAll('.doc-textbox').forEach((el) => {
        el.setAttribute('contenteditable', 'false')
        let inner = el.querySelector('.doc-textbox-inner')
        if (!inner) {
          inner = document.createElement('div')
          inner.className = 'doc-textbox-inner'
          inner.innerHTML = el.innerHTML || '<p></p>'
          el.innerHTML = ''
          el.appendChild(inner)
        }
        inner.setAttribute('contenteditable', 'true')
        applyTextBoxLook(el)
      })
    })
  }

  function updateBox() {
    const el = selectedRef.current
    const stage = stageRef.current
    if (!el || !el.isConnected || !stage) {
      setBox(null)
      return
    }
    const ir = el.getBoundingClientRect()
    const sr = stage.getBoundingClientRect()
    setBox({
      left: ir.left - sr.left + stage.scrollLeft,
      top: ir.top - sr.top + stage.scrollTop,
      width: ir.width,
      height: ir.height,
    })
    if (isTextBox(el)) refreshWidgetOpts(el)
  }

  function clearImageSelection() {
    selectedRef.current = null
    setSelectedKind(null)
    setWidgetOpts(null)
    setBox(null)
  }

  function selectWidget(el) {
    selectedRef.current = el
    setSelectedKind(isTextBox(el) ? 'textbox' : 'img')
    prepareWidgets()
    updateBox()
    refreshWidgetOpts(el)
  }

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const fit = () => {
      if (!fitModeRef.current) {
        updateBox()
        return
      }
      const rounded = Math.round(computeFitScale() * 100) / 100
      viewScaleRef.current = rounded
      setViewScale(rounded)
      updateBox()
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(stage)
    window.addEventListener('resize', fit)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', fit)
    }
  }, [])

  useEffect(() => {
    headerOnRef.current = headerOn
  }, [headerOn])

  useEffect(() => {
    footerOnRef.current = footerOn
  }, [footerOn])

  useEffect(() => {
    const el = editorRef.current
    if (!el && !bodyRefs.current[0]) return
    if (skipSync.current) {
      skipSync.current = false
      prepareWidgets()
      syncBandClones()
      return
    }
    const parts = splitDocumentHtml(value)
    setHeaderOn(parts.headerOn)
    setFooterOn(parts.footerOn)
    headerOnRef.current = parts.headerOn
    footerOnRef.current = parts.footerOn
    if (headerRef.current) {
      headerRef.current.innerHTML = htmlFromClipboard(parts.header, 'header')
      applyBandStyle(headerRef.current, parts.headerStyle)
      convertLegacyFontTags(headerRef.current)
      tidyPastedDom(headerRef.current, 'header')
    }
    if (footerRef.current) {
      footerRef.current.innerHTML = htmlFromClipboard(parts.footer, 'footer')
      applyBandStyle(footerRef.current, parts.footerStyle)
      convertLegacyFontTags(footerRef.current)
      tidyPastedDom(footerRef.current, 'footer')
    }
    const chunks = splitBodyPages(parts.body)
    pagesHtmlRef.current = chunks
    pageCountRef.current = chunks.length
    setPageCount(chunks.length)
    chunks.forEach((html, i) => {
      if (bodyRefs.current[i]) {
        bodyRefs.current[i].innerHTML = html
        applyBandStyle(bodyRefs.current[i], parts.bodyStyle)
        convertLegacyFontTags(bodyRefs.current[i])
      }
    })
    setHeaderSnap(parts.header)
    setFooterSnap(parts.footer)
    setHeaderBandStyle(parts.headerStyle || '')
    setFooterBandStyle(parts.footerStyle || '')
    const nextHeaderH = parseBandHeightMm(parts.headerStyle, 0)
    let nextFooterH = parseBandHeightMm(parts.footerStyle, 0)
    if (nextFooterH === 36) nextFooterH = 0
    setHeaderH(nextHeaderH)
    setFooterH(nextFooterH)
    if (headerRef.current && parts.headerOn) {
      if (nextHeaderH) Object.assign(headerRef.current.style, bandHeightStyle(nextHeaderH))
      else {
        headerRef.current.style.minHeight = ''
        headerRef.current.style.height = ''
        headerRef.current.style.maxHeight = ''
        headerRef.current.style.overflow = ''
      }
    }
    if (footerRef.current && parts.footerOn) {
      if (nextFooterH) Object.assign(footerRef.current.style, bandHeightStyle(nextFooterH))
      else {
        footerRef.current.style.minHeight = ''
        footerRef.current.style.height = ''
        footerRef.current.style.maxHeight = ''
        footerRef.current.style.overflow = ''
      }
    }
    clearImageSelection()
    prepareWidgets()
    queuePaginate()
  }, [value])

  useEffect(() => {
    if (!serviceSignature) return
    let changed = false
    regionRoots().forEach((root) => {
      if (!root) return
      root.querySelectorAll('img[data-service-signature="1"]').forEach((img) => {
        if (img.getAttribute('src') !== serviceSignature) {
          img.setAttribute('src', serviceSignature)
          changed = true
        }
      })
      const label = String(serviceSignatureLabel || '')
      root.querySelectorAll('.doc-service-signature-caption').forEach((el) => {
        if ((el.textContent || '') !== label) {
          el.textContent = label
          changed = true
        }
      })
    })
    if (changed) emitChange()
  }, [serviceSignature, serviceSignatureLabel])

  useLayoutEffect(() => {
    const chunks = pagesHtmlRef.current
    if (!chunks || chunks.length !== pageCount) return
    bodyRefs.current.length = pageCount
    chunks.forEach((html, i) => {
      const node = bodyRefs.current[i]
      if (node && node.innerHTML !== html) node.innerHTML = html
    })
    prepareWidgets()
    const focusIdx = focusAfterPaginate.current
    if (focusIdx != null) {
      focusAfterPaginate.current = null
      const node = bodyRefs.current[focusIdx]
      restoreCaretIn(node?.lastElementChild || node)
    }
    if (suppressPaginate.current) {
      suppressPaginate.current = false
      return
    }
    queuePaginate()
  }, [pageCount])

  useEffect(() => {
    function onMove(e) {
      const d = dragRef.current
      const el = selectedRef.current
      const page = regionOf(el)
      if (!d || !el || !page) return
      if (d.type === 'move') {
        if (!d.started) {
          if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 5) return
          d.started = true
          makeAbsolute(el)
        }
        const scale = getScale()
        const pr = page.getBoundingClientRect()
        const w = el.offsetWidth
        const left = Math.max(0, Math.min((e.clientX - pr.left - d.offsetX) / scale, page.clientWidth - Math.max(40, w)))
        const top = Math.max(0, Math.min((e.clientY - pr.top - d.offsetY) / scale, page.scrollHeight - 24))
        el.style.left = `${left}px`
        el.style.top = `${top}px`
        updateBox()
        return
      }
      if (d.type === 'resize') {
        const scale = getScale()
        const dx = (e.clientX - d.x) / scale
        const dy = (e.clientY - d.y) / scale
        let newW = d.w
        let newH = d.h
        if (d.corner.includes('e')) newW = d.w + dx
        if (d.corner.includes('w')) newW = d.w - dx
        if (d.corner.includes('s')) newH = d.h + dy
        if (d.corner.includes('n')) newH = d.h - dy
        if (d.lockRatio) {
          if (d.corner === 'n' || d.corner === 's') newW = newH * d.ratio
          else newH = newW / d.ratio
          newW = Math.max(40, newW)
          newH = Math.max(30, newH)
          el.style.width = `${newW}px`
          el.style.height = 'auto'
          el.style.maxWidth = 'none'
        } else {
          newW = Math.max(80, newW)
          newH = Math.max(40, newH)
          el.style.width = `${newW}px`
          el.style.height = `${newH}px`
        }
        if (el.style.position === 'absolute') {
          if (d.corner.includes('w')) el.style.left = `${d.left + (d.w - newW)}px`
          if (d.corner.includes('n')) el.style.top = `${d.top + (d.h - newH)}px`
        }
        updateBox()
      }
    }

    function onUp() {
      if (!dragRef.current) return
      dragRef.current = null
      emitChange()
    }

    function onKey(e) {
      const el = selectedRef.current
      if (!el) return
      if (e.key !== 'Delete' && e.key !== 'Backspace') return
      const tag = document.activeElement?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (isTextBox(el)) {
        const inner = el.querySelector('.doc-textbox-inner')
        const sel = window.getSelection()
        if (inner && (inner === document.activeElement || inner.contains(document.activeElement) || (sel?.anchorNode && inner.contains(sel.anchorNode)))) {
          return
        }
      }
      e.preventDefault()
      el.remove()
      clearImageSelection()
      emitChange()
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  function serializeHtml(hOn = headerOnRef.current, fOn = footerOnRef.current) {
    const bodies = collectBodyHtml()
    pagesHtmlRef.current = bodies
    const bodyInner = joinBodyPages(bodies)
    if (!hOn && !fOn) return bodyInner
    const header = hOn ? `<div class="doc-header"${bandStyleAttr(headerRef.current)}>${headerRef.current?.innerHTML || '<p></p>'}</div>` : ''
    const footer = fOn ? `<div class="doc-footer"${bandStyleAttr(footerRef.current)}>${footerRef.current?.innerHTML || '<p></p>'}</div>` : ''
    return `${header}<div class="doc-body"${bandStyleAttr(bodyRefs.current[0])}>${bodyInner}</div>${footer}`
  }

  function emitChange() {
    skipSync.current = true
    onChange?.(serializeHtml())
    prepareWidgets()
    syncBandClones()
    updateBox()
    if (activeRef.current === 'body') queuePaginate()
  }

  function regionName(el) {
    return el?.closest?.('[data-doc-region]')?.getAttribute('data-doc-region') || ''
  }

  function isBandWidget(el) {
    const region = regionName(el)
    return region === 'header' || region === 'footer'
  }

  function makeAbsolute(el) {
    if (isBandWidget(el)) return
    if (el.style.position === 'absolute') return
    const page = regionOf(el)
    const pr = page.getBoundingClientRect()
    const ir = el.getBoundingClientRect()
    const parent = el.parentElement
    if (parent && parent !== page && parent.tagName === 'P' && parent.childElementCount === 1) {
      parent.replaceWith(el)
    }
    const scale = getScale()
    el.style.position = 'absolute'
    el.style.left = `${(ir.left - pr.left) / scale}px`
    el.style.top = `${(ir.top - pr.top) / scale}px`
    el.style.width = `${ir.width / scale}px`
    if (!isTextBox(el)) {
      el.style.height = 'auto'
      el.style.maxWidth = 'none'
    }
    el.style.margin = '0'
    el.style.float = 'none'
    el.style.zIndex = '3'
  }

  function startMoveDrag(e, el, immediate = false) {
    if (isBandWidget(el) && !isTextBox(el)) return
    const ir = el.getBoundingClientRect()
    dragRef.current = {
      type: 'move',
      started: immediate || el.style.position === 'absolute',
      x: e.clientX,
      y: e.clientY,
      offsetX: e.clientX - ir.left,
      offsetY: e.clientY - ir.top,
    }
  }

  function focusEditor() {
    currentPage()?.focus()
  }

  function run(command, value = null) {
    focusEditor()
    exec(command, value)
    emitChange()
  }

  function insertHtml(html) {
    focusEditor()
    exec('insertHTML', html)
    emitChange()
  }

  function insertIcon(item) {
    const size = iconSize
    insertHtml(
      `<span class="doc-icon" contenteditable="false" data-icon="${item.id}" title="${item.label}" style="display:inline-block;width:${size}px;height:${size}px;vertical-align:middle;line-height:0">${item.svg}</span>&nbsp;`
    )
    setIconOpen(false)
  }

  function applyBandHeight(which, mm, silent = false) {
    const n = Math.max(0, Math.min(90, Math.round(Number(mm) || 0)))
    const el = which === 'header' ? headerRef.current : footerRef.current
    if (el) {
      if (n > 0) Object.assign(el.style, bandHeightStyle(n))
      else {
        el.style.minHeight = ''
        el.style.height = ''
        el.style.maxHeight = ''
        el.style.overflow = ''
      }
    }
    if (which === 'header') setHeaderH(n)
    else setFooterH(n)
    if (!silent) emitChange()
  }

  function currentBandMm(which) {
    const stated = which === 'header' ? headerH : footerH
    if (stated > 0) return stated
    const el = which === 'header' ? headerRef.current : footerRef.current
    if (!el) return 40
    return Math.max(20, Math.round((el.offsetHeight * 25.4) / 96))
  }

  function nudgeBandHeight(which, delta) {
    applyBandHeight(which, currentBandMm(which) + delta)
  }

  function onBandResizeDown(e, which) {
    e.preventDefault()
    e.stopPropagation()
    const startY = e.clientY
    const start = currentBandMm(which)
    const scale = getScale()
    function onMove(ev) {
      const dy = (ev.clientY - startY) / scale
      const dmm = (dy * 25.4) / 96
      const next = which === 'header' ? start + dmm : start - dmm
      applyBandHeight(which, next, true)
    }
    function onUp() {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      emitChange()
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  function applyTextTransform(value) {
    const block = closestBlock()
    if (!block) return
    block.style.textTransform = value
    emitChange()
  }

  function applyParagraphSpace(side, mm) {
    const block = closestBlock()
    if (!block) return
    const key = side === 'before' ? 'marginTop' : 'marginBottom'
    block.style[key] = `${mm}mm`
    emitChange()
  }

  function onPaste(e, region) {
    e.preventDefault()
    const html = e.clipboardData?.getData('text/html') || ''
    const text = e.clipboardData?.getData('text/plain') || ''
    const cleaned = /<[a-z]/i.test(html)
      ? htmlFromClipboard(html, region)
      : String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\r?\n/g, '<br>')
    exec('insertHTML', cleaned || '<p></p>')
    emitChange()
  }

  function closestBlock() {
    const sel = window.getSelection()
    if (!sel?.rangeCount) return null
    let node = sel.anchorNode
    if (node?.nodeType === 3) node = node.parentElement
    while (node && node !== document.body) {
      if (node.getAttribute?.('data-doc-region')) break
      const tag = node.tagName
      if (['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'TD', 'TH'].includes(tag)) return node
      node = node.parentElement
    }
    return null
  }

  function insertVariable(key) {
    if (key === 'signature') {
      insertSignatureSlot()
      return
    }
    if (key === 'signature_service') {
      insertServiceSignatureSlot()
      return
    }
    const item = VARIABLES.find((v) => v.key === key)
    if (!item) return
    insertHtml(
      `<span class="doc-var" contenteditable="false" data-var="${item.key}">{{${item.label}}}</span>`
    )
  }

  function insertSignatureSlot() {
    insertHtml(
      `<div class="doc-signature-slot" contenteditable="false">Zone de signature — remplacée à la génération du PDF</div>`
    )
  }

  function serviceSignatureMarkup(src, width = '160px') {
    const caption = serviceSignatureLabel
      ? `<p class="doc-service-signature-caption">${String(serviceSignatureLabel).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`
      : ''
    return `<div class="doc-service-signature-slot"><img class="doc-img" data-service-signature="1" alt="Signature du service" src="${src}" style="width:${width};height:auto;display:block" />${caption}</div>`
  }

  function insertServiceSignatureSlot() {
    if (!serviceSignature) {
      pendingServiceInsert.current = true
      serviceFileRef.current?.click()
      return
    }
    insertHtml(serviceSignatureMarkup(serviceSignature))
  }

  function onServicePickFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      alert('Choisissez une image (PNG, JPG).')
      return
    }
    if (file.size > 1.5 * 1024 * 1024) {
      alert('L’image ne doit pas dépasser 1,5 Mo.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const src = String(reader.result || '')
      onServiceSignatureChange?.(src)
      if (pendingServiceInsert.current) {
        pendingServiceInsert.current = false
        insertHtml(serviceSignatureMarkup(src))
      }
    }
    reader.readAsDataURL(file)
  }

  function applyFontSize(size) {
    focusEditor()
    exec('fontSize', '7')
    regionRoots().forEach((root) => replaceFontTags(root, size))
    emitChange()
  }

  function applyStyle(tag) {
    focusEditor()
    if (tag === 'p') run('formatBlock', 'p')
    else if (tag === 'blockquote') run('formatBlock', 'blockquote')
    else run('formatBlock', tag)
  }

  function applyLineHeight(value) {
    focusEditor()
    const block = closestBlock()
    if (block) {
      block.style.lineHeight = value
      emitChange()
    }
  }

  function insertTable(rows, cols, layout = false) {
    const cls = layout ? ' class="doc-layout"' : ' class="doc-table"'
    let html = `<table${cls}><tbody>`
    for (let r = 0; r < rows; r += 1) {
      html += '<tr>'
      for (let c = 0; c < cols; c += 1) html += '<td><br></td>'
      html += '</tr>'
    }
    html += '</tbody></table><p><br></p>'
    insertHtml(html)
  }

  function insertLink() {
    const url = window.prompt('Adresse du lien (https://…)')
    if (!url) return
    run('createLink', url)
  }

  function insertBox() {
    insertHtml('<div class="doc-box"><p>Texte encadré</p></div><p><br></p>')
  }

  function insertTextBox() {
    const page = currentPage()
    if (!page) return
    const el = document.createElement('div')
    el.className = 'doc-textbox'
    el.setAttribute('contenteditable', 'false')
    el.setAttribute('data-border', '1')
    el.setAttribute('data-fill', '1')
    el.setAttribute('data-fill-color', '#ffffff')
    const count = page.querySelectorAll('.doc-textbox').length
    el.style.cssText = `position:absolute;left:${72 + (count % 4) * 16}px;top:${72 + (count % 4) * 16}px;width:280px;height:110px;z-index:4;`
    applyTextBoxLook(el)
    const inner = document.createElement('div')
    inner.className = 'doc-textbox-inner'
    inner.setAttribute('contenteditable', 'true')
    inner.innerHTML = '<p>Zone de texte</p>'
    el.appendChild(inner)
    page.appendChild(el)
    selectWidget(el)
    emitChange()
    setTimeout(() => inner.focus(), 0)
  }

  function insertPageBreak() {
    suppressPaginate.current = true
    const body = currentPage()
    const idx = Number(body?.dataset?.pageIndex ?? activePageRef.current ?? 0)
    let nextHtml = '<p><br></p>'
    if (body?.dataset?.docRegion === 'body') {
      const sel = window.getSelection()
      if (sel?.rangeCount && body.contains(sel.anchorNode)) {
        const caret = sel.getRangeAt(0)
        const rest = document.createRange()
        rest.setStart(caret.endContainer, caret.endOffset)
        rest.setEnd(body, body.childNodes.length)
        const wrap = document.createElement('div')
        wrap.appendChild(rest.extractContents())
        const extracted = String(wrap.innerHTML || '').trim()
        if (extracted) nextHtml = wrap.innerHTML
        if (!String(body.innerHTML).replace(/<br\s*\/?>/gi, '').replace(/&nbsp;/g, ' ').replace(/<p>\s*<\/p>/gi, '').trim()) {
          body.innerHTML = '<p><br></p>'
        }
      }
    }
    const bodies = collectBodyHtml()
    const safeIdx = Math.max(0, Math.min(idx, bodies.length - 1))
    bodies[safeIdx] = bodyRefs.current[safeIdx]?.innerHTML || bodies[safeIdx]
    bodies.splice(safeIdx + 1, 0, nextHtml)
    pagesHtmlRef.current = bodies
    pageCountRef.current = bodies.length
    activePageRef.current = safeIdx + 1
    skipSync.current = true
    setPageCount(bodies.length)
    onChange?.(serializeHtml())
    setTimeout(() => {
      const node = bodyRefs.current[safeIdx + 1]
      node?.focus()
    }, 0)
  }

  function onPickFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      alert('Choisissez une image (PNG, JPG, SVG).')
      return
    }
    if (file.size > 1.5 * 1024 * 1024) {
      alert('L’image ne doit pas dépasser 1,5 Mo.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const width = imageMode.current === 'logo' ? '180px' : '320px'
      insertHtml(`<p style="text-align:center"><img class="doc-img" src="${reader.result}" alt="" style="width:${width};height:auto" /></p>`)
    }
    reader.readAsDataURL(file)
  }

  function onEditorMouseDown(e, region) {
    if (region) activeRef.current = region
    const pageIndex = e.currentTarget?.dataset?.pageIndex
    if (pageIndex != null) activePageRef.current = Number(pageIndex)
    const page = regionOf(e.target) || editorRef.current
    const textbox = e.target.closest('.doc-textbox')
    if (textbox && page?.contains(textbox)) {
      selectWidget(textbox)
      if (e.target.closest('.doc-textbox-inner')) return
      e.preventDefault()
      startMoveDrag(e, textbox, true)
      return
    }
    const img = e.target.closest('img')
    if (img && page?.contains(img)) {
      e.preventDefault()
      selectWidget(img)
      startMoveDrag(e, img, false)
      return
    }
    if (!e.target.closest(`.${styles.overlay}`)) clearImageSelection()
  }

  function onHandleMouseDown(corner, e) {
    e.preventDefault()
    e.stopPropagation()
    const el = selectedRef.current
    if (!el) return
    dragRef.current = {
      type: 'resize',
      lockRatio: !isTextBox(el),
      corner,
      x: e.clientX,
      y: e.clientY,
      w: el.offsetWidth,
      h: el.offsetHeight,
      ratio: el.offsetWidth / Math.max(1, el.offsetHeight),
      left: parseFloat(el.style.left) || 0,
      top: parseFloat(el.style.top) || 0,
    }
  }

  function onMoveGripDown(e) {
    e.preventDefault()
    e.stopPropagation()
    if (selectedRef.current) startMoveDrag(e, selectedRef.current, true)
  }

  function alignImage(mode) {
    const img = selectedRef.current
    const page = regionOf(img)
    if (!img || !page) return
    img.style.position = ''
    img.style.left = ''
    img.style.top = ''
    img.style.zIndex = ''
    img.style.float = ''
    img.style.margin = ''
    let wrap = img.parentElement
    if (wrap === page || wrap.tagName !== 'P') {
      const p = document.createElement('p')
      img.replaceWith(p)
      p.appendChild(img)
      wrap = p
    }
    wrap.style.textAlign = ''
    if (mode === 'left' || mode === 'center' || mode === 'right') {
      wrap.style.textAlign = mode
    } else if (mode === 'float-left') {
      img.style.float = 'left'
      img.style.margin = '0 12px 8px 0'
    } else if (mode === 'float-right') {
      img.style.float = 'right'
      img.style.margin = '0 0 8px 12px'
    }
    emitChange()
  }

  function deleteImage() {
    if (!selectedRef.current) return
    selectedRef.current.remove()
    clearImageSelection()
    emitChange()
  }

  function setTextBoxBorder(on) {
    const el = selectedRef.current
    if (!isTextBox(el)) return
    el.setAttribute('data-border', on ? '1' : '0')
    applyTextBoxLook(el)
    emitChange()
    refreshWidgetOpts()
  }

  function setTextBoxFill(on) {
    const el = selectedRef.current
    if (!isTextBox(el)) return
    el.setAttribute('data-fill', on ? '1' : '0')
    applyTextBoxLook(el)
    emitChange()
    refreshWidgetOpts()
  }

  function setTextBoxFillColor(color) {
    const el = selectedRef.current
    if (!isTextBox(el)) return
    el.setAttribute('data-fill-color', color)
    el.setAttribute('data-fill', '1')
    applyTextBoxLook(el)
    emitChange()
    refreshWidgetOpts()
  }

  function setTextBoxSize(dim, value) {
    const el = selectedRef.current
    if (!isTextBox(el)) return
    const n = Math.max(40, Number(value) || 40)
    el.style[dim] = `${n}px`
    emitChange()
    updateBox()
    refreshWidgetOpts()
  }

  function alignTextBox(align) {
    const inner = selectedRef.current?.querySelector('.doc-textbox-inner')
    if (!inner) return
    inner.style.textAlign = align
    emitChange()
  }

  function pickImage(mode) {
    imageMode.current = mode
    fileRef.current?.click()
  }

  function bandHasContent(ref) {
    const el = ref.current
    if (!el) return false
    if (el.querySelector('img, table, .doc-textbox, svg')) return true
    return String(el.innerText || '').replace(/\u00a0/g, ' ').trim().length > 0
  }

  function toggleHeader() {
    const next = !headerOn
    if (!next && bandHasContent(headerRef) && !window.confirm('Retirer l’en-tête ? Son contenu sera perdu.')) return
    if (!next && headerRef.current) headerRef.current.innerHTML = '<p></p>'
    if (next && headerRef.current && !bandHasContent(headerRef)) headerRef.current.innerHTML = '<p></p>'
    headerOnRef.current = next
    setHeaderOn(next)
    if (next) {
      activeRef.current = 'header'
      setTimeout(() => headerRef.current?.focus(), 0)
    }
    skipSync.current = true
    onChange?.(serializeHtml(next, footerOnRef.current))
    syncBandClones()
  }

  function toggleFooter() {
    const next = !footerOn
    if (!next && bandHasContent(footerRef) && !window.confirm('Retirer le pied de page ? Son contenu sera perdu.')) return
    if (!next && footerRef.current) footerRef.current.innerHTML = '<p></p>'
    if (next && footerRef.current && !bandHasContent(footerRef)) footerRef.current.innerHTML = '<p></p>'
    footerOnRef.current = next
    setFooterOn(next)
    if (next) {
      activeRef.current = 'footer'
      setTimeout(() => footerRef.current?.focus(), 0)
    }
    skipSync.current = true
    onChange?.(serializeHtml(headerOnRef.current, next))
    syncBandClones()
  }

  return (
    <div className={styles.wrap}>
      <style>{DOCUMENT_PAGE_CSS}</style>
      <div className={styles.toolbar}>
        <div className={styles.group}>
          <ToolBtn title="Zoom arrière" onClick={() => zoomBy(-1)}>−</ToolBtn>
          <span className={styles.zoomLabel}>{Math.round(viewScale * 100)}%</span>
          <ToolBtn title="Zoom avant" onClick={() => zoomBy(1)}>+</ToolBtn>
          <ToolBtn title="Ajuster à la fenêtre" onClick={() => applyZoom(computeFitScale(), true)} wide active={fitMode}>Ajuster</ToolBtn>
          <ToolBtn title="Taille réelle du PDF" onClick={() => applyZoom(1)} wide active={!fitMode && viewScale === 1}>100%</ToolBtn>
        </div>

        <div className={styles.group}>
          <ToolBtn title="Annuler" onClick={() => run('undo')}>↶</ToolBtn>
          <ToolBtn title="Rétablir" onClick={() => run('redo')}>↷</ToolBtn>
        </div>

        <div className={styles.group}>
          <select className={styles.select} defaultValue="" onChange={(e) => { applyStyle(e.target.value); e.target.value = '' }}>
            <option value="" disabled>Style</option>
            <option value="p">Normal</option>
            <option value="h1">Titre</option>
            <option value="h2">Titre 1</option>
            <option value="h3">Titre 2</option>
            <option value="h4">Titre 3</option>
            <option value="blockquote">Citation</option>
          </select>
          <select className={styles.selectWide} defaultValue="" onChange={(e) => { run('fontName', e.target.value); e.target.value = '' }}>
            <option value="" disabled>Police</option>
            {FONTS.map((f) => (
              <option key={f.value} value={f.value}>{f.label}</option>
            ))}
          </select>
          <select className={styles.select} defaultValue="" onChange={(e) => { applyFontSize(e.target.value); e.target.value = '' }}>
            <option value="" disabled>Taille</option>
            {SIZES.map((s) => (
              <option key={s} value={s}>{s.replace('pt', '')}</option>
            ))}
          </select>
        </div>

        <div className={styles.group}>
          <ToolBtn title="Gras" onClick={() => run('bold')}><b>B</b></ToolBtn>
          <ToolBtn title="Italique" onClick={() => run('italic')}><i>I</i></ToolBtn>
          <ToolBtn title="Souligné" onClick={() => run('underline')}><u>U</u></ToolBtn>
          <ToolBtn title="Barré" onClick={() => run('strikeThrough')}><s>S</s></ToolBtn>
          <ToolBtn title="Indice" onClick={() => run('subscript')}>x<sub>2</sub></ToolBtn>
          <ToolBtn title="Exposant" onClick={() => run('superscript')}>x<sup>2</sup></ToolBtn>
        </div>

        <div className={styles.group}>
          <input className={styles.color} type="color" title="Couleur du texte" defaultValue="#111111" onChange={(e) => run('foreColor', e.target.value)} />
          <input className={styles.color} type="color" title="Surlignage" defaultValue="#fff59d" onChange={(e) => run('hiliteColor', e.target.value)} />
          <ToolBtn title="Effacer la mise en forme" onClick={() => run('removeFormat')}>Tx</ToolBtn>
        </div>

        <div className={styles.group}>
          <ToolBtn title="Aligner à gauche" onClick={() => run('justifyLeft')}>⬅</ToolBtn>
          <ToolBtn title="Centrer" onClick={() => run('justifyCenter')}>↔</ToolBtn>
          <ToolBtn title="Aligner à droite" onClick={() => run('justifyRight')}>➡</ToolBtn>
          <ToolBtn title="Justifier" onClick={() => run('justifyFull')}>☰</ToolBtn>
          <ToolBtn title="Diminuer le retrait" onClick={() => run('outdent')}>⇤</ToolBtn>
          <ToolBtn title="Augmenter le retrait" onClick={() => run('indent')}>⇥</ToolBtn>
        </div>

        <div className={styles.group}>
          <ToolBtn title="Liste à puces" onClick={() => run('insertUnorderedList')}>•</ToolBtn>
          <ToolBtn title="Liste numérotée" onClick={() => run('insertOrderedList')}>1.</ToolBtn>
          <select className={styles.select} defaultValue="" onChange={(e) => { applyLineHeight(e.target.value); e.target.value = '' }}>
            <option value="" disabled>Interligne</option>
            <option value="1">Simple</option>
            <option value="1.15">1,15</option>
            <option value="1.5">1,5</option>
            <option value="2">Double</option>
          </select>
        </div>

        <div className={styles.group}>
          <select className={styles.selectWide} defaultValue="" onChange={(e) => {
            const v = e.target.value
            e.target.value = ''
            if (v === '2x2') insertTable(2, 2)
            else if (v === '3x3') insertTable(3, 3)
            else if (v === '4x2') insertTable(4, 2)
            else if (v === '2x4') insertTable(2, 4)
            else if (v === '1x2') insertTable(1, 2, true)
            else if (v === '1x3') insertTable(1, 3, true)
            else if (v === '2col') insertTable(1, 2, true)
          }}>
            <option value="" disabled>Tableau / colonnes</option>
            <option value="2x2">Tableau 2 × 2</option>
            <option value="3x3">Tableau 3 × 3</option>
            <option value="4x2">Tableau 4 × 2</option>
            <option value="2x4">Tableau 2 × 4</option>
            <option value="2col">2 colonnes (sans bordure)</option>
            <option value="1x3">3 colonnes (sans bordure)</option>
          </select>
          <ToolBtn title="Ligne horizontale" onClick={() => run('insertHorizontalRule')} wide>—</ToolBtn>
          <ToolBtn title="Zone de texte déplaçable" onClick={insertTextBox} wide>Zone de texte</ToolBtn>
          <ToolBtn title="Encadré" onClick={insertBox} wide>Cadre</ToolBtn>
          <ToolBtn title="Zone de signature (emplacement sur le PDF)" onClick={insertSignatureSlot} wide>Signature</ToolBtn>
          <ToolBtn title="Placer la signature du service (image)" onClick={insertServiceSignatureSlot} wide>Signature service</ToolBtn>
          <ToolBtn title="Saut de page : crée une nouvelle feuille A4" onClick={insertPageBreak} wide>Saut de page</ToolBtn>
          <ToolBtn title="En-tête répété sur chaque page du PDF" onClick={toggleHeader} wide active={headerOn}>En-tête</ToolBtn>
          <ToolBtn title="Pied de page répété sur chaque page du PDF" onClick={toggleFooter} wide active={footerOn}>Pied de page</ToolBtn>
        </div>

        <div className={styles.group}>
          <div className={styles.iconWrap}>
            <ToolBtn title="Insérer une icône" onClick={() => setIconOpen((v) => !v)} wide active={iconOpen}>Icônes</ToolBtn>
            {iconOpen && (
              <div className={styles.iconPop} onMouseDown={(e) => e.preventDefault()}>
                <div className={styles.iconSizes}>
                  {ICON_SIZES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={iconSize === s ? styles.btnOn : ''}
                      onClick={() => setIconSize(s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <div className={styles.iconGrid}>
                  {ICONS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      title={item.label}
                      className={styles.iconBtn}
                      onClick={() => insertIcon(item)}
                      dangerouslySetInnerHTML={{ __html: item.svg }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
          <select className={styles.select} defaultValue="" onChange={(e) => { if (e.target.value) insertHtml(e.target.value); e.target.value = '' }}>
            <option value="" disabled>Caractères</option>
            {SPECIAL_CHARS.map((ch) => (
              <option key={ch} value={ch}>{ch}</option>
            ))}
          </select>
        </div>

        {headerOn || footerOn ? (
          <div className={styles.group}>
            {headerOn && (
              <>
                <span className={styles.sizeField}>En-tête</span>
                <ToolBtn title="Réduire l’en-tête" onClick={() => nudgeBandHeight('header', -4)}>−</ToolBtn>
                <select className={styles.select} value={String(headerH)} onChange={(e) => applyBandHeight('header', Number(e.target.value))}>
                  <option value="0">Auto</option>
                  {[...new Set([...BAND_HEIGHTS, headerH].filter((h) => h > 0))].sort((a, b) => a - b).map((h) => (
                    <option key={`h${h}`} value={h}>{h} mm</option>
                  ))}
                </select>
                <ToolBtn title="Agrandir l’en-tête" onClick={() => nudgeBandHeight('header', 4)}>+</ToolBtn>
              </>
            )}
            {footerOn && (
              <>
                <span className={styles.sizeField}>Pied</span>
                <ToolBtn title="Réduire le pied de page" onClick={() => nudgeBandHeight('footer', -4)}>−</ToolBtn>
                <select className={styles.select} value={String(footerH)} onChange={(e) => applyBandHeight('footer', Number(e.target.value))}>
                  <option value="0">Auto</option>
                  {[...new Set([...BAND_HEIGHTS, footerH].filter((h) => h > 0))].sort((a, b) => a - b).map((h) => (
                    <option key={`f${h}`} value={h}>{h} mm</option>
                  ))}
                </select>
                <ToolBtn title="Agrandir le pied de page" onClick={() => nudgeBandHeight('footer', 4)}>+</ToolBtn>
              </>
            )}
          </div>
        ) : null}

        <div className={styles.group}>
          <ToolBtn title="Majuscules" onClick={() => applyTextTransform('uppercase')} wide>ABC</ToolBtn>
          <ToolBtn title="Petites capitales" onClick={() => applyTextTransform('small-caps')} wide>Abc</ToolBtn>
          <ToolBtn title="Casse normale" onClick={() => applyTextTransform('none')} wide>abc</ToolBtn>
          <select className={styles.select} defaultValue="" onChange={(e) => { applyParagraphSpace('before', e.target.value); e.target.value = '' }}>
            <option value="" disabled>Espace avant</option>
            <option value="0">0 mm</option>
            <option value="2">2 mm</option>
            <option value="4">4 mm</option>
            <option value="6">6 mm</option>
            <option value="8">8 mm</option>
          </select>
          <select className={styles.select} defaultValue="" onChange={(e) => { applyParagraphSpace('after', e.target.value); e.target.value = '' }}>
            <option value="" disabled>Espace après</option>
            <option value="0">0 mm</option>
            <option value="2">2 mm</option>
            <option value="4">4 mm</option>
            <option value="6">6 mm</option>
            <option value="8">8 mm</option>
          </select>
        </div>

        <div className={styles.group}>
          <ToolBtn title="Insérer un lien" onClick={insertLink} wide>Lien</ToolBtn>
          <ToolBtn title="Insérer une image" onClick={() => pickImage('image')} wide>Image</ToolBtn>
          <ToolBtn title="Insérer un logo" onClick={() => pickImage('logo')} wide>Logo</ToolBtn>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPickFile} />
          <input ref={serviceFileRef} type="file" accept="image/*" hidden onChange={onServicePickFile} />
          <select
            className={styles.selectWide}
            defaultValue=""
            onChange={(e) => {
              insertVariable(e.target.value)
              e.target.value = ''
            }}
          >
            <option value="" disabled>Variable utilisateur…</option>
            {VARIABLES.map((v) => (
              <option key={v.key} value={v.key}>{v.label} — {`{{${v.key}}}`}</option>
            ))}
          </select>
        </div>
      </div>

      <div className={styles.hint}>
        Les sauts de ligne remplissent la feuille A4 puis passent à la page suivante. Le zoom 100% correspond au PDF. En-tête / pied : « Auto » = hauteur du contenu (recommandé pour un papier en-tête collé).
      </div>
      <div className={styles.stage} ref={stageRef} onScroll={updateBox}>
        <div className={styles.pagesStack}>
          {Array.from({ length: pageCount }, (_, i) => (
            <div key={i} className={styles.pageBlock}>
              <div className={styles.pageLabel}>Page {i + 1}{pageCount > 1 ? ` / ${pageCount}` : ''}</div>
              <div
                className={styles.pageFrame}
                style={{
                  '--doc-scale': String(viewScale),
                  width: `calc(210mm * ${viewScale})`,
                  height: `calc(297mm * ${viewScale})`,
                }}
              >
                <div className={`${styles.page} doc-page${headerOn ? ' has-header' : ''}${footerOn ? ' has-footer' : ''}`}>
                  <table className="doc-sheet">
                    <tbody>
                      {headerOn || i === 0 ? (
                        <tr className="doc-row-header" style={headerOn ? undefined : { display: 'none' }}>
                          <td>
                            <div className={styles.sheetCell}>
                              {i === 0 ? (
                                <div
                                  ref={headerRef}
                                  className={`${styles.headerBand} doc-header`}
                                  data-doc-region="header"
                                  contentEditable={headerOn}
                                  suppressContentEditableWarning
                                  spellCheck
                                  onInput={emitChange}
                                  onPaste={(e) => onPaste(e, 'header')}
                                  onBlur={emitChange}
                                  onMouseDown={(e) => onEditorMouseDown(e, 'header')}
                                  style={optionalHeightStyle(headerH)}
                                />
                              ) : (
                                <div
                                  className={`${styles.headerBand} ${styles.bandClone} doc-header`}
                                  style={{ ...cssToObject(headerBandStyle), ...optionalHeightStyle(headerH) }}
                                  dangerouslySetInnerHTML={{ __html: headerSnap }}
                                />
                              )}
                              {headerOn && i === 0 ? (
                                <div
                                  className={`${styles.bandResize} ${styles.bandResizeHeader}`}
                                  title="Glisser pour agrandir l’en-tête"
                                  onMouseDown={(e) => onBandResizeDown(e, 'header')}
                                />
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ) : null}
                      <tr className="doc-row-body">
                        <td>
                          <div
                            ref={(node) => {
                              bodyRefs.current[i] = node
                              if (i === 0) editorRef.current = node
                            }}
                            className={`${styles.bodyBand} doc-body`}
                            data-doc-region="body"
                            data-page-index={i}
                            contentEditable
                            suppressContentEditableWarning
                            spellCheck
                            onInput={emitChange}
                            onPaste={(e) => onPaste(e, 'body')}
                            onBlur={emitChange}
                            onFocus={() => {
                              document.execCommand('defaultParagraphSeparator', false, 'p')
                            }}
                            onMouseDown={(e) => onEditorMouseDown(e, 'body')}
                          />
                        </td>
                      </tr>
                      {footerOn || i === 0 ? (
                        <tr className="doc-row-footer" style={footerOn ? undefined : { display: 'none' }}>
                          <td>
                            <div className={styles.sheetCell}>
                              {footerOn && i === 0 ? (
                                <div
                                  className={`${styles.bandResize} ${styles.bandResizeFooter}`}
                                  title="Glisser pour agrandir le pied de page"
                                  onMouseDown={(e) => onBandResizeDown(e, 'footer')}
                                />
                              ) : null}
                              {i === 0 ? (
                                <div
                                  ref={footerRef}
                                  className={`${styles.footerBand} doc-footer`}
                                  data-doc-region="footer"
                                  contentEditable={footerOn}
                                  suppressContentEditableWarning
                                  spellCheck
                                  onInput={emitChange}
                                  onPaste={(e) => onPaste(e, 'footer')}
                                  onBlur={emitChange}
                                  onMouseDown={(e) => onEditorMouseDown(e, 'footer')}
                                  style={optionalHeightStyle(footerH)}
                                />
                              ) : (
                                <div
                                  className={`${styles.footerBand} ${styles.bandClone} doc-footer`}
                                  style={{ ...cssToObject(footerBandStyle), ...optionalHeightStyle(footerH) }}
                                  dangerouslySetInnerHTML={{ __html: footerSnap }}
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ))}
        </div>
        {box && (
          <div
            className={styles.overlay}
            style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
          >
            <div className={styles.moveGrip} title="Déplacer" onMouseDown={onMoveGripDown} />
            <div className={styles.imgBar}>
              {selectedKind === 'textbox' ? (
                <>
                  <button type="button" className={widgetOpts?.border ? styles.btnOn : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => setTextBoxBorder(!widgetOpts?.border)}>Bordure</button>
                  <button type="button" className={widgetOpts?.fill ? styles.btnOn : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => setTextBoxFill(!widgetOpts?.fill)}>Fond</button>
                  <input
                    className={styles.fillColor}
                    type="color"
                    title="Couleur du fond"
                    value={widgetOpts?.fillColor || '#ffffff'}
                    onMouseDown={(e) => e.stopPropagation()}
                    onChange={(e) => setTextBoxFillColor(e.target.value)}
                  />
                  <label className={styles.sizeField}>
                    L
                    <input
                      type="number"
                      min="40"
                      value={widgetOpts?.width || ''}
                      onMouseDown={(e) => e.stopPropagation()}
                      onChange={(e) => setTextBoxSize('width', e.target.value)}
                    />
                  </label>
                  <label className={styles.sizeField}>
                    H
                    <input
                      type="number"
                      min="40"
                      value={widgetOpts?.height || ''}
                      onMouseDown={(e) => e.stopPropagation()}
                      onChange={(e) => setTextBoxSize('height', e.target.value)}
                    />
                  </label>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => alignTextBox('left')}>Gauche</button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => alignTextBox('center')}>Centre</button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => alignTextBox('right')}>Droite</button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={deleteImage}>Supprimer</button>
                </>
              ) : (
                <>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => alignImage('left')}>Gauche</button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => alignImage('center')}>Centre</button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => alignImage('right')}>Droite</button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => alignImage('float-left')}>Habiller G</button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => alignImage('float-right')}>Habiller D</button>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={deleteImage}>Supprimer</button>
                </>
              )}
            </div>
            {HANDLES.map((h) => (
              <span
                key={h}
                className={`${styles.handle} ${styles[`handle_${h}`]}`}
                onMouseDown={(e) => onHandleMouseDown(h, e)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
