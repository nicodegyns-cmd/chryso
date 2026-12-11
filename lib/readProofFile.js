/**
 * Read a justificatif file as a data URL, compressing images so mobile
 * camera photos fit under reverse-proxy body limits (~10–25 Mo).
 */

const DEFAULT_MAX_PDF_BYTES = 4 * 1024 * 1024
const DEFAULT_MAX_EDGE = 1600
const DEFAULT_QUALITY = 0.72

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = (err) => {
      URL.revokeObjectURL(url)
      reject(err)
    }
    img.src = url
  })
}

function isPdf(file) {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '')
}

/**
 * @param {File} file
 * @param {{ maxPdfBytes?: number, maxEdge?: number, quality?: number }} [opts]
 * @returns {Promise<{ dataUrl: string, name: string }>}
 */
export async function readProofAsDataUrl(file, opts = {}) {
  if (!file) throw new Error('Aucun fichier sélectionné')

  const maxPdfBytes = opts.maxPdfBytes ?? DEFAULT_MAX_PDF_BYTES
  const maxEdge = opts.maxEdge ?? DEFAULT_MAX_EDGE
  const quality = opts.quality ?? DEFAULT_QUALITY

  if (isPdf(file)) {
    if (file.size > maxPdfBytes) {
      throw new Error(
        `PDF trop volumineux (${(file.size / 1024 / 1024).toFixed(1)} Mo). Maximum ${(maxPdfBytes / 1024 / 1024).toFixed(0)} Mo — compressez le fichier ou prenez une photo.`
      )
    }
    return { dataUrl: await readAsDataURL(file), name: file.name }
  }

  // Images: resize + JPEG compress (handles huge phone photos)
  try {
    const img = await loadImageFromFile(file)
    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height))
    const w = Math.max(1, Math.round(img.width * scale))
    const h = Math.max(1, Math.round(img.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, w, h)
    let dataUrl = canvas.toDataURL('image/jpeg', quality)
    // If still huge, lower quality once more
    if (dataUrl.length > 1.8 * 1024 * 1024) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.55)
    }
    if (dataUrl.length > 2.5 * 1024 * 1024) {
      throw new Error('Image trop volumineuse même après compression. Prenez une photo plus légère ou un PDF plus petit.')
    }
    const baseName = (file.name || 'justificatif').replace(/\.[^.]+$/, '')
    return { dataUrl, name: `${baseName}.jpg` }
  } catch (e) {
    if (e && e.message && e.message.includes('trop volumine')) throw e
    // Fallback: raw data URL with hard size cap
    if (file.size > maxPdfBytes) {
      throw new Error(
        `Fichier trop volumineux (${(file.size / 1024 / 1024).toFixed(1)} Mo). Maximum ${(maxPdfBytes / 1024 / 1024).toFixed(0)} Mo.`
      )
    }
    return { dataUrl: await readAsDataURL(file), name: file.name }
  }
}
