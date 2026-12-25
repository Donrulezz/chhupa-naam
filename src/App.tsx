import { lazy, Suspense, useEffect, useState } from 'react'
import { maybeSignedIn } from './backend'
import { Maker } from './components/Maker'
import { LongLinkPuzzle, ShortLinkPuzzle } from './components/PuzzleView'
import { decodePuzzle, type Puzzle } from './mehndi/share'
import { go, useRoute } from './route'

const Account = lazy(() => import('./components/Account').then(m => ({ default: m.Account })))

export default function App() {
  const route = useRoute()
  const [start, setStart] = useState<Puzzle | null>(null)
  const [signedIn, setSignedIn] = useState(maybeSignedIn)
  useEffect(() => { window.scrollTo(0, 0) }, [route.path, route.hash])

  const home = () => { setStart(null); go('/') }
  const code = route.path.match(/^\/p\/([a-z0-9]{4,16})\/?$/i)?.[1].toLowerCase()
  const long = route.hash.startsWith('#p=') ? decodePuzzle(route.hash.slice(3)) : null
  const lost = !code && !['/', '/designs', '/reset'].includes(route.path)

  return (
    <div className="page">
      <header>
        <a href="/" className="brand" onClick={e => { e.preventDefault(); home() }}>
          <span className="hi" lang="hi">छुपा नाम</span>
          <span className="en">Chhupa Naam</span>
        </a>
        <p className="tag">A mehndi design fitted to your own hand, with a name hidden in its petals.</p>
        <nav>
          <a href="/designs" onClick={e => { e.preventDefault(); go('/designs') }}>{signedIn ? 'My designs' : 'Sign in'}</a>
        </nav>
      </header>

      {code ? <ShortLinkPuzzle key={code} code={code} onMakeOwn={home} />
        : route.path === '/designs' || route.path === '/reset' ? (
          <Suspense fallback={<p className="hint">Loading…</p>}>
            <Account
              resetToken={route.path === '/reset' ? new URLSearchParams(route.search).get('token') : null}
              onUser={u => setSignedIn(!!u)}
              onEdit={p => { setStart(p); go('/') }}
            />
          </Suspense>
        ) : long ? <LongLinkPuzzle key={route.hash} p={long} onMakeOwn={home} />
        : (
          <>
            {(lost || route.hash.startsWith('#p=')) && <p className="note warn">This link looks broken. Ask for it again, or make your own below.</p>}
            <Maker key={start ? JSON.stringify(start) : 'new'} start={start} signedIn={signedIn} />
          </>
        )}

      <footer>
        Your photo never leaves this device: the hand is found in your browser. Links hold only the shape of the hand and the pattern.
      </footer>
    </div>
  )
}
