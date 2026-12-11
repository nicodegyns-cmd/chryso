const fs = require('fs')
const path = require('path')

/**
 * Dossier public/exports — plusieurs candidats car PM2/Next ne partent pas toujours de la racine projet.
 */
function getExportsDir() {
  const fromEnv = process.env.EXPORTS_DIR || process.env.CHRYSO_EXPORTS_DIR
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv

  const candidates = [
    path.join(process.cwd(), 'public', 'exports'),
    '/home/ubuntu/chryso/public/exports',
    '/var/www/chryso/public/exports',
    path.resolve(__dirname, '..', 'public', 'exports'),
    path.resolve(__dirname, '..', '..', 'public', 'exports'),
  ]

  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir
    } catch (_) {
      // ignore
    }
  }

  return candidates[0]
}

module.exports = { getExportsDir }
