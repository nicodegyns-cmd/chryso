// Version de session globale — incrémenter pour forcer la déconnexion de tous
export default function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }
  const epoch = process.env.AUTH_EPOCH || '1'
  return res.status(200).json({ epoch })
}
