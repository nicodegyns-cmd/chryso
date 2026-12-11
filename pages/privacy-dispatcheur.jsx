import React from 'react'
import AdminHeader from '../components/AdminHeader'

export default function PrivacyDispatcheurPage() {
  const logoPath = '/assets/logo.png'

  return (
    <div className="privacy-root">
      <AdminHeader />
      <main style={{ maxWidth: 900, margin: '40px auto', padding: '20px' }}>
        <header style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
          <img src={logoPath} alt="logo" style={{ width: 72, height: 72, objectFit: 'contain', borderRadius: 8 }} />
          <div>
            <h1 style={{ margin: 0, fontSize: 28, color: '#0f172a' }}>Politique de confidentialité (dispatcheur)</h1>
            <div style={{ color: '#6b7280', marginTop: 6 }}>Données du personnel de garde et traçabilité des accès</div>
          </div>
        </header>

        <article style={{ background: '#fff', padding: 24, borderRadius: 10, boxShadow: '0 4px 20px rgba(2,6,23,0.06)', lineHeight: 1.8, color: '#1f2937' }}>
          <section style={{ marginBottom: 28 }}>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>1. Données auxquelles le dispatcheur accède</h2>
            <p style={{ margin: '0 0 8px 0' }}>Dans le cadre de la garde du jour, le dispatcheur peut consulter :</p>
            <ul style={{ marginLeft: 20, marginTop: 8, marginBottom: 0 }}>
              <li>identité du personnel prévu au planning</li>
              <li>numéros de téléphone</li>
              <li>adresses postales et, le cas échéant, adresses de prise en charge</li>
              <li>horaires et type de garde</li>
            </ul>
            <p style={{ margin: '12px 0 0 0' }}>
              Ces informations concernent des tiers (personnel soignant et opérationnel). Elles ne
              peuvent pas être copiées, extraites ni réutilisées hors mission.
            </p>
          </section>

          <section style={{ marginBottom: 28 }}>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>2. Données collectées sur le dispatcheur</h2>
            <p style={{ margin: '0 0 8px 0' }}>Pour sécuriser cet accès, nous enregistrons :</p>
            <ul style={{ marginLeft: 20, marginTop: 8, marginBottom: 0 }}>
              <li>identité du compte (nom, email, rôle)</li>
              <li>date et heure de chaque consultation</li>
              <li>adresse IP et navigateur</li>
              <li>actions effectuées (ouverture d’adresses, cartes, téléphone, copie, impression)</li>
            </ul>
          </section>

          <section style={{ marginBottom: 28 }}>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>3. Finalités</h2>
            <ul style={{ marginLeft: 20, marginTop: 8, marginBottom: 0 }}>
              <li>permettre le dispatch opérationnel de la garde</li>
              <li>empêcher et détecter toute extraction de données</li>
              <li>répondre aux obligations RGPD (minimisation, sécurité, accountability)</li>
            </ul>
          </section>

          <section style={{ marginBottom: 28 }}>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>4. Base légale</h2>
            <p>
              L’accès est fondé sur l’exécution de la mission opérationnelle et sur l’intérêt légitime
              de protéger des données personnelles. Le journal d’accès est nécessaire
              à la sécurité du traitement.
            </p>
          </section>

          <section style={{ marginBottom: 28 }}>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>5. Destinataires</h2>
            <p>
              Les données du personnel ne sont visibles que des dispatcheurs habilités et de
              l’administration. Les journaux d’accès sont réservés à l’administrateur.
            </p>
          </section>

          <section style={{ marginBottom: 28 }}>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>6. Conservation</h2>
            <p>
              Les accès sont conservés le temps nécessaire au contrôle de sécurité et aux obligations légales.
              Les données de garde restent dans l’application ; elles ne doivent jamais être emportées hors de celle-ci.
            </p>
          </section>

          <section style={{ marginBottom: 28 }}>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>7. Droits</h2>
            <p style={{ margin: '0 0 8px 0' }}>Conformément au RGPD, vous disposez des droits d’accès, de rectification, de limitation et, le cas échéant, de suppression concernant vos propres données de compte et journaux.</p>
          </section>

          <section style={{ marginBottom: 0, padding: 20, background: '#f3f4f6', borderRadius: 8, borderLeft: '4px solid #f97316' }}>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: '#0f172a', marginBottom: 12 }}>8. Contact</h2>
            <p style={{ margin: 0 }}>Pour toute question relative aux données personnelles :<br /><strong style={{ color: '#f97316' }}>adminfenix@nexio7.be</strong></p>
          </section>
        </article>
      </main>
    </div>
  )
}
