#!/usr/bin/env node
require('dotenv').config()
const crypto = require('crypto')
const { signToken, verifyToken } = require('../services/apiAuth')

const secret = process.env.JWT_SECRET || ''
const token = signToken({ sub: 1, email: 'a@test.com', role: 'admin', roles: ['admin'] })
const [body, sig] = token.split('.')

const nodeSig = crypto.createHmac('sha256', secret).update(body).digest('base64url')
console.log('secret length:', secret.length)
console.log('token sig:', sig.slice(0, 30))
console.log('node sig:', nodeSig.slice(0, 30))
console.log('sig match:', sig === nodeSig)
console.log('verifyToken:', !!verifyToken(token))
