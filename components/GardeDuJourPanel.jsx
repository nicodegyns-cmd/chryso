import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { currentGardeDate, dispatcherDayWindow, clampDispatcherDate } from '../lib/localDate'
import { normalizeCallProtocol, parsePhone, resolveCallHref } from '../lib/phone'
import { reportDispatcherActivity } from '../lib/dispatcherWatch'
import GeocodedAddressMap from './GeocodedAddressMap'

const DISPATCH_BASE_ADDRESS = '110 rue de Birmingham, 1070 Anderlecht'

const CALL_PROTOCOL_KEY = 'dispatcher_call_protocol'
const CALL_WEB_URL_KEY = 'dispatcher_call_web_url'
const CallProtocolContext = createContext({ protocol: 'tel', webUrl: '', notifyDial: () => {} })

const FILTER_OPTIONS = [
  'Ambulance',
  'RMP',
  'APS',
  'IMA',
  'Renfort hôpitaux',
]

function categoryOf(card) {
  if (card?.category && FILTER_OPTIONS.includes(card.category)) return card.category
  const t = String(card?.title || '').toUpperCase()
  if (t.includes('RMP')) return 'RMP'
  if (t.includes('APS')) return 'APS'
  if (t.includes('IMA')) return 'IMA'
  if (t.includes('RENFORT')) return 'Renfort hôpitaux'
  if (
    t.includes('AMBULANCE')
    || t.includes('PERMANENCE')
    || t.includes('NUIT')
    || t.includes('WEEK')
    || t.includes('GARDE')
    || ['Ambulance', 'Permanence', 'Garde', 'Garde nuit'].includes(card?.category)
  ) return 'Ambulance'
  return 'Autre'
}

function formatLongDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function shiftIso(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number)
  const date = new Date(y, m - 1, d + days)
  const yy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

function DaySwitcher({ value, onChange }) {
  const { min, max, today } = dispatcherDayWindow()
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
      <button
        type="button"
        className="secondary"
        onClick={() => onChange(shiftIso(value, -1))}
        disabled={!value || value <= min}
        aria-label="Jour précédent"
        style={{ padding: '8px 12px' }}
      >
        ←
      </button>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>Date du personnel</span>
        <input
          type="date"
          value={value || ''}
          min={min}
          max={max}
          onChange={(e) => {
            if (e.target.value) onChange(e.target.value)
          }}
          style={{ padding: '8px 10px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 14 }}
        />
      </label>
      <button
        type="button"
        className="secondary"
        onClick={() => onChange(shiftIso(value, 1))}
        disabled={!value || value >= max}
        aria-label="Jour suivant"
        style={{ padding: '8px 12px' }}
      >
        →
      </button>
      {value !== today && (
        <button type="button" className="secondary" onClick={() => onChange(today)} style={{ padding: '8px 12px' }}>
          Aujourd’hui
        </button>
      )}
    </div>
  )
}

function kindColors(kind) {
  if (kind === 'INFI') return { bg: '#16a34a', fg: '#fff' }
  if (kind === 'MED') return { bg: '#dc2626', fg: '#fff' }
  if (kind === 'NUIT') return { bg: '#1e3a5f', fg: '#fff' }
  return { bg: '#64748b', fg: '#fff' }
}

function StarOfLifeIcon() {
  const points = Array.from({ length: 12 }, (_, i) => {
    const r = i % 2 === 0 ? 10 : 4.35
    const a = ((-90 + i * 30) * Math.PI) / 180
    return `${(12 + r * Math.cos(a)).toFixed(2)},${(12 + r * Math.sin(a)).toFixed(2)}`
  }).join(' ')
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <polygon points={points} fill="currentColor" />
    </svg>
  )
}

function HospitalIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 20V8.6L12 4l8 4.6V20" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M4 20h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M9.4 20v-5.2h5.2V20" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 8v5.2M9.4 10.6h5.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

function HeaderGlyph({ card }) {
  const cat = categoryOf(card)
  if (cat === 'RMP' || cat === 'APS' || cat === 'Renfort hôpitaux') return <HospitalIcon />
  if (card.kind === 'NUIT') return <AmbulanceIcon />
  return <StarOfLifeIcon />
}

function AmbulanceIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="10" width="14" height="7" rx="1.2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M17 13h2.4l1.6 3v1H17" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="7.5" cy="18.5" r="1.6" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="16.5" cy="18.5" r="1.6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 12.5v4M8 14.5h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function ClockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 8v4.2l2.6 1.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

function PhoneIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7.2 3.8h2.3l1.1 4.2-1.6 1a12.4 12.4 0 0 0 5.9 5.9l1-1.6 4.2 1.1v2.3c0 .8-.7 1.5-1.5 1.5C10.8 18.2 5.8 13.2 5.8 5.3c0-.8.6-1.5 1.4-1.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  )
}

function PhoneLink({ value, color, personName, cardTitle, date }) {
  const phone = parsePhone(value)
  const { protocol, webUrl, notifyDial } = useContext(CallProtocolContext)
  if (!phone) return null
  const href = resolveCallHref(phone, protocol, webUrl) || phone.tel
  const isWeb = /^https?:/i.test(href)
  const intercept = protocol === 'genesys'
  return (
    <a
      className="click2call"
      href={href}
      target={isWeb ? 'fenix-telephony' : undefined}
      data-phone={phone.e164}
      data-number={phone.digits}
      title={phone.e164}
      onClick={(e) => {
        reportDispatcherActivity('click_phone', {
          person_name: personName,
          card_title: cardTitle,
          date,
        })
        if (!intercept) return
        e.preventDefault()
        notifyDial?.(phone)
        try {
          window.postMessage({
            source: 'fenix',
            type: 'clickToDial',
            number: phone.e164,
            digits: phone.digits,
          }, '*')
        } catch {
          /* ignore */
        }
      }}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color, fontWeight: 700, fontSize: 13, textDecoration: 'none', whiteSpace: 'nowrap' }}
    >
      <PhoneIcon />
      <span aria-hidden="true">{phone.flag}</span>
      {phone.display}
    </a>
  )
}

function DialNotice({ notice, onClose }) {
  if (!notice) return null
  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        right: 20,
        bottom: 20,
        zIndex: 90,
        maxWidth: 420,
        background: '#0f172a',
        color: '#fff',
        borderRadius: 12,
        padding: '14px 16px',
        boxShadow: '0 12px 40px rgba(15,23,42,0.28)',
        fontSize: 14,
        lineHeight: 1.45,
      }}
    >
      <div style={{ fontWeight: 800, marginBottom: 6 }}>Numéro copié</div>
      <div style={{ fontFamily: 'ui-monospace, monospace', letterSpacing: '0.02em' }}>{notice.number}</div>
      <div style={{ marginTop: 8, color: '#cbd5e1', fontSize: 13 }}>
        Windows ne peut pas envoyer un lien téléphone vers Genesys.
        Collez le numéro dans le pavé Genesys (<strong>Ctrl+V</strong>) puis Entrée.
      </div>
      <button
        type="button"
        onClick={onClose}
        style={{
          marginTop: 10,
          background: '#334155',
          color: '#fff',
          border: 0,
          borderRadius: 8,
          padding: '6px 10px',
          cursor: 'pointer',
          fontWeight: 700,
        }}
      >
        OK
      </button>
    </div>
  )
}

function CallProtocolSettings({ protocol, webUrl, onProtocol, onWebUrl }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#475569', fontWeight: 600 }}>
        Appeler avec
        <select
          value={protocol}
          onChange={(e) => onProtocol(e.target.value)}
          style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-strong, #d1d5db)', fontWeight: 600 }}
        >
          <option value="genesys">Genesys Cloud (PC)</option>
          <option value="tel">Téléphone</option>
          <option value="callto">Softphone (callto)</option>
          <option value="sip">SIP</option>
          <option value="web">Autre site web</option>
        </select>
      </label>
      {protocol === 'genesys' ? (
        <span style={{ fontSize: 12, color: '#64748b', maxWidth: 460, lineHeight: 1.35 }}>
          Le clic copie le numéro. Collez-le dans Genesys (Ctrl+V). Windows ne peut pas relayer un lien « tel » vers le site Genesys.
        </span>
      ) : null}
      {protocol === 'web' ? (
        <input
          type="url"
          value={webUrl}
          onChange={(e) => onWebUrl(e.target.value)}
          placeholder="https://votre-telephonie.be/appel/{number}"
          title="Utilisez {number} pour +32…, {digits} pour 32…, {00} pour 0032…"
          style={{ minWidth: 280, flex: 1, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-strong, #d1d5db)', fontSize: 13 }}
        />
      ) : null}
    </div>
  )
}

function PinIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 21s7-6.2 7-11.2A7 7 0 0 0 5 9.8C5 14.8 12 21 12 21Z" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="9.8" r="2.2" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  )
}

function mapsUrl(address) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

function isAmbulanceCard(card) {
  return categoryOf(card) === 'Ambulance'
}

const ALL_TAB = 'Tous'

function ActivityTabs({ options, counts, active, onChange }) {
  const tabs = [ALL_TAB, ...options]
  return (
    <div
      role="tablist"
      aria-label="Activités"
      style={{
        display: 'flex',
        gap: 4,
        flexWrap: 'wrap',
        borderBottom: '1px solid var(--border-strong, #e5e7eb)',
        marginBottom: 16,
      }}
    >
      {tabs.map((opt) => {
        const selected = active === opt
        const count = opt === ALL_TAB ? counts.total : (counts[opt] || 0)
        return (
          <button
            key={opt}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(opt)}
            style={{
              padding: '10px 14px',
              marginBottom: -1,
              border: 'none',
              borderBottom: selected ? '2px solid #2563eb' : '2px solid transparent',
              background: 'transparent',
              color: selected ? '#1d4ed8' : '#64748b',
              fontWeight: selected ? 800 : 600,
              fontSize: 13,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              whiteSpace: 'nowrap',
            }}
          >
            {opt}
            <span style={{
              minWidth: 18,
              height: 18,
              padding: '0 6px',
              borderRadius: 999,
              background: selected ? '#2563eb' : 'var(--row-alt, #f1f5f9)',
              color: selected ? '#fff' : '#64748b',
              fontSize: 11,
              lineHeight: '18px',
              textAlign: 'center',
              fontWeight: 700,
            }}
            >
              {count}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function EmptyTrayIcon() {
  return (
    <svg width="42" height="42" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ color: '#cbd5e1' }}>
      <path d="M4.5 9.5h15l-1.2 8.2a2 2 0 0 1-2 1.7H7.7a2 2 0 0 1-2-1.7L4.5 9.5Z" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 9.5 9.4 4.8h5.2L16 9.5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  )
}

function personRoleKind(person, card) {
  const kind = person?.kind || ''
  const label = String(person?.role_label || '').toLowerCase()
  if (kind === 'MED' || label.includes('médecin') || label.includes('medecin')) return 'MED'
  if (kind === 'INFI' || label.includes('infirm')) return 'INFI'
  if (card?.kind === 'MED') return 'MED'
  if (card?.kind === 'INFI') return 'INFI'
  return 'OTHER'
}

function roleColor(kind) {
  if (kind === 'MED') return '#dc2626'
  if (kind === 'INFI') return '#16a34a'
  return '#334155'
}

function RoleBadge({ kind, label }) {
  const color = roleColor(kind === 'MED' || kind === 'INFI' ? kind : 'INFI')
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748b' }}>
      <span style={{
        width: 14,
        height: 14,
        borderRadius: 3,
        background: color,
        color: '#fff',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 10,
        fontWeight: 800,
        lineHeight: 1,
      }}>+</span>
      {label}
    </span>
  )
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase()
}

function ShiftCard({ card, onOpen, date }) {
  const colors = kindColors(card.kind)
  const empty = !card.people?.length
  const ambulance = isAmbulanceCard(card)
  return (
    <article
      onClick={ambulance && !empty ? (e) => {
        if (e.target.closest('a, button, input, select, textarea, label')) return
        onOpen?.(card)
      } : undefined}
      style={{
        background: 'var(--card, #fff)',
        border: '1px solid #e5e7eb',
        borderRadius: 14,
        boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
        overflow: 'visible',
        minHeight: 210,
        display: 'flex',
        flexDirection: 'column',
        cursor: ambulance && !empty ? 'pointer' : 'default',
      }}
    >
      <div style={{ display: 'flex', gap: 10, padding: '14px 14px 10px', alignItems: 'flex-start' }}>
        <div style={{
          width: 40,
          height: 40,
          borderRadius: 10,
          background: colors.bg,
          color: colors.fg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}>
          <HeaderGlyph card={card} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 14, lineHeight: 1.3, color: 'var(--text, #111827)' }}>{card.title}</div>
          {card.subtitle ? (
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>{card.subtitle}</div>
          ) : null}
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0, color: '#475569', fontSize: 13, fontWeight: 700 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>
            <ClockIcon />
            <span>{card.start_time} → {card.end_time}</span>
          </div>
          {card.duration_hours ? (
            <div style={{ marginTop: 2, fontWeight: 600 }}>{card.duration_hours}h</div>
          ) : null}
        </div>
      </div>

      <div style={{
        margin: '0 12px',
        padding: '7px 10px',
        background: '#f8fafc',
        borderRadius: 8,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
      }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#475569' }}>
          <span style={{ width: 8, height: 8, borderRadius: 99, background: '#f59e0b' }} />
          {card.period}
        </span>
        <span style={{ fontSize: 13, fontWeight: 700, color: empty ? '#94a3b8' : '#16a34a' }}>
          {card.filled} / {card.needed}
        </span>
      </div>

      <div style={{ padding: 12, flex: 1 }}>
        {empty ? (
          <div style={{ height: '100%', minHeight: 88, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
            <EmptyTrayIcon />
            <div style={{ fontWeight: 800, fontSize: 14, color: '#1e293b' }}>Aucun résultat</div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>Nous n&apos;avons pas trouvé de données</div>
          </div>
        ) : card.people.map((person) => {
          const tone = personRoleKind(person, card)
          const color = roleColor(tone)
          return (
          <div key={person.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 2px' }}>
            <div style={{
              width: 38,
              height: 38,
              borderRadius: 99,
              background: '#e2e8f0',
              color: '#334155',
              fontWeight: 800,
              fontSize: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}>
              {initials(person.name)}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 800, color, fontSize: 14, lineHeight: 1.3 }}>{person.name}</div>
              <div style={{ marginTop: 3 }}>
                <RoleBadge kind={tone} label={person.role_label} />
              </div>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              {person.telephone ? (
                <PhoneLink
                  value={person.telephone}
                  color={color}
                  personName={person.name}
                  cardTitle={card.title}
                  date={date}
                />
              ) : null}
              <div style={{ fontSize: 15, fontWeight: 700, color: '#334155', marginTop: 4, letterSpacing: '-0.01em' }}>
                {person.start_time} → {person.end_time}
              </div>
            </div>
          </div>
          )
        })}
      </div>
      {ambulance && !empty && (
        <div style={{
          padding: '8px 14px 12px',
          fontSize: 12,
          fontWeight: 700,
          color: '#2563eb',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}>
          <PinIcon />
          Voir les adresses postales
        </div>
      )}
    </article>
  )
}

function AddressModal({ card, date, onClose }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (!card) return
    reportDispatcherActivity('open_addresses', {
      date,
      card_title: card.title,
      people_names: (card.people || []).map((p) => p.name).filter(Boolean),
      address_count: (card.people || []).filter((p) => p.address).length,
    })
  }, [card, date])

  if (!card) return null

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        background: 'rgba(15, 23, 42, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="garde-adresses-title"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(720px, 100%)',
          maxHeight: '90vh',
          overflow: 'auto',
          background: 'var(--card, #fff)',
          borderRadius: 14,
          boxShadow: '0 20px 50px rgba(15,23,42,0.25)',
          padding: 20,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
          <div>
            <div id="garde-adresses-title" style={{ fontWeight: 800, fontSize: 16 }}>{card.title}</div>
            <div style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>
              {card.start_time} → {card.end_time} · Adresses postales
            </div>
          </div>
          <button type="button" className="secondary" onClick={onClose}>Fermer</button>
        </div>
        <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
          {(card.people || []).map((person) => {
            const tone = personRoleKind(person, card)
            const color = roleColor(tone)
            return (
              <div
                key={person.id}
                style={{
                  border: '1px solid #e5e7eb',
                  borderRadius: 12,
                  padding: 12,
                }}
              >
                <div style={{ fontWeight: 800, color, fontSize: 15 }}>{person.name}</div>
                <div style={{ marginTop: 4 }}>
                  <RoleBadge kind={tone} label={person.role_label} />
                </div>
                {person.telephone ? (
                  <div style={{ marginTop: 8 }}>
                    <PhoneLink
                      value={person.telephone}
                      color={color}
                      personName={person.name}
                      cardTitle={card.title}
                      date={date}
                    />
                  </div>
                ) : null}
                {person.address ? (
                  <a
                    href={mapsUrl(person.address)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => reportDispatcherActivity('click_maps', {
                      person_name: person.name,
                      card_title: card.title,
                      date,
                    })}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 8,
                      marginTop: 8,
                      color: '#1e293b',
                      fontSize: 14,
                      fontWeight: 600,
                      textDecoration: 'none',
                      lineHeight: 1.4,
                    }}
                  >
                    <span style={{ color: '#2563eb', marginTop: 2 }}><PinIcon /></span>
                    <span>
                      <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#64748b', marginBottom: 2 }}>
                        {person.address_kind === 'prise_en_charge' ? 'Prise en charge' : 'Adresse'}
                      </span>
                      {person.address}
                    </span>
                  </a>
                ) : (
                  <div style={{ marginTop: 8, fontSize: 13, color: '#94a3b8' }}>
                    Adresse non renseignée
                  </div>
                )}
                {person.address ? (
                  <GeocodedAddressMap address={person.address} destination={DISPATCH_BASE_ADDRESS} height={180} />
                ) : null}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default function GardeDuJourPanel() {
  const [date, setDate] = useState(() => clampDispatcherDate(currentGardeDate()))
  const [cards, setCards] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState(ALL_TAB)
  const [selectedCard, setSelectedCard] = useState(null)
  const [callProtocol, setCallProtocol] = useState('genesys')
  const [callWebUrl, setCallWebUrl] = useState('')
  const [dialNotice, setDialNotice] = useState(null)
  const dateRef = useRef(date)
  dateRef.current = date
  const dialNoticeTimer = useRef(null)

  useEffect(() => {
    setDate((current) => clampDispatcherDate(current))
    try {
      const stored = localStorage.getItem(CALL_PROTOCOL_KEY)
      const webUrl = String(localStorage.getItem(CALL_WEB_URL_KEY) || '')
      setCallWebUrl(webUrl)
      if (stored) {
        const protocol = normalizeCallProtocol(stored)
        const looksGenesys = !webUrl.trim() || /mypurecloud\.de/i.test(webUrl)
        setCallProtocol(protocol === 'web' && looksGenesys ? 'genesys' : protocol)
      } else {
        const desktop = window.matchMedia('(pointer: fine)').matches && window.innerWidth >= 800
        setCallProtocol(desktop ? 'genesys' : 'tel')
      }
    } catch {
      /* ignore */
    }
    return () => {
      if (dialNoticeTimer.current) clearTimeout(dialNoticeTimer.current)
    }
  }, [])

  function saveCallProtocol(next) {
    const protocol = normalizeCallProtocol(next)
    setCallProtocol(protocol)
    try { localStorage.setItem(CALL_PROTOCOL_KEY, protocol) } catch { /* ignore */ }
  }

  function saveCallWebUrl(next) {
    const value = String(next || '')
    setCallWebUrl(value)
    try { localStorage.setItem(CALL_WEB_URL_KEY, value) } catch { /* ignore */ }
  }

  function notifyDial(phone) {
    const number = phone?.e164 || ''
    if (number) {
      Promise.resolve(navigator.clipboard.writeText(number)).catch(() => {})
    }
    setDialNotice({ number })
    if (dialNoticeTimer.current) clearTimeout(dialNoticeTimer.current)
    dialNoticeTimer.current = setTimeout(() => setDialNotice(null), 8000)
  }

  const callContext = useMemo(
    () => ({ protocol: callProtocol, webUrl: callWebUrl, notifyDial }),
    [callProtocol, callWebUrl]
  )

  useEffect(() => {
    reportDispatcherActivity('session_start', { date: dateRef.current })
    const beat = setInterval(() => {
      if (document.visibilityState === 'visible') {
        reportDispatcherActivity('heartbeat', { date: dateRef.current })
      }
    }, 45000)
    function onCopy() {
      const len = String(window.getSelection?.()?.toString() || '').length
      if (!len) return
      reportDispatcherActivity('copy', { selection_len: len, date: dateRef.current })
    }
    function onPrint() {
      reportDispatcherActivity('print', { date: dateRef.current })
    }
    function onVis() {
      reportDispatcherActivity(
        document.visibilityState === 'hidden' ? 'tab_hidden' : 'tab_visible',
        { date: dateRef.current }
      )
    }
    function onLeave() {
      reportDispatcherActivity('session_end', { date: dateRef.current })
    }
    document.addEventListener('copy', onCopy)
    document.addEventListener('cut', onCopy)
    window.addEventListener('beforeprint', onPrint)
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', onLeave)
    return () => {
      clearInterval(beat)
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('cut', onCopy)
      window.removeEventListener('beforeprint', onPrint)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', onLeave)
      reportDispatcherActivity('session_end', { date: dateRef.current })
    }
  }, [])

  const filterOptions = useMemo(() => {
    const extra = cards
      .map((c) => categoryOf(c))
      .filter((c) => c && c !== 'Autre' && !FILTER_OPTIONS.includes(c))
    return Array.from(new Set([...FILTER_OPTIONS, ...extra]))
  }, [cards])

  const tabCounts = useMemo(() => {
    const counts = { total: cards.length }
    for (const opt of filterOptions) counts[opt] = 0
    for (const card of cards) {
      const cat = categoryOf(card)
      if (counts[cat] != null) counts[cat] += 1
    }
    return counts
  }, [cards, filterOptions])

  const visibleCards = useMemo(() => {
    if (activeTab === ALL_TAB) return cards
    return cards.filter((c) => categoryOf(c) === activeTab)
  }, [cards, activeTab])

  const visibleCount = useMemo(
    () => visibleCards.reduce((n, c) => n + (c.people?.length || 0), 0),
    [visibleCards]
  )

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError('')
      try {
        const r = await fetch(`/api/user/garde-du-jour?date=${encodeURIComponent(date)}`)
        const json = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(json.message || `Erreur ${r.status}`)
        if (!cancelled) {
          setCards(json.cards || [])
          if (json.error) setError(json.error)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Impossible de charger le planning eBrigade')
          setCards([])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [date])

  return (
    <CallProtocolContext.Provider value={callContext}>
    <div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <DaySwitcher value={date} onChange={(next) => setDate(clampDispatcherDate(next))} />
        <CallProtocolSettings
          protocol={callProtocol}
          webUrl={callWebUrl}
          onProtocol={saveCallProtocol}
          onWebUrl={saveCallWebUrl}
        />
      </div>

      <ActivityTabs
        options={filterOptions}
        counts={tabCounts}
        active={activeTab}
        onChange={setActiveTab}
      />

      <div style={{ marginBottom: 16, color: 'var(--text-secondary, #6b7280)', fontSize: 14, textTransform: 'capitalize' }}>
        <strong style={{ color: 'var(--text)' }}>{formatLongDate(date)}</strong>
        {!loading && (
          <span> — {visibleCount} personne{visibleCount > 1 ? 's' : ''} prévue{visibleCount > 1 ? 's' : ''} au planning</span>
        )}
      </div>

      {loading && <div className="card">Chargement du planning eBrigade…</div>}
      {error && !loading && cards.length === 0 && (
        <div className="card" style={{ color: '#991b1b' }}>{error}</div>
      )}

      {!loading && cards.length === 0 && !error && (
        <div style={{
          background: 'var(--card, #fff)',
          border: '1px solid #e5e7eb',
          borderRadius: 14,
          padding: 40,
          textAlign: 'center',
        }}>
          <EmptyTrayIcon />
          <div style={{ fontWeight: 800, fontSize: 16, marginTop: 8 }}>Aucun résultat</div>
          <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 4 }}>Nous n&apos;avons pas trouvé de données</div>
        </div>
      )}

      {!loading && cards.length > 0 && visibleCards.length === 0 && (
        <div style={{
          background: 'var(--card, #fff)',
          border: '1px solid #e5e7eb',
          borderRadius: 14,
          padding: 40,
          textAlign: 'center',
        }}>
          <EmptyTrayIcon />
          <div style={{ fontWeight: 800, fontSize: 16, marginTop: 8 }}>Aucun résultat</div>
          <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 4 }}>Aucune activité dans cet onglet</div>
        </div>
      )}

      {!loading && visibleCards.length > 0 && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))',
          gap: 16,
        }}>
          {visibleCards.map((card) => (
            <ShiftCard key={card.id} card={card} date={date} onOpen={setSelectedCard} />
          ))}
        </div>
      )}

      {selectedCard && (
        <AddressModal card={selectedCard} date={date} onClose={() => setSelectedCard(null)} />
      )}
      <DialNotice notice={dialNotice} onClose={() => setDialNotice(null)} />
    </div>
    </CallProtocolContext.Provider>
  )
}
