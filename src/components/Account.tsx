import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { BackendError, currentUser, deleteDesign, myDesigns, resetPassword, sendReset, signIn, signOut, signUp, type SavedDesign, type User } from '../backend'
import { buildDesign, TEMPLATE_HAND_LENGTH } from '../mehndi/engine'
import { IDENTITY, type Fit } from '../mehndi/fit'
import { shortLink, type Puzzle } from '../mehndi/share'
import { go } from '../route'
import { DesignSvg } from './DesignSvg'
import { CountLine } from './PuzzleView'

const say = (e: unknown) => (e instanceof BackendError ? e.message : 'That didn’t work. Please try again.')

interface Props {
  resetToken: string | null
  onUser: (u: User | null) => void
  onEdit: (p: Puzzle) => void
}

export function Account({ resetToken, onUser, onEdit }: Props) {
  const [user, setUser] = useState<User | null | undefined>()
  const [failed, setFailed] = useState<string | null>(null)
  const change = (u: User | null) => { setUser(u); onUser(u) }

  useEffect(() => {
    if (resetToken) return
    currentUser().then(change, e => setFailed(say(e)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetToken])

  if (resetToken) return <NewPassword token={resetToken} />
  if (failed) return <div className="card narrow"><h2>One moment</h2><p>{failed}</p></div>
  if (user === undefined) return <p className="hint" aria-live="polite">Checking sign-in…</p>
  return user ? <Designs user={user} onSignOut={() => change(null)} onEdit={onEdit} /> : <SignIn onUser={change} />
}

function SignIn({ onUser }: { onUser: (u: User | null) => void }) {
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setNote(null)
    try {
      if (mode === 'forgot') {
        await sendReset(email)
        setNote({ text: 'If that email has an account, a reset link is on its way.', bad: false })
      } else onUser(await (mode === 'in' ? signIn : signUp)(email, password))
    } catch (err) { setNote({ text: say(err), bad: true }) }
    setBusy(false)
  }
  const turn = (m: typeof mode) => { setMode(m); setNote(null) }

  return (
    <form className="card narrow" onSubmit={submit}>
      <h2>{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create an account' : 'Reset your password'}</h2>
      <p className="hint">You only need this to keep designs and see who found the name on any device. Making and sending puzzles works without it.</p>
      <label className="field">Email
        <input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
      </label>
      {mode !== 'forgot' && (
        <label className="field">Password
          <input type="password" required minLength={mode === 'up' ? 8 : 1} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} />
        </label>
      )}
      <button className="primary wide" disabled={busy}>{busy ? 'One moment…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Email me a link'}</button>
      <div aria-live="polite">{note && <p className={`note ${note.bad ? 'warn' : 'good'}`}>{note.text}</p>}</div>
      <div className="row links">
        {mode !== 'in' && <button type="button" onClick={() => turn('in')}>I have an account</button>}
        {mode !== 'up' && <button type="button" onClick={() => turn('up')}>Create an account</button>}
        {mode === 'in' && <button type="button" onClick={() => turn('forgot')}>Forgot password</button>}
      </div>
    </form>
  )
}

function NewPassword({ token }: { token: string }) {
  const [password, setPassword] = useState('')
  const [state, setState] = useState<'ask' | 'busy' | 'done'>('ask')
  const [problem, setProblem] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setState('busy')
    setProblem(null)
    try { await resetPassword(token, password); setState('done') } catch (err) { setProblem(say(err)); setState('ask') }
  }
  if (state === 'done') return (
    <div className="card narrow">
      <h2>Password changed</h2>
      <button className="primary" onClick={() => go('/designs')}>Sign in</button>
    </div>
  )
  return (
    <form className="card narrow" onSubmit={submit}>
      <h2>Choose a new password</h2>
      <label className="field">New password
        <input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
      </label>
      <button className="primary wide" disabled={state === 'busy'}>Save</button>
      {problem && <p className="note warn">{problem}</p>}
    </form>
  )
}

function Designs({ user, onSignOut, onEdit }: { user: User; onSignOut: () => void; onEdit: (p: Puzzle) => void }) {
  const [list, setList] = useState<SavedDesign[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => { myDesigns().then(setList, e => setProblem(say(e))) }, [])

  return (
    <main>
      <div className="row between">
        <p className="hint">Signed in{user.email ? ` as ${user.email}` : ''}.</p>
        <button onClick={async () => { await signOut().catch(() => {}); onSignOut() }}>Sign out</button>
      </div>
      {problem && <p className="note warn">{problem}</p>}
      {!list && !problem && <p className="hint">Loading your designs…</p>}
      {list?.length === 0 && (
        <div className="card narrow">
          <h2>Nothing saved yet</h2>
          <p>Designs you save or send while signed in show up here, with how many people found the name.</p>
          <button className="primary" onClick={() => go('/')}>Make one</button>
        </div>
      )}
      <div className="designs">
        {list?.map(d => (
          <SavedCard key={d.code} d={d} onEdit={onEdit} onDeleted={() => setList(l => l!.filter(x => x.code !== d.code))} onProblem={setProblem} />
        ))}
      </div>
    </main>
  )
}

function SavedCard({ d, onEdit, onDeleted, onProblem }: { d: SavedDesign; onEdit: (p: Puzzle) => void; onDeleted: () => void; onProblem: (s: string | null) => void }) {
  const [sure, setSure] = useState(false)
  const [copied, setCopied] = useState(false)
  const { hand, name, seed, decoys } = d.puzzle
  const design = useMemo(() => buildDesign(hand, { name, seed, decoys }), [hand, name, seed, decoys])
  const fit: Fit = { hand, A: IDENTITY, mirrored: false, handLength: TEMPLATE_HAND_LENGTH }

  async function remove() {
    if (!sure) { setSure(true); return }
    onProblem(null)
    try { await deleteDesign(d.code); onDeleted() } catch (e) { onProblem(say(e)); setSure(false) }
  }
  return (
    <article className="card">
      <DesignSvg design={design} fit={fit} />
      <h2>{name}</h2>
      <CountLine c={d} />
      <div className="row">
        <button className="primary" onClick={() => onEdit(d.puzzle)}>Open</button>
        <button onClick={() => navigator.clipboard.writeText(shortLink(d.code)).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy link'}</button>
        <button onClick={remove} onBlur={() => setSure(false)}>{sure ? 'Delete for good?' : 'Delete'}</button>
      </div>
    </article>
  )
}
