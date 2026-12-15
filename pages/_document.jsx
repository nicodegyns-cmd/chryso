import { Html, Head, Main, NextScript } from 'next/document'

// Applique le thème avant paint (évite flash clair→sombre)
const THEME_BOOT = `
(function(){
  try{
    var t=localStorage.getItem('fenix_theme');
    if(t!=='dark'&&t!=='light')t='light';
    document.documentElement.setAttribute('data-theme',t);
    document.documentElement.style.colorScheme=t;
  }catch(e){}
})();
`

// Menu admin réduit par défaut (évite décalage contenu avant hydratation)
const ADMIN_SIDEBAR_BOOT = `
(function(){
  try{
    var path=location.pathname||'';
    if(path!=='/admin'&&path.indexOf('/admin/')!==0)return;
    var role=localStorage.getItem('role')||'';
    var isAdmin=role==='admin';
    var isMod=role==='moderator'||role==='moderateur'||role==='modérateur';
    if(!isAdmin&&!isMod)return;
    if(isMod&&path.indexOf('/admin/manual-entry')===0)return;
    var expanded=localStorage.getItem('fenix_admin_sidebar_expanded')==='1';
    document.documentElement.classList.toggle('admin-sidebar-expanded',expanded);
    document.documentElement.classList.toggle('admin-sidebar-collapsed',!expanded);
  }catch(e){}
})();
`

// Coque Android / iOS uniquement. Dans un navigateur, Capacitor n'existe pas : aucun effet.
const NATIVE_SHELL_BOOT = `
(function(){
  function registerPush(cap, Push){
    if (!Push || window.__fenixPushBound) return;
    window.__fenixPushBound = true;
    var deviceToken = '';
    function platform(){
      var name = cap.getPlatform ? cap.getPlatform() : 'android';
      return name === 'ios' ? 'ios' : 'android';
    }
    function upload(){
      try {
        var session = localStorage.getItem('token') || '';
        if (!session || !deviceToken) return;
        var mark = deviceToken + '|' + session;
        if (window.__fenixPushUploaded === mark) return;
        fetch('/api/user/push-devices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + session },
          body: JSON.stringify({ platform: platform(), token: deviceToken })
        }).then(function(res){
          if (res.ok) window.__fenixPushUploaded = mark;
        }).catch(function(){});
      } catch (e) {}
    }
    Push.addListener('registration', function(ev){
      deviceToken = (ev && ev.value) || '';
      upload();
    });
    Push.addListener('pushNotificationActionPerformed', function(action){
      var data = action && action.notification && action.notification.data;
      var href = data && data.href;
      if (href && href.charAt(0) === '/') location.assign(href);
    });
    if (Push.createChannel) {
      Push.createChannel({ id: 'fenix', name: 'Fénix', description: 'Alertes Fénix', importance: 5, visibility: 1 });
    }
    var ask = Push.requestPermissions ? Push.requestPermissions() : Promise.resolve({ receive: 'granted' });
    Promise.resolve(ask).then(function(perm){
      if (!perm || perm.receive === 'granted' || perm.receive === 'prompt') {
        if (Push.register) Push.register();
      }
    }).catch(function(){});
    document.addEventListener('visibilitychange', function(){
      if (document.visibilityState === 'visible') upload();
    });
    window.addEventListener('fenix-user-activity', upload);
    setInterval(upload, 15000);
  }
  function start(){
    try {
      if (window.__fenixNativeShell) return;
      var cap = window.Capacitor;
      if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return;
      window.__fenixNativeShell = true;
      document.documentElement.classList.add('native-shell');
      var plugins = cap.Plugins || {};
      var StatusBar = plugins.StatusBar;
      if (StatusBar) {
        if (StatusBar.setOverlaysWebView) StatusBar.setOverlaysWebView({ overlay: false });
        if (StatusBar.setBackgroundColor) StatusBar.setBackgroundColor({ color: '#2563eb' });
        if (StatusBar.setStyle) StatusBar.setStyle({ style: 'LIGHT' });
      }
      var App = plugins.App;
      if (App && App.addListener) {
        App.addListener('backButton', function (ev) {
          if (ev && ev.canGoBack) { window.history.back(); return; }
          if (App.exitApp) App.exitApp();
        });
      }
      registerPush(cap, plugins.PushNotifications);
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  start();
  setTimeout(start, 400);
})();
`

// Vérification session toutes les 10 s — même sans rechargement manuel
const SESSION_WATCHDOG = `
(function(){
  var KEYS=['token','role','roles','email','userId','can_view_statistics','fenix_session_epoch'];
  function clearAll(){try{KEYS.forEach(function(k){localStorage.removeItem(k);});}catch(e){}}
  function goLogin(){
    clearAll();
    try{window.dispatchEvent(new Event('fenix-session-cleared'));}catch(e){}
    location.replace('/login?revoked=1');
  }
  function check(){
    var t=localStorage.getItem('token');
    if(!t)return;
    fetch('/api/auth/epoch',{cache:'no-store'}).then(function(r){return r.json();}).then(function(d){
      var s=localStorage.getItem('fenix_session_epoch')||'';
      var epoch=String(d.epoch);
      if(!s){localStorage.setItem('fenix_session_epoch',epoch);return;}
      if(s!==epoch)goLogin();
    }).catch(function(){});
  }
  check();
  setInterval(check,10000);
  document.addEventListener('visibilitychange',function(){
    if(document.visibilityState==='visible')check();
  });
})();
`

export default function Document() {
  return (
    <Html lang="fr">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: NATIVE_SHELL_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: ADMIN_SIDEBAR_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: SESSION_WATCHDOG }} />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  )
}
