// Picture download and the life-size printable stencil.
import { handBox, type Design } from './engine'
import { apply, matrix, type Fit } from './fit'

function download(blob: Blob, filename: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

/** Draws the SVG on screen into a PNG, at most `maxPx` on its long side. */
export async function downloadPng(svg: SVGSVGElement, filename: string, maxPx = 1800) {
  const copy = svg.cloneNode(true) as SVGSVGElement
  copy.classList.remove('play')
  const [, , w, h] = copy.getAttribute('viewBox')!.split(' ').map(Number)
  const scale = maxPx / Math.max(w, h)
  copy.setAttribute('width', String(Math.round(w * scale)))
  copy.setAttribute('height', String(Math.round(h * scale)))
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/png'))
    if (blob) download(blob, filename)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * A print page with the design at the hand's real size.
 * handCm: wrist crease to the tip of the middle finger.
 * mirror: for transfer paper, which flips the design when it is pressed onto the skin.
 */
export function stencilHtml(design: Design, fit: Fit, handCm: number, mirror: boolean) {
  const [bx, by, bw, bh] = handBox(fit.hand, 10)
  const corners = [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]].map(p => apply(fit.A, p as [number, number]))
  const x0 = Math.min(...corners.map(p => p[0])), x1 = Math.max(...corners.map(p => p[0]))
  const y0 = Math.min(...corners.map(p => p[1])), y1 = Math.max(...corners.map(p => p[1]))
  const mm = (handCm * 10) / fit.handLength
  const flip = mirror ? `translate(${x0 + x1} 0) scale(-1 1) ` : ''
  const outline = design.handShapes.map(d => `<path d="${d}"/>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" width="${((x1 - x0) * mm).toFixed(1)}mm" height="${((y1 - y0) * mm).toFixed(1)}mm">
<style>.s{fill:none;stroke:#111;stroke-linecap:round;stroke-linejoin:round}.f{fill:#111;stroke:#111}.d{fill:#111}</style>
<g transform="${flip}${matrix(fit.A)}"><clipPath id="c">${outline}</clipPath>
<g fill="none" stroke="#9a9a9a" stroke-width="6" stroke-dasharray="10 8">${outline}</g><g fill="#fff">${outline}</g>
<g clip-path="url(#c)">${design.elements.join('')}</g></g></svg>`

  return `<!doctype html><html><head><meta charset="utf-8"><title>Chhupa Naam stencil</title>
<style>@page{size:A4;margin:10mm}body{font:14px system-ui,sans-serif;color:#222;margin:0}
.top{display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-bottom:6mm}.bar{width:50mm;height:4mm;background:repeating-linear-gradient(90deg,#111 0 10mm,#fff 10mm 20mm);border:1px solid #111}
button{font:inherit;padding:8px 14px}@media print{button{display:none}}</style></head><body>
<div class="top"><div><b>Print at 100% (Actual size).</b> This bar must be exactly 5 cm:</div><div class="bar"></div></div>
<div style="margin-bottom:4mm">Hand length ${handCm} cm, wrist crease to middle fingertip. ${mirror ? 'Mirrored for transfer: trace it on tracing paper with a kohl pencil, then press it face down on clean skin.' : 'Keep it beside your hand while you draw, or trace it.'}</div>
${svg}</body></html>`
}

/** Prints the stencil from a hidden frame, so no pop-up window is needed. */
export function printStencil(design: Design, fit: Fit, handCm: number, mirror: boolean) {
  const frame = document.createElement('iframe')
  frame.title = 'Stencil to print'
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0'
  document.body.append(frame)
  const doc = frame.contentDocument!
  doc.open()
  doc.write(stencilHtml(design, fit, handCm, mirror))
  doc.close()
  setTimeout(() => {
    frame.contentWindow!.focus()
    frame.contentWindow!.print()
    setTimeout(() => frame.remove(), 60_000)
  }, 300)
}
