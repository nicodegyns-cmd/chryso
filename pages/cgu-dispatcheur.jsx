import React from 'react'
import AdminHeader from '../components/AdminHeader'

export default function CGUDispatcheurPage() {
  const appName = process.env.NEXT_PUBLIC_APP_NAME || process.env.APP_NAME || 'Fénix'
  const logoPath = '/assets/logo.png'

  return (
    <div className="cgu-root">
      <AdminHeader />
      <main style={{ maxWidth: 900, margin: '40px auto', padding: '20px' }}>
        <header style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20 }}>
          <img src={logoPath} alt={`${appName} logo`} style={{ width: 72, height: 72, objectFit: 'contain', borderRadius: 8, boxShadow: '0 6px 18px rgba(0,0,0,0.08)' }} />
          <div>
            <h1 style={{ margin: 0, fontSize: 28, color: '#0f172a' }}>{appName} — Conditions d’utilisation (dispatcheur)</h1>
            <div style={{ color: '#6b7280', marginTop: 6 }}>Accès à des données personnelles • Lecture obligatoire</div>
          </div>
        </header>

        <article style={{ background: '#fff', padding: 24, borderRadius: 10, boxShadow: '0 4px 20px rgba(2,6,23,0.06)' }}>
          <section>
            <h2>1. Objet</h2>
            <p>
              Le rôle dispatcheur donne accès, exclusivement pour les besoins opérationnels de la garde,
              à des données personnelles du personnel (identité, numéros de téléphone, adresses postales
              et lieux de prise en charge). Ces données sont personnelles.
            </p>
          </section>

          <section>
            <h2>2. Finalité exclusive</h2>
            <p>
              L’utilisation de ces informations est strictement limitée à l’organisation et à l’exécution
              des missions de garde. Toute autre finalité est interdite.
            </p>
          </section>

          <section>
            <h2>3. Interdiction d’extraction</h2>
            <p>Le dispatcheur s’engage à ne pas :</p>
            <ul>
              <li>copier, coller, photographier, filmer ou retranscrire ces données</li>
              <li>exporter, extraire, télécharger ou transférer ces données hors de l’application</li>
              <li>les enregistrer sur un appareil personnel, un papier, un tableur ou une messagerie</li>
              <li>les communiquer à un tiers non habilité, y compris un collègue n’ayant pas cet accès</li>
              <li>utiliser ces données à des fins personnelles, commerciales ou étrangères à la garde</li>
            </ul>
            <p>
              Toute copie, reproduction, extraction ou exportation de ces données est strictement interdite.
            </p>
          </section>

          <section>
            <h2>4. Confidentialité et secret</h2>
            <p>
              Le dispatcheur est tenu à une obligation de confidentialité. Les adresses et téléphones
              consultés ne peuvent être utilisés que pendant le temps nécessaire à la mission, puis ne
              doivent plus être conservés.
            </p>
          </section>

          <section>
            <h2>5. Traçabilité</h2>
            <p>
              Tous les accès (connexion, dates consultées, ouverture des adresses, cartes, clics téléphone,
              copies, impressions) sont journalisés, avec l’adresse IP et l’heure, afin de détecter
              toute extraction ou usage abusif.
            </p>
          </section>

          <section>
            <h2>6. Identifiants</h2>
            <p>
              Le compte est personnel. Partager ses identifiants, laisser une session ouverte ou
              consulter les données depuis un écran visible par des tiers est interdit.
            </p>
          </section>

          <section>
            <h2>7. Sanctions</h2>
            <p>
              Tout manquement (extraction, copie, diffusion, usage hors mission) peut entraîner la
              suspension ou la suppression immédiate du compte, des poursuites civiles et pénales,
              et une notification à l’autorité de protection des données, conformément au RGPD et au droit belge.
            </p>
          </section>

          <section>
            <h2>8. Droit applicable</h2>
            <p>Les présentes conditions sont soumises au droit belge.</p>
          </section>

          <footer style={{ marginTop: 18, color: '#6b7280', fontSize: 13 }}>
            <p>Questions : contactez l’administrateur de l’application.</p>
          </footer>
        </article>
      </main>
    </div>
  )
}
