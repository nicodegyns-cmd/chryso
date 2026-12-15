// L'application téléphone ouvre le Fénix déjà en ligne.
// Pour un essai local : CAP_SERVER_URL=http://192.168.x.x:3000 npm run sync
const serverUrl = process.env.CAP_SERVER_URL || 'https://fenix.nexio7.be'
const cleartext = serverUrl.startsWith('http://')

/** @type {import('@capacitor/cli').CapacitorConfig} */
const config = {
  appId: 'be.nexio7.fenix',
  appName: 'Fénix',
  webDir: 'www',
  server: {
    url: serverUrl,
    cleartext,
    androidScheme: 'https',
    allowNavigation: ['fenix.nexio7.be', '*.nexio7.be'],
    errorPath: 'offline.html',
  },
  android: {
    backgroundColor: '#f5f7fb',
    allowMixedContent: cleartext,
  },
  ios: {
    backgroundColor: '#f5f7fb',
    contentInset: 'automatic',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#f5f7fb',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#f5f7fb',
      overlaysWebView: false,
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
}

module.exports = config
