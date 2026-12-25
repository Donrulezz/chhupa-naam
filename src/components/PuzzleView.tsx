import { useEffect, useMemo, useState } from 'react'
import { BackendError, guessName, madeHere, openPuzzle, revealName, type Counts, type OpenPuzzle } from '../backend'
import { buildDesign, cleanName, petalRing, TEMPLATE_HAND_LENGTH, type Hand, type Ring } from '../mehndi/engine'
import { IDENTITY, type Fit } from '../mehndi/fit'
import type { Puzzle } from '../mehndi/share'
import { DesignSvg } from './DesignSvg'

export function duration(s: number) {
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`
  return s < 86400 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} days`
}

export function CountLine({ c }: { c: Counts }) {
  if (!c.opens) return <p className="counts">Nobody has opened it yet.</p>
  return (
    <p className="counts">
      <b>{c.opens}</b> opened it · <b>{c.solves}</b> found the name
      {c.best_seconds !== null && <> · fastest <b>{duration(c.best_seconds)}</b></>}
    </p>
  )
}

/** A /p/<code> link: the backend checks each guess and keeps the counts. */
export function ShortLinkPuzzle({ code, onMakeOwn }: { code: string; onMakeOwn: () => void }) {
  const [p, setP] = useState<OpenPuzzle | null | undefined>()
  const [failed, setFailed] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  const mine = madeHere(code)

  useEffect(() => {
    let live = true
    setFailed(null)
    openPuzzle(code).then(
      r => { if (live) setP(r) },
      e => { if (live) setFailed(e instanceof BackendError ? e.message : 'This puzzle can’t be opened right now.') },
    )
    return () => { live = false }
  }, [code, round])

  if (failed) return (
    <div className="card narrow">
      <h2>One moment</h2>
      <p>{failed}</p>
      <button className="primary" onClick={() => setRound(r => r + 1)}>Try again</button>
    </div>
  )
  if (p === undefined) return <p className="hint" aria-live="polite">Opening the puzzle…</p>
  if (p === null) return (
    <div className="card narrow">
      <h2>No puzzle here</h2>
      <p>This puzzle was deleted, or the link lost a letter on the way. Ask for it again, or make your own.</p>
      <button className="primary" onClick={onMakeOwn}>Make one</button>
    </div>
  )
  return (
    <Game
      hand={p.hand} seed={p.seed} decoys={p.decoys} ring={p.ring} counts={p} mine={mine}
      start={{ state: p.state, name: p.name, tries: p.tries }}
      guess={async g => {
        const r = await guessName(code, g)
        if (!r) throw new BackendError('This puzzle was deleted.')
        return r
      }}
      giveUp={() => revealName(code)}
      onMakeOwn={onMakeOwn}
    />
  )
}

/** A self-contained #p= link: it works with no backend at all, and counts nothing. */
export function LongLinkPuzzle({ p, onMakeOwn }: { p: Puzzle; onMakeOwn: () => void }) {
  return (
    <Game
      hand={p.hand} seed={p.seed} decoys={p.decoys} ring={petalRing(p.name, p.seed, p.decoys)}
      guess={async g => ({ correct: cleanName(g) === p.name, name: cleanName(g) === p.name ? p.name : null, seconds: null })}
      giveUp={async () => p.name}
      onMakeOwn={onMakeOwn}
    />
  )
}

interface GameProps {
  hand: Hand
  seed: number
  decoys: boolean
  ring: Ring
  counts?: Counts
  /** The name, when this browser made the puzzle. */
  mine?: string
  start?: { state: 'open' | 'solved' | 'shown'; name: string | null; tries: number }
  guess: (g: string) => Promise<{ correct: boolean; name: string | null; seconds: number | null } & Partial<Counts>>
  giveUp: () => Promise<string | null>
  onMakeOwn: () => void
}

function Game({ hand, seed, decoys, ring, counts: counts0, mine, start, guess: ask, giveUp, onMakeOwn }: GameProps) {
  const [name, setName] = useState<string | null>(start?.name ?? null)
  const [state, setState] = useState<'open' | 'wrong' | 'solved' | 'shown'>(start?.state ?? 'open')
  const [tries, setTries] = useState(start?.tries ?? 0)
  const [counts, setCounts] = useState(counts0)
  const [seconds, setSeconds] = useState<number | null>(null)
  const [guess, setGuess] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const known = name ?? (show ? mine : null) ?? ''
  const fit: Fit = { hand, A: IDENTITY, mirrored: false, handLength: TEMPLATE_HAND_LENGTH }
  const design = useMemo(() => buildDesign(hand, { name: known, seed, decoys, ring }), [hand, known, seed, decoys, ring])

  async function attempt(run: () => Promise<void>) {
    setBusy(true)
    setProblem(null)
    try { await run() } catch (e) { setProblem(e instanceof BackendError ? e.message : 'That didn’t work. Please try again.') }
    setBusy(false)
  }
  const check = () => attempt(async () => {
    if (!cleanName(guess)) return
    const r = await ask(guess)
    setTries(t => t + 1)
    if (r.opens !== undefined) setCounts({ opens: r.opens, solves: r.solves ?? 0, best_seconds: r.best_seconds ?? null })
    if (r.correct) { setName(r.name); setSeconds(r.seconds); setState('solved') } else setState('wrong')
  })
  const showMe = () => attempt(async () => {
    const n = await giveUp()
    if (n) { setName(n); setState('shown') }
  })

  return (
    <main className="maker puzzle">
      <section className="controls">
        {mine ? (
          <div className="card">
            <h2>You hid {mine} here</h2>
            {counts && <CountLine c={counts} />}
            <p className="hint">Your own visits aren’t counted. Reload this page to see new finds.</p>
            <button onClick={() => setShow(s => !s)}>{show ? 'Hide the name' : 'Show where it is'}</button>
          </div>
        ) : (
          <div className="card">
            <h2>Find the hidden name</h2>
            <p>Someone hid a name with <b>{ring.letters} letters</b> in this mehndi. {decoys ? 'Careful: some petals hold letters that are not part of it.' : 'Look closely at the petals.'}</p>
            <div aria-live="polite">
              {state === 'solved' && <p className="note good">Yes! The name is <b>{name}</b>. {tries > 0 && <>Found in {tries} {tries === 1 ? 'try' : 'tries'}{seconds !== null && <>, {duration(seconds)}</>}.</>}</p>}
              {state === 'shown' && <p className="note">The name was <b>{name}</b>.</p>}
              {state === 'wrong' && <p className="note warn">Not quite. Look again.</p>}
              {problem && <p className="note warn">{problem}</p>}
            </div>
            {(state === 'open' || state === 'wrong') && (
              <>
                <form className="row" onSubmit={e => { e.preventDefault(); check() }}>
                  <input className="name" value={guess} onChange={e => { setGuess(e.target.value); setState('open') }} placeholder="Your guess" aria-label="Your guess" autoComplete="off" />
                  <button className="primary" disabled={busy}>Check</button>
                </form>
                {tries >= 2 && <button onClick={showMe} disabled={busy}>Show me</button>}
              </>
            )}
            {counts && (counts.solves > 0 || state === 'solved') && <CountLine c={counts} />}
          </div>
        )}
        <div className="card">
          <h2>Make your own</h2>
          <p>Fit a design to your own hand and hide any name in it.</p>
          <button className="primary" onClick={onMakeOwn}>Start</button>
        </div>
      </section>
      <section className="stage">
        <DesignSvg design={design} fit={fit} reveal={known !== ''} />
      </section>
    </main>
  )
}
