#!/usr/bin/env node
/**
 * Teste login JWT + accès API (reproduit le bug post-auth)
 * Usage: node scripts/test_api_auth.js [email] [password]
 */
require('dotenv').config()
const { signToken, verifyToken, hasAdminRole } = require('../services/apiAuth')

async function main() {
  const email = process.argv[2]
  const password = process.argv[3]
  const base = process.env.TEST_BASE_URL || 'http://localhost:3000'

  console.log('=== JWT local ===')
  const payload = signToken({
    sub: 1,
    email: 'nicodegyns@gmail.com',
    role: 'admin',
    roles: ['admin', 'moderator', 'comptabilite', 'INFI'],
  })
  const verified = verifyToken(payload)
  console.log('sign/verify OK:', !!verified, 'admin:', hasAdminRole(verified?.roles || [verified?.role]))

  const endpoints = [
    '/api/admin/invoices',
    '/api/admin/users',
    '/api/comptabilite/prestations',
    '/api/prestations?email=test@test.com',
    '/api/analytics',
  ]

  console.log('\n=== Sans token ===')
  for (const ep of endpoints) {
    const r = await fetch(base + ep)
    console.log(ep, '→', r.status)
  }

  console.log('\n=== Avec token signé ===')
  for (const ep of endpoints) {
    const r = await fetch(base + ep, {
      headers: { Authorization: `Bearer ${payload}` },
    })
    console.log(ep, '→', r.status, r.status === 200 ? `(ok)` : (await r.text()).slice(0, 80))
  }

  if (email && password) {
    console.log('\n=== Login réel ===')
    const loginRes = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    const loginData = await loginRes.json().catch(() => ({}))
    console.log('login status:', loginRes.status, 'roles:', loginData.roles)
    if (loginData.token) {
      const v = verifyToken(loginData.token)
      console.log('token verify:', !!v, 'admin:', hasAdminRole(v?.roles || [v?.role]))
      const inv = await fetch(base + '/api/admin/invoices', {
        headers: { Authorization: `Bearer ${loginData.token}` },
      })
      console.log('/api/admin/invoices →', inv.status)
      if (inv.ok) {
        const d = await inv.json()
        const n = Array.isArray(d) ? d.length : (d.invoices || []).length
        console.log('factures count:', n)
      } else {
        console.log('body:', (await inv.text()).slice(0, 200))
      }
    }
  }

  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
