// Everything the app asks of its Amplify backend. Every function resolves to a plain result or throws
// BackendError with a sentence fit to show, so the screens never deal with status codes.
import type { createClient } from '@aws-amplifygen3/backend-client-js'
import { petalRing, type Hand, type Ring } from './mehndi/engine'
import { isPetals, isSeed, packHand, unpackHand, type Puzzle } from './mehndi/share'

const URL_ = import.meta.env.AMPLIFY_BACKEND_URL
const KEY = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY

export class BackendError extends Error {
  readonly code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.code = code
  }
}

type Client = ReturnType<typeof createClient>
let client: Promise<Client> | null = null
/** Loaded on first use, so the first screen doesn't wait for it. */
function backend(): Promise<Client> {
  if (!URL_ || !KEY) return Promise.reject(new BackendError('This copy of the app runs without its backend.'))
  client ??= import('@aws-amplifygen3/backend-client-js').then(m => m.createClient(URL_, KEY))
  client.catch(() => { client = null })
  return client
}

const OFFLINE = 'Can’t reach the server right now. Please try again in a moment.'

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await (await backend()).rpc(fn, args)
  if (error) {
    console.error(fn, error)
    throw new BackendError(OFFLINE, error.code)
  }
  return data as T
}

// ---- things this browser remembers

const read = <T,>(k: string, fallback: T): T => {
  try { return JSON.parse(localStorage.getItem(k) ?? '') as T } catch { return fallback }
}
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } }

/** A random id for this browser, so one person opening a link twice counts once. It says nothing about who they are. */
function visitor(): string {
  let id = read('cn:visitor', '')
  if (!/^[0-9a-f-]{36}$/.test(id)) write('cn:visitor', (id = crypto.randomUUID()))
  return id
}
const made = () => read<Record<string, string>>('cn:made', {})
/** The name, if this browser made the puzzle. */
export const madeHere = (code: string): string | undefined => made()[code]

// ---- puzzles

export interface Counts { opens: number; solves: number; best_seconds: number | null }
export interface OpenPuzzle extends Counts {
  code: string
  ring: Ring
  seed: number
  decoys: boolean
  hand: Hand
  tries: number
  state: 'open' | 'solved' | 'shown'
  /** Only once this visitor has found it, or gave up. */
  name: string | null
}
export interface GuessResult extends Counts { correct: boolean; name: string | null; tries: number | null; seconds: number | null }

export async function createPuzzle(p: Puzzle): Promise<string> {
  const code = await call<string>('create_puzzle', {
    p_name: p.name, p_petals: petalRing(p.name, p.seed, p.decoys).petals, p_seed: p.seed, p_decoys: p.decoys, p_hand: packHand(p.hand),
  })
  write('cn:made', { ...made(), [code]: p.name })
  return code
}

const visitorFor = (code: string) => (madeHere(code) ? null : visitor())

/** null: there is no puzzle with this code. */
export async function openPuzzle(code: string): Promise<OpenPuzzle | null> {
  const d = await call<Record<string, unknown> | null>('open_puzzle', { p_code: code, p_visitor: visitorFor(code) })
  const hand = unpackHand(d?.hand)
  if (!d || !hand || !isSeed(d.seed) || !isPetals(d.petals)) return null
  return {
    code, hand, seed: d.seed, decoys: !!d.decoys, ring: { petals: d.petals, letters: Number(d.letters) },
    opens: Number(d.opens), solves: Number(d.solves), best_seconds: d.best_seconds as number | null,
    tries: Number(d.tries), state: d.solved ? 'solved' : d.revealed ? 'shown' : 'open', name: d.name as string | null,
  }
}

export const guessName = (code: string, guess: string) =>
  call<GuessResult | null>('guess_name', { p_code: code, p_guess: guess, p_visitor: visitorFor(code) })

export const revealName = (code: string) => call<string | null>('reveal_name', { p_code: code, p_visitor: visitor() })

// ---- the signed-in user

export interface User { id: string; email?: string }

const AUTH_ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password don’t match.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'There is already an account with this email. Sign in instead.',
  PASSWORD_TOO_SHORT: 'Use at least 8 characters for the password.',
  PASSWORD_TOO_LONG: 'That password is too long.',
  INVALID_EMAIL: 'That doesn’t look like an email address.',
  INVALID_TOKEN: 'This reset link has expired. Ask for a new one.',
  over_request_rate_limit: 'Too many tries. Wait a minute, then try again.',
}
interface AuthError { code?: string; status?: number; message?: string }
function check(error: AuthError | null | undefined) {
  if (!error) return
  console.error('auth', error.code, error.status)
  throw new BackendError(AUTH_ERRORS[error.code ?? ''] ?? (error.status === 429 ? AUTH_ERRORS.over_request_rate_limit : OFFLINE), error.code)
}

/** A quick look that needs no request: has anyone signed in on this browser? */
export const maybeSignedIn = () => read('cn:signedin', false)

export async function currentUser(): Promise<User | null> {
  const { data } = await (await backend()).auth.getSession()
  const u = data?.session?.user
  write('cn:signedin', !!u)
  return u ? { id: u.id, email: u.email } : null
}
export async function signIn(email: string, password: string) {
  check((await (await backend()).auth.signIn.email({ email, password })).error)
  return currentUser()
}
export async function signUp(email: string, password: string) {
  check((await (await backend()).auth.signUp.email({ email, password, name: email.split('@')[0] })).error)
  return (await currentUser()) ?? signIn(email, password)
}
export async function signOut() {
  await (await backend()).auth.signOut()
  write('cn:signedin', false)
}
export async function sendReset(email: string) {
  check((await (await backend()).auth.requestPasswordReset({ email, redirectTo: `${location.origin}/reset` })).error)
}
export async function resetPassword(token: string, newPassword: string) {
  check((await (await backend()).auth.resetPassword({ token, newPassword })).error)
}

export interface SavedDesign extends Counts { code: string; puzzle: Puzzle; created: string }

/** The signed-in user's designs, newest first. Row level security returns nobody else's. */
export async function myDesigns(): Promise<SavedDesign[]> {
  const { data, error } = await (await backend())
    .from('puzzles').select('code, name, seed, decoys, hand, opens, solves, best_seconds, created_at')
    .order('created_at', { ascending: false }).limit(60)
  if (error) {
    console.error('myDesigns', error)
    throw new BackendError(OFFLINE, error.code)
  }
  return (data as Record<string, unknown>[]).flatMap(d => {
    const hand = unpackHand(d.hand)
    if (!hand || !isSeed(d.seed)) return []
    return [{
      code: String(d.code), created: String(d.created_at), opens: Number(d.opens), solves: Number(d.solves), best_seconds: d.best_seconds as number | null,
      puzzle: { name: String(d.name), seed: d.seed, decoys: !!d.decoys, hand },
    }]
  })
}

export async function deleteDesign(code: string) {
  const { data, error } = await (await backend()).from('puzzles').delete().eq('code', code).select('code')
  if (error || !data?.length) throw new BackendError(OFFLINE, error?.code)
}
