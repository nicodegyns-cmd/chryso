$ErrorActionPreference = 'Stop'
$remote = 'ubuntu@51.210.43.53'
$base = '/home/ubuntu/chryso'
$files = @(
  'lib/clientIp.js',
  'middleware.js',
  'services/securityEventsBackend.js',
  'pages/api/auth/login.js',
  'pages/api/admin/my-ip.js',
  'ecosystem.config.cjs',
  'package.json'
)

foreach ($f in $files) {
  $destDir = Split-Path "$base/$f" -Parent
  ssh $remote "mkdir -p $destDir"
  scp $f "${remote}:${base}/$f"
  Write-Host "uploaded $f"
}

ssh $remote @"
set -e
cd $base
npm run build
pm2 delete chryso || true
pm2 start ecosystem.config.cjs
pm2 save
sleep 2
ss -tlnp | grep 3000 || true
curl -s -o /dev/null -w 'local:%{http_code}\n' http://127.0.0.1:3000/api/ping || true
"@
