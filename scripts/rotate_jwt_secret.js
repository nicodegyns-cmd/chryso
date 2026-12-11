#!/usr/bin/env node
const fs = require('fs')
const crypto = require('crypto')
const { execSync } = require('child_process')
const path = require('path')

const root = path.join(__dirname, '..')
const envPath = path.join(root, '.env')
let content = fs.readFileSync(envPath, 'utf8')

const secret = crypto.randomBytes(32).toString('hex')
const epoch = String(Math.floor(Date.now() / 1000))

if (/^JWT_SECRET=/m.test(content)) {
  content = content.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`)
} else {
  content += `\nJWT_SECRET=${secret}\n`
}

if (/^AUTH_EPOCH=/m.test(content)) {
  content = content.replace(/^AUTH_EPOCH=.*$/m, `AUTH_EPOCH=${epoch}`)
} else {
  content += `AUTH_EPOCH=${epoch}\n`
}

fs.writeFileSync(envPath, content)
console.log('JWT_SECRET rotated')
console.log('AUTH_EPOCH bumped to', epoch)
execSync('pm2 restart chryso', { stdio: 'inherit', cwd: root })
