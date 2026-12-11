const nodemailer = require('nodemailer')
const { computePrestationLineTotal, isMedRole } = require('./invoiceLineCalc')

/**
 * Generate anti-spam headers for better email deliverability
 * @param {string} fromEmail - Sender email
 * @returns {Object} Headers object
 */
function getEmailHeaders(fromEmail) {
  const domainFromEmail = fromEmail.split('@')[1] || 'nexio7.be'
  const timestamp = Date.now()
  const uniqueId = `${Math.random().toString(36).substr(2, 9)}-${timestamp}`
  
  return {
    // Standard headers for email client compatibility
    'X-Mailer': 'Fenix-Notification-Service/1.0',
    'X-Priority': '3 (Normal)',
    'Importance': 'normal',
    'X-MSMail-Priority': 'Normal',
    'Reply-To': fromEmail,
    
    // CRITICAL: Tell Outlook/Gmail this is NOT a mailing list, it's transactional
    'Precedence': 'transactional',
    'X-Mailer-Precedence': 'transactional',
    
    // Transaction email headers (prevents auto-reply loops)
    'Auto-Submitted': 'auto-generated',
    'X-Auto-Response-Suppress': 'All',
    'X-FC-Machine-Generated': 'true',
    'X-Service': 'Fenix',
    'X-Origin': 'Fenix Platform',
    
    // Unique identifier for tracking
    'X-Entity-Ref-ID': uniqueId,
    'Message-ID': `<${uniqueId}@${domainFromEmail}>`,
    
    // Return-Path MUST be properly set
    'Return-Path': `<${fromEmail}>`
  }
}

function isLocalSmtpRelay(host) {
  const h = String(host || '').trim().toLowerCase()
  return h === '127.0.0.1' || h === 'localhost' || h === '::1'
}

function getLockedFromAddress() {
  return String(
    process.env.SMTP_FROM || process.env.SMTP_USER || 'fenix@nexio7.be'
  ).trim()
}

function getLockedFromName() {
  return process.env.APP_NAME || 'Fenix'
}

// Helper to get email configuration from environment
function getEmailConfig() {
  // Support both specific SMTP config and Gmail
  const emailProvider = process.env.EMAIL_PROVIDER || 'smtp'

  if (emailProvider === 'gmail') {
    return {
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_PASSWORD,
      },
    }
  } else if (emailProvider === 'sendgrid') {
    // SendGrid SMTP settings
    return {
      host: 'smtp.sendgrid.net',
      port: 587,
      secure: false,
      auth: {
        user: 'apikey',
        pass: process.env.SENDGRID_API_KEY,
      },
    }
  } else {
    const host = process.env.SMTP_HOST
    const localRelay = isLocalSmtpRelay(host)
    const config = {
      host,
      port: parseInt(process.env.SMTP_PORT || (localRelay ? '25' : '587'), 10),
      secure: process.env.SMTP_SECURE === 'true',
    }
    if (localRelay) {
      config.ignoreTLS = true
    } else if (process.env.SMTP_USER && process.env.SMTP_PASSWORD) {
      config.auth = {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD,
      }
    }
    return config
  }
}

let transporter = null

function getTransporter() {
  if (transporter) return transporter

  const config = getEmailConfig()
  const localRelay = isLocalSmtpRelay(config.host)

  if (!config.host && !config.service) {
    console.warn('[EmailService] SMTP not configured - emails will be logged only')
    return null
  }
  if (!localRelay && !config.service && (!config.auth?.user || !config.auth?.pass)) {
    console.warn('[EmailService] SMTP not configured - emails will be logged only')
    return null
  }

  transporter = nodemailer.createTransport(config)
  return transporter
}

function sendLockedMail(mailer, options) {
  const fromEmail = getLockedFromAddress()
  const { from, replyTo, envelope, headers = {}, appNotice, ...rest } = options
  const sent = mailer.sendMail({
    ...rest,
    from: { name: getLockedFromName(), address: fromEmail },
    replyTo: fromEmail,
    envelope: {
      from: fromEmail,
      ...(rest.to ? { to: rest.to } : {}),
    },
    headers: {
      ...getEmailHeaders(fromEmail),
      ...headers,
    },
  })
  return Promise.resolve(sent).then((info) => {
    try {
      const { scheduleEmailNotification } = require('./appNotifications')
      scheduleEmailNotification({
        to: rest.to,
        subject: rest.subject,
        text: rest.text,
        html: rest.html,
        appNotice,
      })
    } catch (err) {
      console.warn('[EmailService] copie application ignorée:', err.message)
    }
    return info
  })
}

/**
 * Send email to new user with credentials
 * @param {string} email - User email
 * @param {string} plainPassword - Generated password
 * @param {string} firstName - User first name
 * @returns {Promise<{sent: boolean, messageId?: string, error?: string}>}
 */
async function sendUserCreationEmail(email, plainPassword, firstName) {
  try {
    const mailer = getTransporter()

    const appName = process.env.APP_NAME || 'Fénix'
    const appUrl = process.env.APP_URL || 'https://fenix.nexio7.be'

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Bienvenue sur ${appName}</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #ffffff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    
    <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid #0066cc; padding-bottom: 20px;">
      <h1 style="color: #0066cc; margin: 0; font-size: 28px;">Bienvenue sur ${appName}!</h1>
    </div>
    
    <p style="margin-top: 0;">Bonjour ${firstName || 'Utilisateur'},</p>
    
    <p>Un compte a été créé pour vous. Voici vos identifiants de connexion :</p>
    
    <div style="background-color: #f0f7ff; border-left: 4px solid #0066cc; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 8px 0;"><strong>Email :</strong></p>
      <p style="margin: 0 0 16px 0; font-family: monospace; background-color: #ffffff; padding: 10px; border-radius: 4px;">${email}</p>
      
      <p style="margin: 8px 0;"><strong>Mot de passe temporaire :</strong></p>
      <p style="margin: 0; font-family: monospace; background-color: #ffffff; padding: 10px; border-radius: 4px; word-break: break-all;">${plainPassword}</p>
    </div>
    
    <h3 style="color: #0066cc; margin-top: 30px;">Procédure de connexion :</h3>
    <ol style="padding-left: 20px;">
      <li style="margin: 8px 0;">
        <a href="${appUrl}/login" style="color: #0066cc; text-decoration: none; font-weight: bold;">Connectez-vous</a> 
        avec votre email et le mot de passe temporaire
      </li>
      <li style="margin: 8px 0;">
        Accédez à votre 
        <a href="${appUrl}/profile" style="color: #0066cc; text-decoration: none; font-weight: bold;">profil</a>
      </li>
      <li style="margin: 8px 0;">Cliquez sur "Modifier mon mot de passe"</li>
      <li style="margin: 8px 0;">Définissez un nouveau mot de passe plus sécurisé</li>
    </ol>
    
    <div style="background-color: #fff3cd; border-left: 4px solid #ff9800; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0; color: #333;"><strong>⚠️ Important :</strong> Pour votre sécurité, veuillez changer ce mot de passe dès votre première connexion.</p>
    </div>
    
    <p style="color: #666; font-size: 13px; margin-top: 30px;">
      Si vous n'avez pas demandé la création de ce compte, veuillez ignorer cet email ou contacter l'administration.
    </p>
    
    <div style="text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; color: #999; font-size: 12px;">
      <p style="margin: 4px 0;">© ${new Date().getFullYear()} ${appName}. Tous droits réservés.</p>
      <p style="margin: 4px 0;">Cet email a été envoyé automatiquement. Veuillez ne pas y répondre.</p>
    </div>
    
  </div>
</body>
</html>
    `.trim()

    const textContent = `
Bienvenue sur ${appName}!

Bonjour ${firstName || 'Utilisateur'},

Un compte a été créé pour vous avec les identifiants suivants:

Email: ${email}
Mot de passe temporaire: ${plainPassword}

Procédure:
1. Connectez-vous avec votre email et le mot de passe temporaire
2. Accédez à votre profil
3. Cliquez sur "Modifier mon mot de passe"
4. Définissez un nouveau mot de passe plus sécurisé

Important: Pour votre sécurité, veuillez changer ce mot de passe dès votre première connexion.

Si vous n'avez pas demandé la création de ce compte, veuillez ignorer cet email ou contacter l'administration.
    `.trim()

    if (!mailer) {
      // Log email to console if SMTP not configured
      console.log('[EmailService] Email would be sent:')
      console.log('To:', email)
      console.log('Subject: Bienvenue sur ' + appName)
      console.log('Body:', textContent)
      console.log('---')
      return { sent: false, error: 'SMTP not configured - logged to console only' }
    }

    const fromEmail = process.env.SMTP_FROM || process.env.GMAIL_USER || 'no-reply@sirona-consult.be'
    const domainFromEmail = fromEmail.split('@')[1]
    
    const info = await sendLockedMail(mailer, {
      from: {
        name: appName,
        address: fromEmail
      },
      to: email,
      subject: `Bienvenue sur ${appName} - Vos identifiants de connexion`,
      html: htmlContent,
      text: textContent,
      replyTo: fromEmail,
      headers: {
        ...getEmailHeaders(fromEmail),
        // Critical for Outlook deliverability - signals legitimate transactional email
        'X-Originating-IP': '[127.0.0.1]',
        'Bounces-To': fromEmail,
        'Errors-To': fromEmail,
        'X-Feedback-To': fromEmail
      }
    })

    console.log('[EmailService] Email sent:', { email, messageId: info.messageId })
    return { sent: true, messageId: info.messageId }
  } catch (err) {
    console.error('[EmailService] Error sending email:', err.message)
    return { sent: false, error: err.message }
  }
}

/**
 * Send password change confirmation email
 * @param {string} email - User email
 * @param {string} firstName - User first name
 * @returns {Promise<{sent: boolean, error?: string}>}
 */
async function sendPasswordChangeEmail(email, firstName) {
  try {
    const mailer = getTransporter()
    const appName = process.env.APP_NAME || 'Fénix'

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Mot de passe modifié</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #ffffff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    
    <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid #10b981; padding-bottom: 20px;">
      <h1 style="color: #10b981; margin: 0; font-size: 28px;">Mot de passe modifié ✓</h1>
    </div>
    
    <p style="margin-top: 0;">Bonjour ${firstName || 'Utilisateur'},</p>
    
    <div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0; color: #047857;"><strong>✓ Votre mot de passe a été modifié avec succès.</strong></p>
    </div>
    
    <p>Vous pouvez maintenant utiliser votre nouveau mot de passe pour vous connecter à votre compte.</p>
    
    <div style="background-color: #fef3c7; border-left: 4px solid #f59e0b; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0; color: #92400e;">
        <strong>Sécurité :</strong> Si vous n'avez pas effectué cette modification, veuillez 
        <strong>contacter immédiatement l'administration</strong> pour sécuriser votre compte.
      </p>
    </div>
    
    <div style="text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; color: #999; font-size: 12px;">
      <p style="margin: 4px 0;">© ${new Date().getFullYear()} ${appName}. Tous droits réservés.</p>
      <p style="margin: 4px 0;">Cet email a été envoyé automatiquement. Veuillez ne pas y répondre.</p>
    </div>
    
  </div>
</body>
</html>
    `

    if (!mailer) {
      console.log('[EmailService] Password change confirmation would be sent to:', email)
      return { sent: false, error: 'SMTP not configured' }
    }

    const fromEmail = process.env.SMTP_FROM || process.env.GMAIL_USER || 'no-reply@sirona-consult.be'

    const info = await sendLockedMail(mailer, {
      from: {
        name: appName,
        address: fromEmail
      },
      to: email,
      subject: `${appName} - Mot de passe modifié`,
      html: htmlContent,
      replyTo: fromEmail,
      headers: getEmailHeaders(fromEmail)
    })

    console.log('[EmailService] Password change email sent:', { email, messageId: info.messageId })
    return { sent: true, messageId: info.messageId }
  } catch (err) {
    console.error('[EmailService] Error sending password change email:', err.message)
    return { sent: false, error: err.message }
  }
}

/**
 * Generic send email function for any email type
 * @param {Object} options - Email options
 * @param {string} options.to - Recipient email
 * @param {string} options.subject - Email subject
 * @param {string} options.text - Plain text content
 * @param {string} options.html - HTML content
 * @param {string} [options.from] - Ignored; From is always SMTP_FROM
 * @returns {Promise<{sent: boolean, messageId?: string, error?: string}>}
 */
async function send(options) {
  try {
    const mailer = getTransporter()

    if (!mailer) {
      // Log email to console if SMTP not configured
      console.log('[EmailService] Email would be sent:')
      console.log('To:', options.to)
      console.log('Subject:', options.subject)
      console.log('Text:', options.text)
      console.log('---')
      return { sent: false, error: 'SMTP not configured - logged to console only' }
    }

    const info = await sendLockedMail(mailer, {
      to: options.to,
      subject: options.subject,
      html: options.html || options.text,
      text: options.text,
      ...(options.attachments ? { attachments: options.attachments } : {})
    })

    console.log('[EmailService] Email sent:', { to: options.to, messageId: info.messageId })
    return { sent: true, messageId: info.messageId }
  } catch (err) {
    console.error('[EmailService] Error sending email:', err.message)
    return { sent: false, error: err.message }
  }
}

/**
 * Send password reset email
 * @param {Object} options - Email options
 * @param {string} options.to - Recipient email
 * @param {string} options.userName - User name
 * @param {string} options.resetLink - Password reset link
 * @returns {Promise<{sent: boolean, messageId?: string, error?: string}>}
 */
async function sendPasswordResetEmail(options) {
  try {
    const mailer = getTransporter()
    const appName = process.env.APP_NAME || 'Fénix'
    const appUrl = process.env.APP_URL || 'https://fenix.nexio7.be'

    const { to, userName, resetLink } = options

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Réinitialiser votre mot de passe</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #ffffff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    
    <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid #0066cc; padding-bottom: 20px;">
      <h1 style="color: #0066cc; margin: 0; font-size: 28px;">Réinitialiser votre mot de passe</h1>
    </div>
    
    <p style="margin-top: 0;">Bonjour ${userName},</p>
    
    <p>Vous avez demandé une réinitialisation de mot de passe pour votre compte ${appName}.</p>
    
    <p>Cliquez sur le bouton ci-dessous pour créer un nouveau mot de passe :</p>
    
    <div style="text-align: center; margin: 30px 0;">
      <a href="${resetLink}" style="display: inline-block; background-color: #0066cc; color: white; padding: 14px 30px; border-radius: 6px; text-decoration: none; font-weight: bold; font-size: 16px;">
        Réinitialiser mon mot de passe
      </a>
    </div>
    
    <p style="color: #666; font-size: 13px;">Ou copiez ce lien dans votre navigateur :</p>
    <p style="word-break: break-all; background-color: #f5f5f5; padding: 10px; border-radius: 4px; font-family: monospace; font-size: 12px; color: #666;">
      ${resetLink}
    </p>
    
    <div style="background-color: #fff3cd; border-left: 4px solid #ff9800; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0; color: #333;"><strong>⚠️ Sécurité :</strong> Ce lien expire dans 24 heures. Si vous n'avez pas demandé cette réinitialisation, ignorez cet email.</p>
    </div>
    
    <p style="color: #666; font-size: 13px; margin-top: 30px;">
      Si le bouton ne fonctionne pas, copiez et collez le lien ci-dessus directement dans votre navigateur.
    </p>
    
    <div style="text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; color: #999; font-size: 12px;">
      <p style="margin: 4px 0;">© ${new Date().getFullYear()} ${appName}. Tous droits réservés.</p>
      <p style="margin: 4px 0;">Cet email a été envoyé automatiquement. Veuillez ne pas y répondre.</p>
    </div>
    
  </div>
</body>
</html>
    `.trim()

    const textContent = `
Réinitialiser votre mot de passe

Bonjour ${userName},

Vous avez demandé une réinitialisation de mot de passe pour votre compte ${appName}.

Cliquez sur ce lien pour réinitialiser votre mot de passe:
${resetLink}

Ce lien expire dans 24 heures.

Si vous n'avez pas demandé cette réinitialisation, ignorez simplement cet email.

Cordialement,
L'équipe ${appName}
    `.trim()

    if (!mailer) {
      // Log email to console if SMTP not configured
      console.log('[EmailService] Password reset email would be sent:')
      console.log('To:', to)
      console.log('Subject: Réinitialiser votre mot de passe')
      console.log('Body:', textContent)
      console.log('---')
      return { sent: false, error: 'SMTP not configured - logged to console only' }
    }

    const fromEmail = process.env.SMTP_FROM || process.env.GMAIL_USER || 'no-reply@sirona-consult.be'

    const info = await sendLockedMail(mailer, {
      from: {
        name: appName,
        address: fromEmail
      },
      to,
      subject: `Réinitialiser votre mot de passe ${appName}`,
      html: htmlContent,
      text: textContent,
      replyTo: fromEmail,
      headers: getEmailHeaders(fromEmail)
    })

    console.log('[EmailService] Password reset email sent:', { to, messageId: info.messageId })
    return { sent: true, messageId: info.messageId }
  } catch (err) {
    console.error('[EmailService] Error sending password reset email:', err.message)
    return { sent: false, error: err.message }
  }
}

/**
 * Send invitation email with signup link (same style as sendUserCreationEmail)
 * @param {string} email - Recipient email
 * @param {string} signupUrl - Full signup URL with token
 * @param {string} firstName - User first name (optional)
 * @returns {Promise<{sent: boolean, messageId?: string, error?: string}>}
 */
async function sendInvitationEmail(email, signupUrl, firstName) {
  try {
    const mailer = getTransporter()
    const appName = process.env.APP_NAME || 'Fénix'

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Invitation sur ${appName}</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #ffffff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">

    <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid #0066cc; padding-bottom: 20px;">
      <h1 style="color: #0066cc; margin: 0; font-size: 28px;">Bienvenue sur ${appName}!</h1>
    </div>

    <p style="margin-top: 0;">Bonjour ${firstName || 'Utilisateur'},</p>

    <p>Vous avez été invité(e) à rejoindre la plateforme <strong>${appName}</strong>. Cliquez sur le bouton ci-dessous pour créer votre compte et compléter votre profil :</p>

    <div style="text-align: center; margin: 30px 0;">
      <a href="${signupUrl}" style="display: inline-block; background-color: #0066cc; color: white; padding: 14px 30px; border-radius: 6px; text-decoration: none; font-weight: bold; font-size: 16px;">
        Créer mon compte
      </a>
    </div>

    <p style="color: #666; font-size: 13px;">Ou copiez ce lien dans votre navigateur :</p>
    <p style="word-break: break-all; background-color: #f5f5f5; padding: 10px; border-radius: 4px; font-family: monospace; font-size: 12px; color: #666;">
      ${signupUrl}
    </p>

    <div style="background-color: #fff3cd; border-left: 4px solid #ff9800; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0; color: #333;"><strong>⚠️ Important :</strong> Ce lien est valide pendant 7 jours. Passé ce délai, contactez l'administration pour obtenir un nouveau lien.</p>
    </div>

    <p style="color: #666; font-size: 13px; margin-top: 30px;">
      Si vous n'attendiez pas cette invitation, vous pouvez ignorer cet email.
    </p>

    <div style="text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; color: #999; font-size: 12px;">
      <p style="margin: 4px 0;">© ${new Date().getFullYear()} ${appName}. Tous droits réservés.</p>
      <p style="margin: 4px 0;">Cet email a été envoyé automatiquement. Veuillez ne pas y répondre.</p>
    </div>

  </div>
</body>
</html>
    `.trim()

    const textContent = `
Bienvenue sur ${appName}!

Bonjour ${firstName || 'Utilisateur'},

Vous avez été invité(e) à rejoindre la plateforme ${appName}.

Cliquez sur ce lien pour créer votre compte :
${signupUrl}

Ce lien est valide pendant 7 jours.

Si vous n'attendiez pas cette invitation, ignorez cet email.

Cordialement,
L'équipe ${appName}
    `.trim()

    if (!mailer) {
      console.log('[EmailService] Invitation email would be sent to:', email)
      return { sent: false, error: 'SMTP not configured - logged to console only' }
    }

    const fromEmail = process.env.SMTP_FROM || process.env.GMAIL_USER || 'no-reply@sirona-consult.be'

    const info = await sendLockedMail(mailer, {
      from: { name: appName, address: fromEmail },
      to: email,
      subject: `Votre invitation sur ${appName}`,
      html: htmlContent,
      text: textContent,
      replyTo: fromEmail,
      headers: {
        ...getEmailHeaders(fromEmail),
        'X-Originating-IP': '[127.0.0.1]',
        'Bounces-To': fromEmail,
        'Errors-To': fromEmail,
      }
    })

    console.log('[EmailService] Invitation email sent:', { email, messageId: info.messageId })
    return { sent: true, messageId: info.messageId }
  } catch (err) {
    console.error('[EmailService] Error sending invitation email:', err.message)
    return { sent: false, error: err.message }
  }
}

/**
 * Send email to user when their prestation status changes
 * @param {Object} opts
 * @param {string} opts.userEmail - User email
 * @param {string} opts.firstName - User first name
 * @param {string} opts.status - New status
 * @param {string} opts.date - Prestation date (ISO or formatted)
 * @param {string} opts.analyticName - Activity/analytic name
 * @param {string} [opts.payType] - Pay type (Garde, Permanence…)
 * @param {string} [opts.invoiceNumber] - Invoice number if applicable
 * @param {string} [opts.refusalReason] - Reason for refusal if cancelled
 * @param {number|string} [opts.hours] - Total hours validated
 * @param {string} [opts.hoursDetail] - Breakdown e.g. "Garde : 8 h · Sortie : 1 h"
 * @param {number|string} [opts.amount] - Remuneration amount (HT, hors frais)
 * @param {number|string} [opts.expenseAmount] - Expense amount if any
 * @param {number|string} [opts.totalAmount] - Total including expenses (preferred for display)
 * @returns {Promise<{sent: boolean, error?: string}>}
 */
async function sendStatusChangeEmail({
  userEmail,
  firstName,
  status,
  date,
  analyticName,
  payType,
  invoiceNumber,
  refusalReason,
  hours,
  hoursDetail,
  amount,
  expenseAmount,
  totalAmount,
}) {
  try {
    const mailer = getTransporter()
    const appName = process.env.APP_NAME || 'Fénix'
    const appUrl = process.env.APP_URL || 'https://fenix.nexio7.be'

    const statusConfigs = {
      "En attente d'approbation": {
        color: '#7c3aed', bg: '#f5f3ff', textColor: '#5b21b6',
        icon: '🔔', title: 'Demande reçue',
        message: "Votre demande a bien été enregistrée et est en attente d'approbation par l'équipe administrative."
      },
      "Envoyé à la facturation": {
        color: '#10b981', bg: '#ecfdf5', textColor: '#047857',
        icon: '✅', title: 'Demande approuvée',
        message: "Votre demande a été approuvée et transmise à la comptabilité pour traitement. Vous trouverez ci-dessous le détail de ce qui a été validé."
      },
      "En attente d'envoie": {
        color: '#f59e0b', bg: '#fffbeb', textColor: '#92400e',
        icon: '⏳', title: 'Demande en cours de traitement',
        message: "Votre demande est en cours de traitement."
      },
      'Annulé': {
        color: '#dc2626', bg: '#fee2e2', textColor: '#991b1b',
        icon: '❌', title: 'Demande refusée',
        message: refusalReason
          ? `Votre demande a été refusée. Motif : ${refusalReason}`
          : "Votre demande a été refusée par l'équipe administrative."
      },
      'Facturé': {
        color: '#10b981', bg: '#ecfdf5', textColor: '#047857',
        icon: '💶', title: 'Facture disponible',
        message: "La comptabilité traite votre paiement. Votre facture est disponible dans votre espace personnel, rubrique \"Factures\"."
      },
      'Payé': {
        color: '#0066cc', bg: '#eff6ff', textColor: '#1e40af',
        icon: '💰', title: 'Paiement effectué',
        message: "Le paiement de votre prestation a été effectué."
      }
    }

    const cfg = statusConfigs[status]
    if (!cfg) {
      // Don't send email for unknown/internal statuses
      return { sent: false, error: 'No email template for status: ' + status }
    }

    let formattedDate = date || '-'
    try {
      if (date) {
        formattedDate = new Date(date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
        // Capitalize first letter
        formattedDate = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1)
      }
    } catch(e) { /* use raw date */ }

    const activityDisplay = analyticName || '-'
    const invoiceRow = invoiceNumber
      ? `<tr><td style="padding: 6px 0; color: #6b7280; font-size: 13px; width: 140px;">Facture N°</td><td style="padding: 6px 0; font-weight: 600; color: #1f2937;">${invoiceNumber}</td></tr>`
      : ''
    const payTypeRow = payType
      ? `<tr><td style="padding: 6px 0; color: #6b7280; font-size: 13px; width: 140px;">Type</td><td style="padding: 6px 0; font-weight: 600; color: #1f2937;">${payType}</td></tr>`
      : ''

    const fmtHours = (v) => {
      const n = Number(v)
      if (!Number.isFinite(n) || n <= 0) return null
      return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')
    }
    const fmtMoney = (v) => {
      if (v == null || v === '') return null
      const n = Number(v)
      if (!Number.isFinite(n)) return null
      return n.toFixed(2).replace('.', ',') + ' €'
    }

    const hoursStr = fmtHours(hours)
    const hoursLabel = hoursDetail || (hoursStr ? `${hoursStr} h` : null)
    const remuStr = fmtMoney(amount)
    const expenseStr = fmtMoney(expenseAmount)
    const totalNum = totalAmount != null && totalAmount !== ''
      ? Number(totalAmount)
      : (Number(amount || 0) + Number(expenseAmount || 0))
    // Ne pas afficher 0,00 € juste parce qu'il y a des heures (taux manquants / remu non stockée)
    const totalStr = (Number.isFinite(totalNum) && (Number(amount || 0) > 0 || Number(expenseAmount || 0) > 0))
      ? fmtMoney(totalNum)
      : null

    const hoursRow = hoursLabel
      ? `<tr><td style="padding: 6px 0; color: #6b7280; font-size: 13px; width: 140px;">Heures</td><td style="padding: 6px 0; font-weight: 600; color: #1f2937;">${hoursLabel}</td></tr>`
      : ''
    const amountRows = [
      remuStr
        ? `<tr><td style="padding: 6px 0; color: #6b7280; font-size: 13px; width: 140px;">Rémunération</td><td style="padding: 6px 0; font-weight: 600; color: #1f2937;">${remuStr}</td></tr>`
        : '',
      expenseStr && Number(expenseAmount) > 0
        ? `<tr><td style="padding: 6px 0; color: #6b7280; font-size: 13px; width: 140px;">Notes de frais</td><td style="padding: 6px 0; font-weight: 600; color: #1f2937;">${expenseStr}</td></tr>`
        : '',
      totalStr
        ? `<tr><td style="padding: 8px 0 6px; color: #6b7280; font-size: 13px; width: 140px; border-top: 1px solid #e5e7eb;">Montant total</td><td style="padding: 8px 0 6px; font-weight: 700; color: #047857; border-top: 1px solid #e5e7eb;">${totalStr}</td></tr>`
        : '',
    ].join('')

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Mise à jour de votre demande — ${appName}</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #ffffff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">

    <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid ${cfg.color}; padding-bottom: 20px;">
      <h1 style="color: ${cfg.color}; margin: 0; font-size: 28px;">${cfg.icon} ${cfg.title}</h1>
    </div>

    <p style="margin-top: 0;">Bonjour ${firstName || 'Utilisateur'},</p>

    <p>Le statut de votre demande de prestation a été mis à jour.</p>

    <div style="background-color: ${cfg.bg}; border-left: 4px solid ${cfg.color}; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0; color: ${cfg.textColor}; font-size: 15px; font-weight: bold;">${cfg.message}</p>
    </div>

    <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin: 20px 0;">
      <p style="margin: 0 0 12px; font-size: 13px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700;">Détails de la prestation</p>
      <table style="width: 100%; border-collapse: collapse;">
        <tr>
          <td style="padding: 6px 0; color: #6b7280; font-size: 13px; width: 140px;">Date</td>
          <td style="padding: 6px 0; font-weight: 600; color: #1f2937;">${formattedDate}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #6b7280; font-size: 13px; width: 140px;">Activité</td>
          <td style="padding: 6px 0; font-weight: 600; color: #1f2937;">${activityDisplay}</td>
        </tr>
        ${payTypeRow}
        ${hoursRow}
        ${amountRows}
        ${invoiceRow}
      </table>
    </div>

    <p style="color: #666; font-size: 13px;">
      Pour consulter le détail de vos prestations, connectez-vous à votre espace personnel :
      <a href="${appUrl}" style="color: ${cfg.color}; font-weight: bold;">${appUrl}</a>
    </p>

    <div style="text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; color: #999; font-size: 12px;">
      <p style="margin: 4px 0;">© ${new Date().getFullYear()} ${appName}. Tous droits réservés.</p>
      <p style="margin: 4px 0;">Cet email a été envoyé automatiquement. Veuillez ne pas y répondre.</p>
    </div>

  </div>
</body>
</html>`

    const textExtra = [
      hoursLabel ? `- Heures : ${hoursLabel}` : null,
      remuStr ? `- Rémunération : ${remuStr}` : null,
      expenseStr && Number(expenseAmount) > 0 ? `- Notes de frais : ${expenseStr}` : null,
      totalStr ? `- Montant total : ${totalStr}` : null,
    ].filter(Boolean).join('\n')

    const textContent = `${cfg.icon} ${cfg.title} — ${appName}

Bonjour ${firstName || 'Utilisateur'},

${cfg.message}

Détails :
- Date : ${formattedDate}
- Activité : ${activityDisplay}${payType ? '\n- Type : ' + payType : ''}${textExtra ? '\n' + textExtra : ''}${invoiceNumber ? '\n- Facture N° : ' + invoiceNumber : ''}

Consultez vos prestations sur : ${appUrl}

Cordialement,
L'équipe ${appName}
`.trim()

    if (!mailer) {
      console.log('[EmailService] Status change email would be sent to:', userEmail, '— status:', status)
      return { sent: false, error: 'SMTP not configured - logged to console only' }
    }

    const fromEmail = process.env.SMTP_FROM || process.env.GMAIL_USER || 'no-reply@sirona-consult.be'

    const info = await sendLockedMail(mailer, {
      from: { name: appName, address: fromEmail },
      to: userEmail,
      subject: `${appName} — ${cfg.icon} ${cfg.title}`,
      html: htmlContent,
      text: textContent,
      replyTo: fromEmail,
      headers: {
        ...getEmailHeaders(fromEmail),
        'X-Originating-IP': '[127.0.0.1]',
        'Bounces-To': fromEmail,
        'Errors-To': fromEmail,
      }
    })

    console.log('[EmailService] Status change email sent:', { to: userEmail, status, messageId: info.messageId })
    return { sent: true, messageId: info.messageId }
  } catch (err) {
    console.error('[EmailService] Error sending status change email:', err.message)
    return { sent: false, error: err.message }
  }
}

/**
 * Enrichit une prestation avec les taux activité (garde / sortie) pour le calcul email.
 */
async function enrichPrestationWithActivityRates(pool, p) {
  if (!pool || !p) return p
  const hasRates =
    Number(p.act_garde_infi || 0) > 0 ||
    Number(p.act_garde_med || 0) > 0 ||
    Number(p.act_sortie_infi || 0) > 0 ||
    Number(p.act_sortie_med || 0) > 0 ||
    Number(p.remuneration_sortie_infi || 0) > 0 ||
    Number(p.remuneration_sortie_med || 0) > 0
  if (hasRates) return p

  try {
    const activityId = p.activity_id != null ? Number(p.activity_id) : null
    const analyticId = p.analytic_id != null ? Number(p.analytic_id) : null
    if (!activityId && !analyticId) return p

    const res = await pool.query(
      `SELECT
         COALESCE(remuneration_sortie_infi, 0) AS act_sortie_infi,
         COALESCE(remuneration_sortie_med, 0) AS act_sortie_med,
         COALESCE(remuneration_infi, 0) AS act_garde_infi,
         COALESCE(remuneration_med, 0) AS act_garde_med
       FROM activities
       WHERE ($1::int IS NOT NULL AND id = $1)
          OR ($1::int IS NULL AND $2::int IS NOT NULL AND analytic_id = $2)
       ORDER BY CASE WHEN $1::int IS NOT NULL AND id = $1 THEN 0 ELSE 1 END,
                date DESC NULLS LAST
       LIMIT 1`,
      [activityId, analyticId]
    )
    const row = res && res.rows && res.rows[0]
    if (row) {
      return {
        ...p,
        act_sortie_infi: row.act_sortie_infi,
        act_sortie_med: row.act_sortie_med,
        act_garde_infi: row.act_garde_infi,
        act_garde_med: row.act_garde_med,
      }
    }
  } catch (e) {
    console.warn('[emailService] activity rates lookup failed:', e.message)
  }
  return p
}

/**
 * Détails heures / montants pour l'email de statut (validation, facturation…).
 * Recalcule comme la facture si remuneration_* est vide (cas garde + heures supp auto).
 * @param {object} p - ligne prestation (+ user_role, act_* optionnels)
 */
function buildStatusEmailAmountFields(p) {
  if (!p) return {}
  const gardeH = Number(p.garde_hours || 0)
  const sortieH = Number(p.sortie_hours || 0)
  const overtimeH = Number(p.overtime_hours || 0)
  const hoursActual = Number(p.hours_actual || 0)
  const hasSplit = gardeH > 0 || sortieH > 0 || overtimeH > 0
  const totalHours = hasSplit ? (gardeH + sortieH + overtimeH) : hoursActual

  const fmtH = (n) => (Number.isInteger(n) ? String(n) : Number(n).toFixed(2).replace(/\.?0+$/, '').replace('.', ','))
  const parts = []
  if (gardeH > 0) parts.push(`Garde : ${fmtH(gardeH)} h`)
  if (sortieH > 0) parts.push(`Sortie : ${fmtH(sortieH)} h`)
  if (overtimeH > 0) parts.push(`Heures supp. : ${fmtH(overtimeH)} h`)
  if (!hasSplit && hoursActual > 0) parts.push(`${fmtH(hoursActual)} h`)

  const isMed = isMedRole(p.user_role || p.role)
  const expenses = Number(p.expense_amount || 0) + Number(p.travel_allowance || 0)
  const lineTotal = computePrestationLineTotal(p, isMed)
  const remuneration = Math.max(0, +(lineTotal - expenses).toFixed(2))

  return {
    hours: totalHours > 0 ? totalHours : null,
    hoursDetail: parts.length ? parts.join(' · ') : null,
    amount: remuneration > 0 ? remuneration : null,
    expenseAmount: expenses > 0 ? expenses : null,
    totalAmount: lineTotal > 0 ? lineTotal : null,
  }
}

/**
 * Comme buildStatusEmailAmountFields, avec lookup des taux activité si besoin.
 */
async function buildStatusEmailAmountFieldsAsync(pool, p) {
  const enriched = await enrichPrestationWithActivityRates(pool, p)
  return buildStatusEmailAmountFields(enriched)
}

/**
 * Send a reminder email to a user who hasn't encoded their hours yet.
 * @param {Object} opts
 * @param {string} opts.userEmail
 * @param {string} opts.firstName
 * @param {string} opts.date - ISO date string (YYYY-MM-DD)
 * @param {string} opts.analyticName - Activity name from eBrigade
 * @param {string} opts.payType - Pay type label
 * @param {number} opts.hoursLeft - 24 for first reminder, 12 for final
 * @param {boolean} opts.isLast - true for final reminder
 */
async function sendReminderEmail({ userEmail, firstName, date, analyticName, payType, hoursLeft, isLast }) {
  try {
    const mailer = getTransporter()
    const appName = process.env.APP_NAME || 'Fénix'
    const appUrl = process.env.APP_URL || 'https://fenix.nexio7.be'
    const fromEmail = process.env.SMTP_FROM || process.env.SMTP_USER || 'noreply@nexio7.be'

    // Format date to French locale
    const dateObj = new Date(date + 'T12:00:00Z')
    const dateFr = dateObj.toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

    const urgencyColor = isLast ? '#d32f2f' : '#e65100'
    const urgencyBg = isLast ? '#ffebee' : '#fff3e0'
    const urgencyBorder = isLast ? '#d32f2f' : '#ff9800'
    const subject = isLast
      ? `[${appName}] ⚠️ DERNIER RAPPEL — Encodez vos heures avant minuit`
      : `[${appName}] Rappel — Encodage de vos heures de prestation`

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #ffffff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">

    <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid #0066cc; padding-bottom: 20px;">
      <h1 style="color: #0066cc; margin: 0; font-size: 24px;">${appName}</h1>
      <p style="margin: 8px 0 0 0; color: #555; font-size: 15px;">Rappel d'encodage de prestations</p>
    </div>

    <p style="margin-top: 0;">Bonjour ${firstName || 'Utilisateur'},</p>

    <p>Nous vous rappelons que vous n'avez pas encore encodé vos heures pour la prestation suivante :</p>

    <div style="background-color: #f0f7ff; border-left: 4px solid #0066cc; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 4px 0;"><strong>Date :</strong> ${dateFr}</p>
      ${analyticName ? `<p style="margin: 4px 0;"><strong>Activité :</strong> ${analyticName}</p>` : ''}
      ${payType ? `<p style="margin: 4px 0;"><strong>Type :</strong> ${payType}</p>` : ''}
    </div>

    <div style="background-color: ${urgencyBg}; border-left: 4px solid ${urgencyBorder}; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0; color: ${urgencyColor}; font-weight: bold;">
        ${isLast ? '⚠️ DERNIER RAPPEL' : '⏰ Rappel'} — Il vous reste environ <strong>${hoursLeft} heures</strong> pour encoder vos heures.
      </p>
      ${isLast ? `<p style="margin: 8px 0 0 0; color: ${urgencyColor}; font-size: 14px;">Passé ce délai, la saisie ne sera plus possible et vous devrez contacter l'administration.</p>` : ''}
    </div>

    <div style="text-align: center; margin: 30px 0;">
      <a href="${appUrl}/prestations" style="display: inline-block; background-color: #0066cc; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-size: 16px; font-weight: bold;">
        Encoder mes heures maintenant
      </a>
    </div>

    <p style="color: #666; font-size: 13px; margin-top: 30px;">
      Si vous avez déjà encodé vos heures, ignorez ce message. Si vous rencontrez un problème, contactez l'administration.
    </p>

    <div style="text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; color: #999; font-size: 12px;">
      <p style="margin: 4px 0;">© ${new Date().getFullYear()} ${appName}. Tous droits réservés.</p>
      <p style="margin: 4px 0;">Cet email est envoyé automatiquement, merci de ne pas y répondre.</p>
    </div>
  </div>
</body>
</html>`

    const textContent = `Bonjour ${firstName || 'Utilisateur'},

Rappel : vous n'avez pas encore encodé vos heures pour la prestation du ${dateFr}${analyticName ? ` (${analyticName})` : ''}.

Il vous reste environ ${hoursLeft} heures pour encoder vos heures.
${isLast ? 'DERNIER RAPPEL : passé ce délai, la saisie ne sera plus possible.\n' : ''}
Encodez vos heures ici : ${appUrl}/prestations

Si vous avez déjà encodé vos heures, ignorez ce message.

— ${appName}`

    if (!mailer) {
      console.log(`[EmailService] [MOCK] Reminder email to ${userEmail}:`, subject)
      return { sent: false, error: 'SMTP not configured' }
    }

    const info = await sendLockedMail(mailer, {
      from: `"${appName}" <${fromEmail}>`,
      to: userEmail,
      subject,
      text: textContent,
      html: htmlContent,
      replyTo: fromEmail,
      headers: {
        ...getEmailHeaders(fromEmail),
        'X-Originating-IP': '[127.0.0.1]',
        'Bounces-To': fromEmail,
        'Errors-To': fromEmail,
      }
    })

    console.log('[EmailService] Reminder email sent:', { to: userEmail, hoursLeft, isLast, messageId: info.messageId })
    return { sent: true, messageId: info.messageId }
  } catch (err) {
    console.error('[EmailService] Error sending reminder email:', err.message)
    return { sent: false, error: err.message }
  }
}

/**
 * Notify a user that their invoice correction (avoir / complément) has been recorded.
 */
async function sendCorrectionAcknowledgedEmail({
  userEmail,
  firstName,
  adjustmentType,
  amountAbs,
  reason,
  origInvoiceNumber,
  analyticName,
}) {
  try {
    const appName = process.env.APP_NAME || 'Fénix'
    const appUrl = process.env.APP_URL || 'https://fenix.nexio7.be'
    const isComplement = adjustmentType === 'complement'
    const typeLabel = isComplement ? 'Complément' : 'Avoir'
    const amountLabel = `${isComplement ? '+' : '-'}${Number(amountAbs).toFixed(2).replace('.', ',')} €`
    const color = isComplement ? '#059669' : '#dc2626'
    const bg = isComplement ? '#ecfdf5' : '#fef2f2'
    const subject = `[${appName}] Correction de facture prise en compte`

    const htmlContent = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background: #fff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    <div style="text-align: center; margin-bottom: 24px; border-bottom: 2px solid ${color}; padding-bottom: 16px;">
      <h1 style="color: ${color}; margin: 0; font-size: 24px;">✅ Correction prise en compte</h1>
    </div>
    <p>Bonjour ${firstName || 'Utilisateur'},</p>
    <p>Nous vous informons que votre demande de correction de facture a bien été enregistrée par notre équipe comptable.</p>
    <div style="background: ${bg}; border-left: 4px solid ${color}; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0 0 8px; font-weight: 700; color: ${color};">${typeLabel} : ${amountLabel}</p>
      ${origInvoiceNumber ? `<p style="margin: 4px 0;"><strong>Facture d'origine :</strong> ${origInvoiceNumber}</p>` : ''}
      ${analyticName ? `<p style="margin: 4px 0;"><strong>Analytique :</strong> ${analyticName}</p>` : ''}
      ${reason ? `<p style="margin: 4px 0;"><strong>Motif :</strong> ${reason}</p>` : ''}
    </div>
    <p>Cette correction sera intégrée lors de la prochaine génération de facturation. Vous retrouverez le document mis à jour dans votre espace personnel, rubrique <strong>Factures</strong>.</p>
    <div style="text-align: center; margin: 28px 0;">
      <a href="${appUrl}/invoices" style="display: inline-block; background: ${color}; color: #fff; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 700;">Voir mes factures</a>
    </div>
    <p style="color: #666; font-size: 13px;">Pour toute question, contactez l'administration.</p>
    <p style="color: #999; font-size: 12px; margin-top: 24px;">— L'équipe ${appName}</p>
  </div>
</body>
</html>`

    const textContent = `Bonjour ${firstName || 'Utilisateur'},

Votre correction de facture a bien été prise en compte.

Type : ${typeLabel}
Montant : ${amountLabel}
${origInvoiceNumber ? `Facture d'origine : ${origInvoiceNumber}\n` : ''}${analyticName ? `Analytique : ${analyticName}\n` : ''}${reason ? `Motif : ${reason}\n` : ''}
Cette correction sera intégrée à la prochaine facturation.

Voir vos factures : ${appUrl}/invoices

— L'équipe ${appName}`

    return await send({
      to: userEmail,
      subject,
      html: htmlContent,
      text: textContent,
    })
  } catch (err) {
    console.error('[EmailService] Error sending correction acknowledged email:', err.message)
    return { sent: false, error: err.message }
  }
}

/**
 * Send a "missing prestation" email to a user whose activity has no submitted hours.
 * This is a manual admin-triggered reminder for past unsubmitted activities.
 * @param {Object} opts
 * @param {string} opts.userEmail
 * @param {string} opts.firstName
 * @param {string} opts.lastName
 * @param {string} opts.date - ISO date string (YYYY-MM-DD)
 * @param {string} opts.activityName
 * @param {string} opts.payType
 */
async function sendMissingPrestationReminder({ userEmail, firstName, lastName, date, activityName, payType }) {
  try {
    const mailer = getTransporter()
    const appName = process.env.APP_NAME || 'Fénix'
    const appUrl = process.env.APP_URL || 'https://fenix.nexio7.be'
    const fromEmail = process.env.SMTP_FROM || process.env.SMTP_USER || 'noreply@nexio7.be'

    const dateObj = new Date(date + 'T12:00:00Z')
    const dateFr = dateObj.toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    const fullName = [firstName, lastName].filter(Boolean).join(' ') || 'Utilisateur'

    const subject = `[${appName}] Rappel — Encodage manquant pour une prestation`

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #ffffff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">

    <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid #0066cc; padding-bottom: 20px;">
      <h1 style="color: #0066cc; margin: 0; font-size: 24px;">${appName}</h1>
      <p style="margin: 8px 0 0 0; color: #555; font-size: 15px;">Encodage de prestation manquant</p>
    </div>

    <p style="margin-top: 0;">Bonjour ${fullName},</p>

    <p>Nous avons constaté qu'aucune heure n'a été encodée pour la prestation suivante :</p>

    <div style="background-color: #f0f7ff; border-left: 4px solid #0066cc; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 4px 0;"><strong>Date :</strong> ${dateFr}</p>
      ${activityName ? `<p style="margin: 4px 0;"><strong>Activité :</strong> ${activityName}</p>` : ''}
      ${payType ? `<p style="margin: 4px 0;"><strong>Type :</strong> ${payType}</p>` : ''}
    </div>

    <div style="background-color: #fff3e0; border-left: 4px solid #ff9800; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0; color: #e65100; font-weight: bold;">
        ⚠️ Le délai normal d'encodage est dépassé.
      </p>
      <p style="margin: 8px 0 0 0; color: #555; font-size: 14px;">
        Si vous avez effectué cette prestation et souhaitez être rémunéré(e), veuillez contacter l'administration le plus rapidement possible en mentionnant la date concernée.
      </p>
    </div>

    <div style="text-align: center; margin: 30px 0;">
      <a href="mailto:supportfenix@nexio7.be?subject=Prestation%20manquante%20du%20${encodeURIComponent(date)}"
         style="display: inline-block; background-color: #0066cc; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-size: 16px; font-weight: bold;">
        Contacter l'administration
      </a>
    </div>

    <p style="color: #666; font-size: 13px; margin-top: 30px;">
      Si vous n'avez pas effectué cette prestation, ignorez ce message.
    </p>

    <div style="text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; color: #999; font-size: 12px;">
      <p style="margin: 4px 0;">© ${new Date().getFullYear()} ${appName}. Tous droits réservés.</p>
      <p style="margin: 4px 0;">Cet email est envoyé automatiquement, merci de ne pas y répondre directement.</p>
    </div>
  </div>
</body>
</html>`

    const textContent = `Bonjour ${fullName},

Nous avons constaté qu'aucune heure n'a été encodée pour votre prestation du ${dateFr}${activityName ? ` (${activityName})` : ''}.

Le délai normal d'encodage est dépassé. Si vous avez effectué cette prestation, veuillez contacter l'administration au plus vite en mentionnant la date concernée.

Si vous n'avez pas effectué cette prestation, ignorez ce message.

— ${appName}`

    if (!mailer) {
      console.log(`[EmailService] [MOCK] Missing prestation reminder to ${userEmail}:`, subject)
      return { sent: false, error: 'SMTP not configured' }
    }

    const info = await sendLockedMail(mailer, {
      from: `"${appName}" <${fromEmail}>`,
      to: userEmail,
      subject,
      text: textContent,
      html: htmlContent,
      replyTo: fromEmail,
      headers: {
        ...getEmailHeaders(fromEmail),
        'X-Originating-IP': '[127.0.0.1]',
        'Bounces-To': fromEmail,
        'Errors-To': fromEmail,
      }
    })

    console.log('[EmailService] Missing prestation reminder sent:', { to: userEmail, date, messageId: info.messageId })
    return { sent: true, messageId: info.messageId }
  } catch (err) {
    console.error('[EmailService] Error sending missing prestation reminder:', err.message)
    return { sent: false, error: err.message }
  }
}

/**
 * Notify user that support team replied to their ticket.
 */
async function sendSupportReplyEmail({
  userEmail,
  firstName,
  threadId,
  subject,
  categoryLabel,
  replyBody,
  adminName,
  hasAttachments = false,
}) {
  try {
    const appName = process.env.APP_NAME || 'Fénix'
    const appUrl = process.env.APP_URL || 'https://fenix.nexio7.be'
    const color = '#059669'
    const bg = '#ecfdf5'
    const textColor = '#047857'
    const replyUrl = `${appUrl}/support?thread=${threadId}`

    const preview = String(replyBody || '').trim()
    const previewHtml = preview
      ? preview
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\n/g, '<br>')
      : (hasAttachments ? '<em>Pièce jointe envoyée</em>' : '—')
    const previewText = preview || (hasAttachments ? 'Pièce jointe envoyée' : '—')

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Réponse support — ${appName}</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #ffffff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">

    <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid ${color}; padding-bottom: 20px;">
      <h1 style="color: ${color}; margin: 0; font-size: 28px;">💬 Nouvelle réponse du support</h1>
    </div>

    <p style="margin-top: 0;">Bonjour ${firstName || 'Utilisateur'},</p>

    <p>L&apos;équipe support a répondu à votre demande. Vous pouvez consulter la réponse et y répondre directement depuis votre espace personnel.</p>

    <div style="background-color: ${bg}; border-left: 4px solid ${color}; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0; color: ${textColor}; font-size: 15px; font-weight: bold;">Un administrateur a répondu à votre ticket.</p>
    </div>

    <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin: 20px 0;">
      <p style="margin: 0 0 12px; font-size: 13px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700;">Votre demande</p>
      <table style="width: 100%; border-collapse: collapse;">
        <tr>
          <td style="padding: 6px 0; color: #6b7280; font-size: 13px; width: 140px;">Sujet</td>
          <td style="padding: 6px 0; font-weight: 600; color: #1f2937;">${String(subject || '—').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</td>
        </tr>
        ${categoryLabel ? `<tr>
          <td style="padding: 6px 0; color: #6b7280; font-size: 13px; width: 140px;">Catégorie</td>
          <td style="padding: 6px 0; font-weight: 600; color: #1f2937;">${String(categoryLabel).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</td>
        </tr>` : ''}
        ${adminName ? `<tr>
          <td style="padding: 6px 0; color: #6b7280; font-size: 13px; width: 140px;">Répondu par</td>
          <td style="padding: 6px 0; font-weight: 600; color: #1f2937;">${String(adminName).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</td>
        </tr>` : ''}
      </table>
    </div>

    <div style="background-color: #ffffff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin: 20px 0;">
      <p style="margin: 0 0 8px; font-size: 13px; color: #6b7280; font-weight: 700;">Extrait de la réponse</p>
      <p style="margin: 0; color: #374151; font-size: 14px; line-height: 1.55;">${previewHtml}</p>
    </div>

    <div style="text-align: center; margin: 32px 0 24px;">
      <a href="${replyUrl}" style="display: inline-block; background: ${color}; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-weight: 700; font-size: 15px;">Voir et répondre</a>
    </div>

    <p style="color: #666; font-size: 13px; text-align: center;">
      Ou connectez-vous sur <a href="${appUrl}/support" style="color: ${color}; font-weight: bold;">${appUrl}/support</a>
    </p>

    <div style="text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; color: #999; font-size: 12px;">
      <p style="margin: 4px 0;">© ${new Date().getFullYear()} ${appName}. Tous droits réservés.</p>
      <p style="margin: 4px 0;">Cet email a été envoyé automatiquement. Veuillez ne pas y répondre.</p>
    </div>

  </div>
</body>
</html>`

    const textContent = `💬 Nouvelle réponse du support — ${appName}

Bonjour ${firstName || 'Utilisateur'},

L'équipe support a répondu à votre demande.

Sujet : ${subject || '—'}
${categoryLabel ? `Catégorie : ${categoryLabel}\n` : ''}${adminName ? `Répondu par : ${adminName}\n` : ''}
Extrait :
${previewText}

Voir et répondre : ${replyUrl}

Cordialement,
L'équipe ${appName}
`.trim()

    return await send({
      to: userEmail,
      subject: `${appName} — 💬 Réponse à votre demande support`,
      html: htmlContent,
      text: textContent,
    })
  } catch (err) {
    console.error('[EmailService] Error sending support reply email:', err.message)
    return { sent: false, error: err.message }
  }
}

/**
 * Announcement: support requests now via in-app Support tab only.
 */
async function sendSupportMigrationAnnouncementEmail({ userEmail, firstName }) {
  try {
    const appName = process.env.APP_NAME || 'Fénix'
    const appUrl = process.env.APP_URL || 'https://fenix.nexio7.be'
    const supportUrl = `${appUrl}/support`
    const color = '#0066cc'
    const bg = '#eff6ff'
    const textColor = '#1e40af'

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Mise à jour ${appName} — Support</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #ffffff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">

    <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid ${color}; padding-bottom: 20px;">
      <h1 style="color: ${color}; margin: 0; font-size: 28px;">✅ Mise à jour terminée</h1>
    </div>

    <p style="margin-top: 0;">Bonjour ${firstName || 'Utilisateur'},</p>

    <p>Nous avons le plaisir de vous informer que la <strong>mise à jour de la plateforme ${appName}</strong> est terminée. Votre espace personnel intègre désormais un <strong>module Support</strong> pour centraliser toutes vos demandes d&apos;assistance.</p>

    <div style="background-color: ${bg}; border-left: 4px solid ${color}; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0 0 8px; color: ${textColor}; font-size: 15px; font-weight: bold;">Important — nouveau mode de contact</p>
      <p style="margin: 0; color: ${textColor}; font-size: 14px; line-height: 1.55;">
        À partir de maintenant, <strong>toute demande de support doit être effectuée via l&apos;onglet «&nbsp;Support&nbsp;»</strong> dans l&apos;interface ${appName}.
        Les messages envoyés directement à la boîte mail support <strong>ne seront plus traités</strong>.
      </p>
    </div>

    <div style="background-color: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin: 20px 0;">
      <p style="margin: 0 0 12px; font-size: 13px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700;">Comment nous contacter</p>
      <ol style="margin: 0; padding-left: 20px; color: #374151; font-size: 14px;">
        <li style="margin: 8px 0;">Connectez-vous sur <a href="${appUrl}" style="color: ${color}; font-weight: bold;">${appUrl}</a></li>
        <li style="margin: 8px 0;">Ouvrez l&apos;onglet <strong>Support</strong> dans le menu</li>
        <li style="margin: 8px 0;">Créez une nouvelle demande (déblocage saisie, facturation, technique…)</li>
        <li style="margin: 8px 0;">Suivez les réponses directement dans l&apos;interface — vous recevrez aussi un email lorsque l&apos;équipe vous répond</li>
      </ol>
    </div>

    <div style="background-color: #fffbeb; border: 1px solid #fcd34d; border-radius: 8px; padding: 14px 16px; margin: 20px 0;">
      <p style="margin: 0; color: #92400e; font-size: 13px; line-height: 1.5;">
        <strong>Rappel :</strong> merci de ne plus envoyer vos demandes par email à l&apos;adresse support.
        Seules les demandes créées dans l&apos;onglet Support garantissent un suivi et une réponse de notre équipe.
      </p>
    </div>

    <div style="text-align: center; margin: 32px 0 24px;">
      <a href="${supportUrl}" style="display: inline-block; background: ${color}; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-weight: 700; font-size: 15px;">Accéder au Support</a>
    </div>

    <p style="color: #666; font-size: 13px; text-align: center;">
      Merci pour votre collaboration et votre confiance.<br/>
      L&apos;équipe ${appName}
    </p>

    <div style="text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; color: #999; font-size: 12px;">
      <p style="margin: 4px 0;">© ${new Date().getFullYear()} ${appName}. Tous droits réservés.</p>
      <p style="margin: 4px 0;">Cet email a été envoyé automatiquement. Veuillez ne pas y répondre.</p>
    </div>

  </div>
</body>
</html>`

    const textContent = `✅ Mise à jour terminée — ${appName}

Bonjour ${firstName || 'Utilisateur'},

La mise à jour de la plateforme ${appName} est terminée. Un module Support est désormais disponible dans votre espace personnel.

IMPORTANT — NOUVEAU MODE DE CONTACT
À partir de maintenant, toute demande de support doit être effectuée via l'onglet « Support » dans l'interface ${appName}.
Les messages envoyés directement à la boîte mail support ne seront plus traités.

Comment nous contacter :
1. Connectez-vous sur ${appUrl}
2. Ouvrez l'onglet Support dans le menu
3. Créez une nouvelle demande
4. Suivez les réponses dans l'interface (vous recevrez un email quand l'équipe répond)

Accéder au Support : ${supportUrl}

Merci pour votre collaboration.
L'équipe ${appName}
`.trim()

    return await send({
      to: userEmail,
      subject: `${appName} — Mise à jour : contactez-nous via l'onglet Support`,
      html: htmlContent,
      text: textContent,
    })
  } catch (err) {
    console.error('[EmailService] Error sending support migration announcement:', err.message)
    return { sent: false, error: err.message }
  }
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Notify a user that a document is available to view / sign.
 */
async function sendDocumentAvailableEmail({
  userEmail,
  firstName,
  documentName,
  signatureWhen,
  reason = 'approved',
}) {
  try {
    const appName = process.env.APP_NAME || 'Fénix'
    const appUrl = process.env.APP_URL || 'https://fenix.nexio7.be'
    const documentsUrl = `${appUrl}/documents`
    const blocking = String(signatureWhen || '') === 'login'
    const color = blocking ? '#dc2626' : '#0066cc'
    const bg = blocking ? '#fef2f2' : '#eff6ff'
    const textColor = blocking ? '#991b1b' : '#1e40af'
    const safeName = escapeHtml(documentName || 'Document')
    const intro = reason === 'assigned'
      ? `Un document vous a été transmis et est désormais <strong>disponible</strong> dans votre espace personnel.`
      : `Votre demande a été <strong>validée</strong>. Le document est désormais <strong>disponible</strong> dans votre espace personnel.`
    const introText = reason === 'assigned'
      ? 'Un document vous a été transmis et est désormais disponible dans votre espace personnel.'
      : 'Votre demande a été validée. Le document est désormais disponible dans votre espace personnel.'
    const actionHint = blocking
      ? 'ACCÈS BLOQUÉ : sans signature, vous ne pourrez plus utiliser la plateforme. Signez dès votre prochaine connexion.'
      : 'Merci de le consulter et de le signer depuis l’onglet « Mes documents ».'

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${blocking ? 'Action requise' : 'Document disponible'} — ${appName}</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; background-color: #f9f9f9;">
  <div style="max-width: 600px; margin: 20px auto; background-color: #ffffff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">

    <div style="text-align: center; margin-bottom: 30px; border-bottom: 2px solid ${color}; padding-bottom: 20px;">
      <h1 style="color: ${color}; margin: 0; font-size: 26px;">${blocking ? 'Accès bloqué — signature obligatoire' : '📄 Document disponible'}</h1>
    </div>

    <p style="margin-top: 0;">Bonjour ${escapeHtml(firstName) || 'Utilisateur'},</p>

    <p>${intro}</p>

    <div style="background-color: ${bg}; border-left: 4px solid ${color}; padding: 16px; margin: 20px 0; border-radius: 4px;">
      <p style="margin: 0; color: ${textColor}; font-size: 15px; font-weight: bold;">${safeName}</p>
      <p style="margin: 8px 0 0; color: ${textColor}; font-size: 14px; line-height: 1.55;">${actionHint}</p>
    </div>

    <div style="text-align: center; margin: 32px 0 24px;">
      <a href="${documentsUrl}" style="display: inline-block; background: ${color}; color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 6px; font-weight: 700; font-size: 15px;">Ouvrir Mes documents</a>
    </div>

    <p style="color: #666; font-size: 13px; text-align: center;">
      Ou connectez-vous sur <a href="${documentsUrl}" style="color: ${color}; font-weight: bold;">${documentsUrl}</a>
    </p>

    <div style="text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; color: #999; font-size: 12px;">
      <p style="margin: 4px 0;">© ${new Date().getFullYear()} ${appName}. Tous droits réservés.</p>
      <p style="margin: 4px 0;">Cet email a été envoyé automatiquement. Veuillez ne pas y répondre.</p>
    </div>

  </div>
</body>
</html>`

    const textContent = `${blocking ? 'ACCÈS BLOQUÉ — signature obligatoire' : '📄 Document disponible'} — ${appName}

Bonjour ${firstName || 'Utilisateur'},

${introText}

Document : ${documentName || 'Document'}
${actionHint}

Ouvrir Mes documents : ${documentsUrl}

Cordialement,
L'équipe ${appName}
`.trim()

    return await send({
      to: userEmail,
      subject: blocking
        ? `${appName} — Accès bloqué : signez « ${documentName || 'Document'} »`
        : `${appName} — Votre document « ${documentName || 'Document'} » est disponible`,
      html: htmlContent,
      text: textContent,
    })
  } catch (err) {
    console.error('[EmailService] Error sending document available email:', err.message)
    return { sent: false, error: err.message }
  }
}

function notifyDocumentAvailableInBackground(recipients, meta = {}) {
  const list = Array.isArray(recipients) ? recipients : []
  if (list.length === 0) return
  Promise.resolve().then(async () => {
    for (const recipient of list) {
      const email = String(recipient?.email || '').trim()
      if (!email || !email.includes('@')) continue
      try {
        await sendDocumentAvailableEmail({
          userEmail: email,
          firstName: recipient.first_name || '',
          documentName: meta.documentName,
          signatureWhen: meta.signatureWhen,
          reason: meta.reason || 'approved',
        })
      } catch (err) {
        console.warn('[EmailService] document available email failed:', email, err.message)
      }
      if (list.length > 1) {
        await new Promise((resolve) => setTimeout(resolve, 200))
      }
    }
  }).catch((err) => {
    console.warn('[EmailService] document available batch failed:', err.message)
  })
}

module.exports = {
  send,
  sendUserCreationEmail,
  sendInvitationEmail,
  sendPasswordChangeEmail,
  sendPasswordResetEmail,
  sendStatusChangeEmail,
  buildStatusEmailAmountFields,
  buildStatusEmailAmountFieldsAsync,
  sendReminderEmail,
  sendCorrectionAcknowledgedEmail,
  sendMissingPrestationReminder,
  sendSupportReplyEmail,
  sendSupportMigrationAnnouncementEmail,
  sendDocumentAvailableEmail,
  notifyDocumentAvailableInBackground,
}
