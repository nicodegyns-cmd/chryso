// pages/api/admin/my-ip.js
const { getClientIp } = require('../../../lib/clientIp')

export default function handler(req, res) {
  return res.status(200).json({ ip: getClientIp(req) })
}
