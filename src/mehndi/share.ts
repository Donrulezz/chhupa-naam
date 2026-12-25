// Two ways to send a puzzle:
//  * a short link, /p/k7m2qx9d: the puzzle lives in the backend, which checks guesses and counts finds;
//  * a self-contained link, #p=...: everything travels in the part of the link that browsers never send
//    to a server. The app falls back to it whenever the backend can't be reached.
// Neither holds a photo: a hand is 20 joint positions and 20 finger widths, as whole numbers.

import { FINGER_KEYS, PETALS, cleanName, type Hand, type Pt, type Wrist } from './engine'

export interface Puzzle {
  name: string
  seed: number
  decoys: boolean
  hand: Hand
}

/** A hand as it is stored and sent. */
export interface PackedHand { j: number[]; r: number[]; w?: number[] }

export function packHand(hand: Hand): PackedHand {
  return {
    j: FINGER_KEYS.flatMap(k => hand.j[k].flatMap(q => q.map(Math.round))),
    r: FINGER_KEYS.flatMap(k => hand.r[k].map(Math.round)),
    ...(hand.wrist && { w: hand.wrist.map(Math.round) }),
  }
}

const numbers = (a: unknown, n: number, lo: number, hi: number): a is number[] =>
  Array.isArray(a) && a.length === n && a.every(x => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi)

/** Reads a hand that came from a link or the backend: anything but plain numbers in range is refused. */
export function unpackHand(d: unknown): Hand | null {
  const { j: pts, r: radii, w } = (d ?? {}) as Partial<PackedHand>
  if (!numbers(pts, 40, -3000, 5000) || !numbers(radii, 20, 1, 400)) return null
  const j = {} as Hand['j'], r = {} as Hand['r']
  FINGER_KEYS.forEach((k, i) => {
    j[k] = [0, 1, 2, 3].map(q => [pts[i * 8 + q * 2], pts[i * 8 + q * 2 + 1]] as Pt)
    r[k] = radii.slice(i * 4, i * 4 + 4)
  })
  return numbers(w, 3, -400, 1200) && w[1] >= 60 ? { j, r, wrist: w as unknown as Wrist } : { j, r }
}

export const isSeed = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 2147483647
export const isPetals = (x: unknown): x is string => typeof x === 'string' && x.length === PETALS && /^[A-Z.]+$/.test(x)

// ---- self-contained links: the name is lightly scrambled so it can't be read off the link at a glance

const key = (seed: number, i: number) => ((seed * 31 + i * 17 + 7) % 23) + 1
const shift = (s: string, seed: number, dir: 1 | -1) =>
  [...s].map((c, i) => String.fromCharCode(65 + ((c.charCodeAt(0) - 65 + dir * key(seed, i) + 52) % 26))).join('')

const b64 = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64 = (s: string) => atob(s.replace(/-/g, '+').replace(/_/g, '/'))

export function encodePuzzle(p: Puzzle): string {
  return b64(JSON.stringify({ v: 1, n: shift(cleanName(p.name), p.seed, 1), s: p.seed, d: p.decoys ? 1 : 0, ...packHand(p.hand) }))
}

export function decodePuzzle(s: string): Puzzle | null {
  try {
    const d = JSON.parse(unb64(s))
    const hand = unpackHand(d)
    if (d.v !== 1 || !hand || !isSeed(d.s) || typeof d.n !== 'string') return null
    const name = cleanName(shift(d.n, d.s, -1))
    return name ? { name, seed: d.s, decoys: !!d.d, hand } : null
  } catch {
    return null
  }
}

export const longLink = (p: Puzzle) => `${location.origin}/#p=${encodePuzzle(p)}`
export const shortLink = (code: string) => `${location.origin}/p/${code}`
