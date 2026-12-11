import React, { useEffect, useRef } from 'react'

export default function DocumentSignaturePad({ onChange }) {
  const canvasRef = useRef(null)
  const wrapRef = useRef(null)
  const drawing = useRef(false)
  const sizeRef = useRef({ width: 420, height: 160 })

  function setupCanvas() {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap) return
    const ctx = canvas.getContext('2d')
    const ratio = window.devicePixelRatio || 1
    const width = Math.max(240, Math.floor(wrap.clientWidth || 320))
    const height = 160
    sizeRef.current = { width, height }
    canvas.width = width * ratio
    canvas.height = height * ratio
    canvas.style.width = '100%'
    canvas.style.height = `${height}px`
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.scale(ratio, ratio)
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#111'
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
    onChange?.('')
  }

  useEffect(() => {
    setupCanvas()
  }, [])

  function pos(e) {
    const canvas = canvasRef.current
    const rect = canvas.getBoundingClientRect()
    const src = e.touches ? e.touches[0] : e
    const { width, height } = sizeRef.current
    return {
      x: ((src.clientX - rect.left) / rect.width) * width,
      y: ((src.clientY - rect.top) / rect.height) * height,
    }
  }

  function start(e) {
    e.preventDefault()
    drawing.current = true
    const ctx = canvasRef.current.getContext('2d')
    const p = pos(e)
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
  }

  function move(e) {
    if (!drawing.current) return
    e.preventDefault()
    const ctx = canvasRef.current.getContext('2d')
    const p = pos(e)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
  }

  function end() {
    if (!drawing.current) return
    drawing.current = false
    onChange?.(canvasRef.current.toDataURL('image/png'))
  }

  function clear() {
    setupCanvas()
  }

  return (
    <div>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Signature manuscrite — Lu et approuvé</div>
      <div ref={wrapRef} style={{ width: '100%', maxWidth: 420 }}>
        <canvas
          ref={canvasRef}
          onMouseDown={start}
          onMouseMove={move}
          onMouseUp={end}
          onMouseLeave={end}
          onTouchStart={start}
          onTouchMove={move}
          onTouchEnd={end}
          style={{ width: '100%', height: 160, border: '1px solid #d1d5db', borderRadius: 8, background: '#fff', touchAction: 'none', cursor: 'crosshair', display: 'block' }}
        />
      </div>
      <div>
        <button type="button" className="secondary" onClick={clear} style={{ marginTop: 8 }}>Effacer</button>
      </div>
    </div>
  )
}
