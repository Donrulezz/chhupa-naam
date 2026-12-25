// Finds where a finger ends in the photo. The hand landmarks mark the finger pad, not the very tip,
// and say nothing about thickness, so we walk outwards from the finger's middle line until the
// colour stops looking like that finger's skin.
import type { Pt } from './engine'

export type Pixels = Pick<ImageData, 'data' | 'width' | 'height'>
type Colour = [number, number, number]

/** Brightness and two colour axes (YCbCr) of a 3x3 patch, or null outside the photo. */
function colourAt({ data, width, height }: Pixels, x: number, y: number): Colour | null {
  const cx = Math.round(x), cy = Math.round(y)
  if (cx < 1 || cy < 1 || cx > width - 2 || cy > height - 2) return null
  let r = 0, g = 0, b = 0
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const k = ((cy + j) * width + cx + i) * 4
    r += data[k]; g += data[k + 1]; b += data[k + 2]
  }
  r /= 9; g /= 9; b /= 9
  return [0.299 * r + 0.587 * g + 0.114 * b, -0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b]
}

/** Brightness counts for less: a finger is darker towards its sides but keeps its hue. */
const difference = (a: Colour, b: Colour) => Math.hypot((a[0] - b[0]) * 0.45, (a[1] - b[1]) * 1.5, (a[2] - b[2]) * 1.5)

export interface Skin { mean: Colour; limit: number }

/** What this finger's skin looks like, from samples along its middle line. */
export function skinAlong(px: Pixels, from: Pt, to: Pt): Skin | null {
  const seen: Colour[] = []
  for (let i = 0; i <= 14; i++) {
    const c = colourAt(px, from[0] + ((to[0] - from[0]) * i) / 14, from[1] + ((to[1] - from[1]) * i) / 14)
    if (c) seen.push(c)
  }
  if (seen.length < 8) return null
  const mean = [0, 1, 2].map(k => seen.reduce((s, c) => s + c[k], 0) / seen.length) as Colour
  const spread = Math.sqrt(seen.reduce((s, c) => s + difference(c, mean) ** 2, 0) / seen.length)
  return { mean, limit: Math.min(34, Math.max(17, spread * 3)) }
}

/** Distance from `from` along `angle` to the edge of the skin; null if there is no clear edge within `max`. */
export function edgeFrom(px: Pixels, skin: Skin, from: Pt, angle: number, max: number): number | null {
  const step = Math.max(1, max / 60), dx = Math.cos(angle), dy = Math.sin(angle)
  // Skin changes colour slowly (a pink fingertip, a shaded side) and the edge changes it at once,
  // so compare with the skin just passed, not with the finger's average.
  let near = skin.mean, out = 0
  for (let d = 0; d <= max; d += step) {
    const c = colourAt(px, from[0] + dx * d, from[1] + dy * d)
    if (!c) return null
    // two misses in a row, so one crease or hair doesn't count as the edge
    if (difference(c, near) > skin.limit) out++
    else {
      out = 0
      near = near.map((v, i) => v + (c[i] - v) * 0.15) as Colour
    }
    if (out === 2) return Math.max(0, d - step * 1.5)
  }
  return null
}
