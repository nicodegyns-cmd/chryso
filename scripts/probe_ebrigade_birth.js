/** Probe eBrigade search.php for birth-date related fields */
require('dotenv').config()

async function main() {
  const base = (process.env.EBRIGADE_URL || '').replace(/\/$/, '')
  const token = process.env.EBRIGADE_TOKEN
  if (!base || !token) {
    console.error('Missing EBRIGADE_URL or EBRIGADE_TOKEN')
    process.exit(1)
  }
  const url = `${base}/api/export/search.php`
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, lastname: '%', qstrict: '0' }),
  })
  const text = await r.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    console.error('Not JSON', text.slice(0, 300))
    process.exit(1)
  }
  const arr = Array.isArray(data) ? data : data.remote || []
  console.log('count', arr.length)
  if (!arr[0]) {
    console.log('empty')
    process.exit(0)
  }
  console.log('keys', Object.keys(arr[0]))
  const birthKeys = Object.keys(arr[0]).filter((k) => /naiss|birth|born|dob|nee|age/i.test(k))
  console.log('birth-like keys on first:', birthKeys)
  // Collect all unique keys across a sample
  const allKeys = new Set()
  for (const u of arr.slice(0, 50)) Object.keys(u).forEach((k) => allKeys.add(k))
  console.log('all keys sample50', [...allKeys].sort())
  console.log('sample0', JSON.stringify(arr[0], null, 2).slice(0, 2500))
  process.exit(0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
