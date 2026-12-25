// Chhupa Naam mehndi engine.
// Draws a whole mehndi design as SVG in "template space": a fixed 830 x 1330 frame
// that holds one right hand, palm up, fingers pointing up. A photo's hand is mapped
// into this frame with an affine fit (see fit.ts), so the same code serves every hand.
// No AI images: every line is placed by geometry, which is what lets a name sit
// inside the pattern's structure instead of being printed on top of it.

export type Pt = [number, number]
export type FingerKey = 'th' | 'ix' | 'md' | 'rg' | 'pk'
export const FINGER_KEYS: FingerKey[] = ['ix', 'md', 'rg', 'pk', 'th']

/** j[k] = 4 joints from the base (MCP, or CMC for the thumb) to the centre of the fingertip cap. r[k] = radius at each joint. */
export interface Hand {
  j: Record<FingerKey, Pt[]>
  r: Record<FingerKey, number[]>
  /** Where the wrist is: its middle and half width at the top of the cuff, and how far the middle moves by the bottom. */
  wrist?: Wrist
}
export type Wrist = [middle: number, half: number, drift: number]
export const CUFF = { top: 1330, bottom: 1486, wrist: [512, 160, 0] as Wrist }

export const VIEW = { x: 20, y: 220, w: 830, h: 1330 }

export const TEMPLATE_HAND: Hand = {
  j: {
    ix: [[392, 800], [372, 610], [358, 480], [350, 372]],
    md: [[505, 770], [505, 560], [506, 420], [507, 300]],
    rg: [[612, 795], [632, 600], [646, 470], [656, 362]],
    pk: [[705, 862], [748, 715], [775, 615], [797, 528]],
    th: [[330, 1190], [225, 1050], [158, 935], [108, 835]],
  },
  r: {
    ix: [60, 52, 46, 37],
    md: [62, 54, 48, 38],
    rg: [59, 51, 45, 36],
    pk: [52, 43, 38, 31],
    th: [84, 63, 54, 40],
  },
}

/** Where the MediaPipe palm landmarks (0 wrist, 1 thumb base, 5/9/13/17 knuckles) sit in template space. */
export const TEMPLATE_PALM: Record<number, Pt> = {
  0: [510, 1300], 1: [330, 1190], 5: [392, 800], 9: [505, 770], 13: [612, 795], 17: [705, 862],
}
/** Wrist crease to the tip of the middle finger, in template units. */
export const TEMPLATE_HAND_LENGTH = 1300 - (300 - 38)

const PALM_PATH = 'M332 830 C350 740 660 720 752 850 C775 950 765 1090 720 1190 C700 1235 685 1275 676 1330 L350 1330 C336 1304 322 1285 292 1262 C262 1200 300 960 332 830Z'

export const MAX_NAME = 10
export const cleanName = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, '').slice(0, MAX_NAME)

// Single-stroke capitals in a 0..1 box (y down): the same line a henna cone would draw.
const GLYPHS: Record<string, string> = {
  A: 'M0 1 C.1 .5 .3 .1 .5 0 C.7 .1 .9 .5 1 1 M.2 .62 C.4 .5 .6 .74 .8 .6',
  B: 'M.1 1 L.1 0 C.9 -.05 .9 .48 .12 .48 C1.05 .46 1.05 1.04 .1 1',
  C: 'M.92 .16 C.5 -.2 .05 .15 .05 .5 C.05 .9 .55 1.2 .95 .82',
  D: 'M.1 0 L.1 1 C1.2 1 1.2 0 .1 0',
  E: 'M.9 .08 C.4 -.1 .1 .1 .15 .3 C.2 .46 .4 .48 .6 .48 C.2 .5 .05 .62 .08 .78 C.12 1.05 .6 1.06 .92 .88',
  F: 'M.12 1 L.12 0 L.9 .03 M.12 .47 L.7 .48',
  G: 'M.9 .15 C.5 -.2 .05 .15 .05 .5 C.05 .95 .6 1.15 .92 .85 L.92 .55 L.6 .55',
  H: 'M.1 0 L.1 1 M.9 0 L.9 1 M.1 .55 C.35 .4 .65 .65 .9 .48',
  I: 'M.5 0 L.5 1 M.25 0 L.75 0 M.25 1 L.75 1',
  J: 'M.3 0 L.95 0 M.7 0 C.72 .4 .74 .7 .62 .88 C.45 1.1 .1 1 .1 .72',
  K: 'M.12 0 L.12 1 M.9 0 C.7 .3 .4 .5 .14 .55 C.5 .55 .7 .85 .95 1',
  L: 'M.15 0 C.1 .4 .15 .7 .12 .98 C.4 .9 .6 1.02 .92 .95',
  M: 'M.02 1 L.12 0 L.5 .62 L.88 0 L.98 1',
  N: 'M.1 1 L.1 0 C.4 .3 .6 .7 .9 1 L.9 0',
  O: 'M.5 0 C-.12 0 -.12 1 .5 1 C1.12 1 1.12 0 .5 0Z',
  P: 'M.12 1 L.12 0 C1.05 -.06 1.05 .6 .14 .55',
  Q: 'M.5 0 C-.12 0 -.12 1 .5 1 C1.12 1 1.12 0 .5 0Z M.6 .7 L1 1.1',
  R: 'M.12 1 L.12 0 C1.02 -.06 1.02 .55 .14 .52 C.5 .52 .7 .8 .95 1',
  S: 'M.9 .14 C.55 -.15 .1 .05 .15 .28 C.2 .5 .85 .45 .88 .72 C.9 1.05 .35 1.12 .08 .85',
  T: 'M.02 .02 L.98 0 M.5 0 L.5 1',
  U: 'M.1 0 C.08 .5 .05 1 .5 1 C.95 1 .92 .5 .9 0',
  V: 'M.05 0 L.5 1 L.95 0',
  W: 'M.02 0 L.25 1 L.5 .35 L.75 1 L.98 0',
  X: 'M.05 0 L.95 1 M.95 0 L.05 1',
  Y: 'M.05 0 L.5 .5 L.95 0 M.5 .5 L.5 1',
  Z: 'M.08 0 L.92 0 L.08 1 L.95 1',
}

export interface DesignOptions {
  name: string
  seed: number
  /** Fill the other petals with random letters, so the name has to be found, not just read. */
  decoys: boolean
  /** The photo's hand is a mirror image of the template (a left palm): keep letters readable. */
  mirrored?: boolean
  /** A puzzle being solved: the letters are known, the name is not (see petalRing). */
  ring?: Ring
}

/** The twelve petals clockwise from the top: a letter each, or '.' for a plain flower petal. */
export interface Ring { petals: string; letters: number }
export const PETALS = 12

export interface Design {
  /** SVG elements in the order a henna artist would draw them. */
  elements: string[]
  /** Outline of the hand, as SVG path data: the design is clipped to it. */
  handShapes: string[]
  /** Phases for the draw-order animation: [label, index of the first element]. */
  phases: [string, number][]
  name: string
}

const f = (n: number) => n.toFixed(1)
const L = (p: Pt) => `${f(p[0])} ${f(p[1])}`
const TAU = Math.PI * 2
const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1])

/** A local frame at (x, y) turned by a: u runs along, v across. */
const frame = (x: number, y: number, a: number) => (u: number, v: number): Pt =>
  [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)]
type Frame = ReturnType<typeof frame>

function capsule(a: Pt, b: Pt, r0: number, r1: number) {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0])
  const c = Math.acos(Math.max(-1, Math.min(1, (r0 - r1) / Math.max(1, dist(a, b)))))
  const p = (o: Pt, r: number, k: number): Pt => [o[0] + r * Math.cos(t + k), o[1] + r * Math.sin(t + k)]
  return `M${L(p(a, r0, c))} A${f(r0)} ${f(r0)} 0 1 1 ${L(p(a, r0, -c))} L${L(p(b, r1, -c))} A${f(r1)} ${f(r1)} 0 0 1 ${L(p(b, r1, c))}Z`
}

/** Middle of the wrist at height y. */
const wristAt = ([middle, , drift]: Wrist, y: number) => middle + (drift * (y - CUFF.top)) / (CUFF.bottom - CUFF.top)

export function handShapes(hand: Hand): string[] {
  const w = hand.wrist ?? CUFF.wrist, side = (y: number, k: 1 | -1): Pt => [wristAt(w, y) + k * w[1], y]
  const wrist = [[306, 1262], [708, 1215], side(1345, 1), side(1560, 1), side(1560, -1), side(1345, -1)] as Pt[]
  const shapes = [PALM_PATH, `M${wrist.map(L).join(' L')}Z`]
  for (const k of FINGER_KEYS) for (let i = 0; i < 3; i++) shapes.push(capsule(hand.j[k][i], hand.j[k][i + 1], hand.r[k][i], hand.r[k][i + 1]))
  return shapes
}

/** Box around the hand and wrist in template space: [x, y, width, height]. */
export function handBox(hand: Hand, pad = 24): [number, number, number, number] {
  const y1 = 1520, w = hand.wrist ?? CUFF.wrist, m = wristAt(w, y1)
  let x0 = Math.min(292, m - w[1]), x1 = Math.max(775, m + w[1]), y0 = 740
  for (const k of FINGER_KEYS) hand.j[k].forEach(([x, y], i) => {
    const r = hand.r[k][i]
    x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r)
  })
  return [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + pad]
}

function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Which letter of the name sits in petal i. The name reads left to right across the top. */
const letterAt = (i: number, letters: number, mirrored = false) => {
  const half = Math.floor(letters / 2)
  return mirrored ? (half - i + PETALS) % PETALS : (i + half) % PETALS
}
const randomLetter = (rnd: () => number) => String.fromCharCode(65 + Math.floor(rnd() * 26))

/** The letters exactly as buildDesign draws them, without saying which of them spell the name. */
export function petalRing(name: string, seed: number, decoys: boolean): Ring {
  const clean = cleanName(name), rnd = mulberry(seed)
  let petals = ''
  for (let i = 0; i < PETALS; i++) petals += clean[letterAt(i, clean.length)] ?? (decoys ? randomLetter(rnd) : '.')
  return { petals, letters: clean.length }
}

export function buildDesign(hand: Hand, o: DesignOptions): Design {
  const rnd = mulberry(o.seed)
  const name = cleanName(o.name)
  const out: string[] = []
  const phases: [string, number][] = []
  const phase = (label: string) => phases.push([label, out.length])
  const occ: [number, number, number][] = []
  const hold = (x: number, y: number, r: number) => occ.push([x, y, r])
  let cls = '', place = ''

  const P = (d: string, w = 4, fill = false) =>
    out.push(`<path d="${d}" stroke-width="${f(w)}" class="${fill ? 'f' : 's'}${cls}" pathLength="1"${place}/>`)
  const dot = (x: number, y: number, r: number) => out.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" class="d"${place}/>`)

  const petal = (F: Frame, u0: number, u1: number, w: number, lw = 4, fill = false) => {
    const m = u0 + (u1 - u0) * 0.42
    P(`M${L(F(u0, 0))} C${L(F(m, -w))} ${L(F(m + (u1 - m) * 0.45, -w * 0.8))} ${L(F(u1, 0))} C${L(F(m + (u1 - m) * 0.45, w * 0.8))} ${L(F(m, w))} ${L(F(u0, 0))}Z`, lw, fill)
  }
  const ring = (c: Pt, r: number, w = 4) =>
    P(`M${f(c[0] - r)} ${f(c[1])} a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0 a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`, w)
  const polar = (c: Pt) => (a: number, r: number): Pt => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]

  const letter = (ch: string, F: Frame, u: number, h: number, w: number, lw: number, isName: boolean) => {
    const g = GLYPHS[ch]
    if (!g) return
    const flip = o.mirrored ? -1 : 1
    const d = g.replace(/(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g, (_, x, y) => L(F(u + h * (1 - +y), flip * (+x - 0.5) * w)))
    cls = isName ? ' n' : ' x'
    P(d, lw)
    cls = ''
  }

  // ---- motifs
  function scallops(c: Pt, r: number, h: number, n: number, w = 4) {
    const p = polar(c)
    let d = ''
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n, b = a + TAU / n
      d += `M${L(p(a, r))} Q${L(p((a + b) / 2, r + h * 1.35))} ${L(p(b, r))} `
    }
    P(d, w)
  }
  function jaliRing(c: Pt, r0: number, r1: number, n: number, w = 2.6) {
    const p = polar(c), k = (TAU / n) * 2
    let d = ''
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n
      d += `M${L(p(a, r0))} L${L(p(a + k, r1))} M${L(p(a + k, r0))} L${L(p(a, r1))} `
    }
    P(d, w)
  }

  function mandala(c: Pt, R: number) {
    const A = -Math.PI / 2
    hold(c[0], c[1], R * 1.1)
    phase('Centre: a small flower')
    dot(c[0], c[1], R * 0.035)
    ring(c, R * 0.075, 4)
    for (let i = 0; i < 8; i++) {
      const F = frame(c[0], c[1], A + (i * TAU) / 8)
      petal(F, R * 0.09, R * 0.27, R * 0.075, 4)
      petal(F, R * 0.13, R * 0.22, R * 0.03, 3, true)
    }
    for (let i = 0; i < 8; i++) {
      const a = A + ((i + 0.5) * TAU) / 8
      dot(c[0] + R * 0.25 * Math.cos(a), c[1] + R * 0.25 * Math.sin(a), 4.5)
    }
    phase('Rings and a lattice band')
    ring(c, R * 0.31, 5)
    scallops(c, R * 0.31, R * 0.045, 28, 3.4)
    ring(c, R * 0.385, 3)
    jaliRing(c, R * 0.385, R * 0.475, 40)
    ring(c, R * 0.475, 3)
    ring(c, R * 0.5, 5.5)

    phase('Twelve petals: the name hides here')
    const N = PETALS, letters = o.ring?.letters ?? name.length
    for (let i = 0; i < N; i++) {
      const F = frame(c[0], c[1], A + (i * TAU) / N)
      petal(F, R * 0.51, R * 0.9, R * 0.165, 5.2)
      petal(F, R * 0.535, R * 0.855, R * 0.132, 2.6)
      // Reading order runs left to right across the top on screen, whichever way the hand is turned.
      const k = letterAt(i, letters, o.mirrored), inName = k < letters
      // Decoys always use up their random numbers, so the rest of the pattern comes out the same either way.
      const decoy = !inName && o.decoys ? randomLetter(rnd) : '.'
      const ch = o.ring ? o.ring.petals[i] : inName ? name[k] : decoy
      if (ch !== '.') letter(ch, F, R * 0.635, R * 0.13, R * 0.095, 3.6, inName && name !== '')
      else {
        petal(F, R * 0.6, R * 0.76, R * 0.04, 3.4)
        for (const v of [-1, 1]) dot(...F(R * 0.66, v * R * 0.055), 3)
        P(`M${L(F(R * 0.76, 0))} L${L(F(R * 0.82, 0))}`, 3)
      }
      const G2 = frame(c[0], c[1], A + ((i + 0.5) * TAU) / N)
      petal(G2, R * 0.72, R * 0.93, R * 0.05, 3.6, true)
      dot(...G2(R * 0.975, 0), 5.5)
      dot(...F(R * 0.955, 0), 4.5)
      dot(...F(R * 1.005, 0), 3.2)
    }
  }

  function leaf(x: number, y: number, a: number, l: number, w: number, fill: boolean) {
    const F = frame(x, y, a)
    petal(F, 0, l, w, 3.6, fill)
    if (!fill) {
      P(`M${L(F(l * 0.12, 0))} L${L(F(l * 0.78, 0))}`, 2.4)
      for (const t of [0.3, 0.5]) for (const v of [-1, 1]) P(`M${L(F(l * t, 0))} L${L(F(l * (t + 0.14), v * w * 0.5))}`, 2)
    }
  }

  function vine(pts: Pt[], step: number, l: number, w: number, holdR = 26) {
    const cr = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt => [0, 1].map(i =>
      0.5 * (2 * p1[i] + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t * t + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t * t * t)) as Pt
    const q: Pt[] = []
    const p = [pts[0], ...pts, pts[pts.length - 1]]
    for (let i = 1; i < p.length - 2; i++) for (let t = 0; t < 1; t += 0.04) q.push(cr(p[i - 1], p[i], p[i + 1], p[i + 2], t))
    q.push(pts[pts.length - 1])
    P('M' + q.map(L).join(' L'), 4.4)
    let d = 0, k = 0
    for (let i = 1; i < q.length - 1; i++) {
      d += dist(q[i - 1], q[i])
      if (i % 4 === 0) hold(...q[i], holdR)
      if (d > step) {
        d = 0
        k++
        const a = Math.atan2(q[i + 1][1] - q[i - 1][1], q[i + 1][0] - q[i - 1][0])
        leaf(...q[i], a - 0.85, l, w, k % 2 === 1)
        leaf(...q[i], a + 0.85, l, w, k % 2 === 0)
      }
    }
    const e = q[q.length - 1], e3 = q[q.length - 4]
    leaf(...e, Math.atan2(e[1] - e3[1], e[0] - e3[0]), l * 1.2, w * 1.1, true)
  }

  function paisley(x: number, y: number, a: number, S: number) {
    const F0 = frame(x, y, a), F = (u: number, v: number) => F0(u * S, v * S)
    const body = (k: number) => {
      const c = (u: number, v: number) => L(F(0.05 + (u - 0.05) * k, v * k))
      return `M${c(-0.5, 0)} C${c(-0.5, -0.46)} ${c(0.12, -0.5)} ${c(0.36, -0.2)} C${c(0.56, 0.04)} ${c(0.5, 0.34)} ${c(0.86, 0.36)} C${c(0.5, 0.6)} ${c(-0.5, 0.56)} ${c(-0.5, 0)}Z`
    }
    P(body(1), 5.2)
    P(body(0.86), 2.6)
    for (let i = 0; i < 17; i++) {
      const t = Math.PI * 0.42 + (i * (Math.PI * 1.22)) / 16
      dot(...F(-0.06 + Math.cos(t) * 0.56, -Math.sin(t) * 0.54), i % 2 ? 3.2 : 4.6)
    }
    const c = F(-0.12, 0.04)
    ring(c, S * 0.12, 3.4)
    dot(...c, S * 0.04)
    for (let i = 0; i < 9; i++) petal(frame(c[0], c[1], (i * TAU) / 9), S * 0.13, S * 0.25, S * 0.045, 3)
    P(`M${L(F(0.2, 0.14))} C${L(F(0.36, 0.16))} ${L(F(0.4, 0.34))} ${L(F(0.62, 0.37))}`, 3)
    for (let i = 0; i < 4; i++) dot(...F(0.22 + i * 0.075, 0.22 + i * 0.035), 3)
    hold(x, y, S * 0.62)
    hold(...F(0.5, 0.3), S * 0.22)
  }

  function cluster(x: number, y: number, r: number) {
    for (let i = 0; i < 6; i++) petal(frame(x, y, (i * TAU) / 6 + 0.3), r * 0.28, r, r * 0.26, 3.2)
    dot(x, y, r * 0.2)
  }
  function curl(x: number, y: number, r: number, a: number) {
    let d = ''
    for (let t = 0; t <= 1.0001; t += 0.04) {
      const k = a + t * TAU * 1.5, R = r * (1 - t * 0.86)
      d += (t ? 'L' : 'M') + L([x + R * Math.cos(k), y + R * Math.sin(k)])
    }
    P(d, 3.4)
    leaf(x + r * Math.cos(a), y + r * Math.sin(a), a - 1.2, r * 0.9, r * 0.28, true)
  }

  // ---- fingers: laid out along each finger's own length and width, so they follow any pose
  function finger(k: FingerKey, style: number) {
    const J = hand.j[k], Rr = hand.r[k]
    const seg = [0, 1, 2].map(i => dist(J[i], J[i + 1]))
    const T = seg[0] + seg[1] + seg[2]
    // t = 0 at the fingertip, 1 at the base
    const at = (t: number) => {
      let d = t * T, i = 2
      while (i > 0 && d > seg[i]) { d -= seg[i]; i-- }
      const q = Math.min(1, d / seg[i]), a = J[i + 1], b = J[i]
      return { p: [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q] as Pt, a: Math.atan2(b[1] - a[1], b[0] - a[0]), r: Rr[i + 1] + (Rr[i] - Rr[i + 1]) * q }
    }
    const X = (t: number, v: number) => { const z = at(t); return frame(z.p[0], z.p[1], z.a)(0, v * z.r) }
    const band = (t: number, w: number, bend = 0.14) => {
      const z = at(t), F = frame(z.p[0], z.p[1], z.a)
      P(`M${L(F(0, -z.r * 1.1))} Q${L(F(z.r * bend * 2, 0))} ${L(F(0, z.r * 1.1))}`, w)
    }
    const scal = (t: number, n: number, h: number, w = 3.2) => {
      const z = at(t), F = frame(z.p[0], z.p[1], z.a)
      let d = ''
      for (let i = 0; i < n; i++) {
        const v0 = -z.r + (2 * z.r * i) / n, v1 = v0 + (2 * z.r) / n
        d += `M${L(F(0, v0))} Q${L(F(h * 1.7, (v0 + v1) / 2))} ${L(F(0, v1))} `
      }
      P(d, w)
    }
    const jali = (t0: number, t1: number, n: number) => {
      let d = ''
      const m = Math.max(2, Math.round(((t1 - t0) * T) / ((at(t0).r * 2) / n)))
      for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
        const a = t0 + ((t1 - t0) * i) / m, b = t0 + ((t1 - t0) * (i + 1)) / m, v = -1 + (2 * j) / n, w = v + 2 / n
        d += `M${L(X(a, v))} L${L(X(b, w))} M${L(X(a, w))} L${L(X(b, v))} `
      }
      P(d, 2.5)
      for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++) if ((i + j) % 2 === 0) dot(...X(t0 + ((t1 - t0) * i) / m, -1 + (2 * j) / n), 2.6)
    }
    // solid fingertip with a scalloped edge
    {
      const z = at(0.1), F = frame(z.p[0], z.p[1], z.a), n = 4
      let d = `M${L(F(-z.r * 2.6, -z.r * 1.3))} L${L(F(0, -z.r * 1.3))} `
      for (let i = 0; i < n; i++) {
        const v0 = -z.r * 1.3 + (2.6 * z.r * i) / n, v1 = v0 + (2.6 * z.r) / n
        d += `Q${L(F(z.r * 0.55, (v0 + v1) / 2))} ${L(F(0, v1))} `
      }
      d += `L${L(F(-z.r * 2.6, z.r * 1.3))}Z`
      P(d, 3, true)
    }
    for (let i = 0; i < 5; i++) dot(...X(0.185, -0.8 + i * 0.4), 3.6)
    band(0.225, 5)
    band(0.25, 2.6)
    if (style === 0) { jali(0.262, 0.4, 4); band(0.405, 2.6); band(0.43, 5); scal(0.44, 5, 13) }
    if (style === 1) {
      const c = X(0.345, 0), r = at(0.345).r
      for (let i = 0; i < 8; i++) petal(frame(c[0], c[1], (i * TAU) / 8), r * 0.2, r * 0.86, r * 0.22, 3.4, i % 2 === 1)
      dot(...c, r * 0.13)
      band(0.435, 2.6); band(0.455, 5); scal(0.465, 5, 13)
    }
    if (style === 2) { for (let i = 0; i < 3; i++) scal(0.262 + i * 0.047, 4 - (i % 2), 20, 3.4); band(0.405, 2.6); band(0.43, 5); scal(0.44, 5, 13) }
    // a climbing vine down to the palm
    const a0 = 0.53, a1 = 0.97
    let c = 'M' + L(X(a0, 0))
    for (let t = a0; t <= a1 + 0.001; t += 0.02) c += ' L' + L(X(t, 0.13 * Math.sin((t - a0) * 22)))
    P(c, 4)
    for (let i = 0, t = a0 + 0.03; t < a1 - 0.02; t += 0.085, i++) {
      const b = at(t), q = X(t, 0.13 * Math.sin((t - a0) * 22))
      leaf(...q, b.a + Math.PI - 0.95, b.r * 0.86, b.r * 0.27, i % 2 === 1)
      leaf(...q, b.a + Math.PI + 0.95, b.r * 0.86, b.r * 0.27, i % 2 === 0)
    }
    const e = at(a0)
    petal(frame(...X(a0, 0), e.a + Math.PI), 0, e.r * 0.62, e.r * 0.24, 3.6, true)
    for (let t = 0; t <= 1; t += 0.06) hold(...X(t, 0), at(t).r * 0.98)
  }

  // ---- the whole hand, in the order an artist works: centre first, then outwards
  mandala([545, 1035], 186)
  phase('A mango (paisley) and vines')
  paisley(370, 1172, 0.15, 96)
  vine([[420, 880], [372, 950], [356, 1030], [372, 1085]], 38, 31, 9.5, 22)
  vine([[705, 905], [738, 985], [732, 1075], [704, 1160], [668, 1235]], 40, 33, 10, 24)
  vine([[470, 868], [540, 832], [618, 852]], 38, 28, 9, 20)

  phase('Fingers, tip to base')
  const base = Math.floor(rnd() * 3)
  FINGER_KEYS.forEach((k, i) => finger(k, (base + i * (1 + (o.seed % 2))) % 3))

  phase('Wrist cuff')
  // Drawn on the template's wrist, then moved onto this one: narrower or wider, shifted, slanted.
  const W0 = 340, W1 = 690, cuff = hand.wrist
  if (cuff) {
    const wide = cuff[1] / CUFF.wrist[1], slant = cuff[2] / (CUFF.bottom - CUFF.top)
    const shift = cuff[0] - wide * CUFF.wrist[0] - slant * CUFF.top
    place = ` transform="matrix(${wide.toFixed(4)} 0 ${slant.toFixed(4)} 1 ${f(shift)} 0)"`
  }
  const Y = (x: number, y: number) => y + 16 * (1 - ((x - 515) / 175) ** 2) * 0.5
  const hl = (y: number, w: number) => P(`M${W0} ${y} Q515 ${y + 16} ${W1} ${y}`, w)
  hl(1330, 5.5); hl(1341, 2.6)
  {
    let d = ''
    for (let x = W0; x < W1; x += 22) d += `M${x} ${f(Y(x, 1341))} L${x + 22} ${f(Y(x + 22, 1377))} M${x + 22} ${f(Y(x + 22, 1341))} L${x} ${f(Y(x, 1377))} `
    P(d, 2.6)
    for (let x = W0; x <= W1; x += 22) dot(x + 11, Y(x + 11, 1359), 3)
  }
  hl(1377, 2.6); hl(1388, 5.5)
  for (let x = W0 + 14; x < W1; x += 29) {
    petal(frame(x, Y(x, 1392), Math.PI / 2), 0, 46, 13, 4)
    petal(frame(x, Y(x, 1398), Math.PI / 2), 2, 30, 5, 2.6, true)
    dot(x + 14.5, Y(x, 1424), 4)
  }
  hl(1446, 5.5); hl(1457, 2.6)
  {
    let d = ''
    for (let x = W0; x < W1; x += 25) d += `M${x} ${f(Y(x, 1457))} q12.5 34 25 0 `
    P(d, 3.6)
    for (let x = W0; x < W1; x += 25) dot(x + 12.5, Y(x, 1486), 3.4)
  }
  for (let x = W0 + 14; x < W1; x += 29) { petal(frame(x, Y(x, 1326), -Math.PI / 2), 0, 40, 12, 3.8); dot(x, Y(x, 1276), 3.6) }
  place = ''
  for (let x = W0; x <= W1; x += 18) hold(x, 1330, 62)

  phase('Small flowers, curls and dots in the gaps')
  const inside = (x: number, y: number) => x > 318 && x < 752 && y > 800 && y < 1290 && !(x > 700 && y > 1180)
  for (const [r, kind] of [[30, 'c'], [23, 's'], [17, 'c'], [11, 't'], [7, 'd']] as [number, string][]) {
    for (let i = 0; i < 5000; i++) {
      const x = 300 + rnd() * 470, y = 790 + rnd() * 500
      if (!inside(x, y)) continue
      if (occ.some(q => Math.hypot(q[0] - x, q[1] - y) < q[2] + r * 1.12)) continue
      hold(x, y, r)
      if (kind === 'c') cluster(x, y, r)
      else if (kind === 's') curl(x, y, r * 0.72, rnd() * TAU)
      else if (kind === 't') for (let q = 0; q < 3; q++) dot(x + 6 * Math.cos((q * TAU) / 3), y + 6 * Math.sin((q * TAU) / 3), 3.1)
      else dot(x, y, 3.4)
    }
  }

  return { elements: out, handShapes: handShapes(hand), phases, name }
}
