// Fits a photographed hand to the template frame.
// The 21 hand landmarks come from MediaPipe in the browser; the photo never leaves the device.
// Palm landmarks give an affine map from template space to the photo; the fingers are then
// mapped back into template space joint by joint, so each finger keeps its own pose.

import { edgeFrom, skinAlong, type Pixels } from './edges'
import { CUFF, handBox, TEMPLATE_HAND, TEMPLATE_PALM, TEMPLATE_HAND_LENGTH, type Hand, type Pt, type FingerKey, type Wrist } from './engine'

/** SVG matrix(a b c d e f): X = a x + c y + e, Y = b x + d y + f */
export type Affine = [number, number, number, number, number, number]
export const IDENTITY: Affine = [1, 0, 0, 1, 0, 0]

export interface Landmark { x: number; y: number }

export interface Fit {
  hand: Hand
  /** template space -> photo pixels */
  A: Affine
  mirrored: boolean
  /** wrist crease to middle fingertip, in the same units as A's output */
  handLength: number
}

export const TEMPLATE_FIT: Fit = { hand: TEMPLATE_HAND, A: IDENTITY, mirrored: false, handLength: TEMPLATE_HAND_LENGTH }

const FINGER_LM: Record<FingerKey, number[]> = { th: [1, 2, 3, 4], ix: [5, 6, 7, 8], md: [9, 10, 11, 12], rg: [13, 14, 15, 16], pk: [17, 18, 19, 20] }
const PALM_IDS = [0, 1, 5, 9, 13, 17]

function solve3(M: number[][], v: number[]): number[] {
  // Cramer's rule; M is 3x3 and well conditioned for six spread-out palm points
  const det = (m: number[][]) =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  const D = det(M)
  return [0, 1, 2].map(c => det(M.map((row, r) => row.map((x, k) => (k === c ? v[r] : x)))) / D)
}

/** Least-squares affine map taking src points onto dst points. */
export function fitAffine(src: Pt[], dst: Pt[]): Affine {
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0]
  src.forEach(([x, y], i) => {
    const row = [x, y, 1]
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) M[r][c] += row[r] * row[c]
      bx[r] += row[r] * dst[i][0]
      by[r] += row[r] * dst[i][1]
    }
  })
  const [a, c, e] = solve3(M, bx), [b, d, f] = solve3(M, by)
  return [a, b, c, d, e, f]
}

export const apply = (A: Affine, [x, y]: Pt): Pt => [A[0] * x + A[2] * y + A[4], A[1] * x + A[3] * y + A[5]]

export function invert(A: Affine): Affine {
  const [a, b, c, d, e, f] = A, det = a * d - b * c
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]
}

const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1])

/** Finds both sides of the wrist at the top and bottom of the cuff, in template units. */
function traceWrist(px: Pt[], A: Affine, inv: Affine, pixels: Pixels): Wrist | undefined {
  // The arm goes on from the middle of the palm through the wrist landmark.
  const palm: Pt = [(px[5][0] + px[17][0]) / 2, (px[5][1] + px[17][1]) / 2], wrist = px[0]
  const a = Math.atan2(wrist[1] - palm[1], wrist[0] - palm[0]), L = dist(palm, wrist)
  const skin = skinAlong(pixels, [palm[0] + (wrist[0] - palm[0]) * 0.55, palm[1] + (wrist[1] - palm[1]) * 0.55], wrist)
  if (!skin) return
  const max = dist(px[5], px[17]) * 1.1
  const cut = (d: number, from: Pt) => {
    const p: Pt = [from[0] + Math.cos(a) * d, from[1] + Math.sin(a) * d]
    const l = edgeFrom(pixels, skin, p, a + Math.PI / 2, max), r = edgeFrom(pixels, skin, p, a - Math.PI / 2, max)
    if (l === null || r === null || l + r < max * 0.6) return null
    const side = (d2: number): Pt => [p[0] + Math.cos(a + Math.PI / 2) * d2, p[1] + Math.sin(a + Math.PI / 2) * d2]
    return { middle: side((l - r) / 2), l: apply(inv, side(l)), r: apply(inv, side(-r)) }
  }
  const top = cut(L * 0.08, wrist)
  if (!top) return
  const low = cut(L * 0.2, top.middle) ?? cut(L * 0.1, top.middle)
  const m1 = apply(inv, top.middle), half = Math.abs(top.l[0] - top.r[0]) / 2
  // No second cut (the photo ends, or a sleeve): carry on straight down the arm.
  const m2 = low ? apply(inv, low.middle) : apply(inv, [top.middle[0] + Math.cos(a) * L * 0.2, top.middle[1] + Math.sin(a) * L * 0.2])
  const per = (m2[0] - m1[0]) / Math.max(20, m2[1] - m1[1])
  const middle = m1[0] + per * (CUFF.top - m1[1]), drift = per * (CUFF.bottom - CUFF.top)
  if (half < 100 || half > 240 || Math.abs(middle - CUFF.wrist[0]) > 150 || Math.abs(drift) > 130 || A.some(x => !Number.isFinite(x))) return
  return [middle, half, drift]
}

/** How far the finger goes on past the tip landmark, in finger widths, when the photo doesn't show it clearly. */
const TIP_REACH = 0.62

/** lm: 21 normalised landmarks; W, H: the photo's size in pixels; pixels: the photo, to trace the finger edges. */
export function fitHand(lm: Landmark[], W: number, H: number, pixels?: Pixels): Fit {
  const px: Pt[] = lm.map(p => [p.x * W, p.y * H])
  const A = fitAffine(PALM_IDS.map(i => TEMPLATE_PALM[i]), PALM_IDS.map(i => px[i]))
  const inv = invert(A)
  const scale = Math.sqrt(Math.abs(A[0] * A[3] - A[1] * A[2]))
  const t = px.map(p => apply(inv, p))
  // First guess at finger thickness: the template's, scaled by the palm width.
  const s = dist(t[5], t[17]) / dist(TEMPLATE_PALM[5], TEMPLATE_PALM[17])
  const j = {} as Hand['j'], r = {} as Hand['r']
  for (const k of Object.keys(FINGER_LM) as FingerKey[]) {
    const mid = FINGER_LM[k].map(i => px[i])
    const guess = TEMPLATE_HAND.r[k].map(x => x * s * scale)
    const size = [...guess]
    const along = (i: number) => Math.atan2(mid[i][1] - mid[i - 1][1], mid[i][0] - mid[i - 1][0])
    const skin = pixels && skinAlong(pixels, mid[2], mid[3])

    // Thickness: walk to both sides at each joint above the palm. Fingers that touch show no edge and keep the guess.
    if (pixels && skin) for (const i of k === 'th' ? [2, 3] : [1, 2, 3]) {
      const side = along(i) + Math.PI / 2
      const a = edgeFrom(pixels, skin, mid[i], side, guess[i] * 1.7), b = edgeFrom(pixels, skin, mid[i], side + Math.PI, guess[i] * 1.7)
      if (a === null || b === null) continue
      const half = (a + b) / 2
      if (half < guess[i] * 0.6 || half > guess[i] * 1.5) continue
      size[i] = half
      mid[i] = [mid[i][0] + Math.cos(side) * (a - b) / 2, mid[i][1] + Math.sin(side) * (a - b) / 2]
    }

    // Length: the drawn tip is a half circle, so its centre sits one radius before the end of the finger.
    const a = along(3)
    const traced = pixels && skin ? edgeFrom(pixels, skin, mid[3], a, size[3] * 1.6) : null
    const reach = traced !== null && traced > size[3] * 0.2 ? traced : size[3] * TIP_REACH
    mid[3] = [mid[3][0] + Math.cos(a) * (reach - size[3]), mid[3][1] + Math.sin(a) * (reach - size[3])]

    j[k] = mid.map(p => apply(inv, p))
    r[k] = size.map(x => x / scale)
  }
  return { hand: { j, r, wrist: pixels && traceWrist(px, A, inv, pixels) }, A, mirrored: A[0] * A[3] - A[1] * A[2] < 0, handLength: dist(px[0], px[12]) + scale * r.md[3] * TIP_REACH }
}

export const matrix = (A: Affine) => `matrix(${A.map(x => +x.toFixed(5)).join(' ')})`

/** The part of a photo to show: the hand with some room around it, never outside the photo. [x, y, width, height] */
export function photoCrop(fit: Fit, w: number, h: number): [number, number, number, number] {
  const [x, y, bw, bh] = handBox(fit.hand, 40)
  const c = [[x, y], [x + bw, y], [x, y + bh], [x + bw, y + bh]].map(p => apply(fit.A, p as Pt))
  const xs = c.map(p => p[0]), ys = c.map(p => p[1])
  const pad = 0.08 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  const x0 = Math.max(0, Math.round(Math.min(...xs) - pad)), x1 = Math.min(w, Math.round(Math.max(...xs) + pad))
  const y0 = Math.max(0, Math.round(Math.min(...ys) - pad)), y1 = Math.min(h, Math.round(Math.max(...ys) + pad))
  return [x0, y0, x1 - x0, y1 - y0]
}
