import { useEffect, useMemo, useRef, useState } from 'react'
import { BackendError, createPuzzle } from '../backend'
import { buildDesign, cleanName, MAX_NAME, TEMPLATE_HAND_LENGTH, type Design } from '../mehndi/engine'
import { fitHand, IDENTITY, TEMPLATE_FIT, type Fit } from '../mehndi/fit'
import { detectHand, loadDetector } from '../mehndi/detect'
import { longLink, shortLink, type Puzzle } from '../mehndi/share'
import { downloadPng, printStencil } from '../mehndi/output'
import { go } from '../route'
import { DesignSvg, STEP_MS, type Photo } from './DesignSvg'

/** Shows the drawing phases as captions while the draw-order animation runs. */
function usePhaseCaption(design: Design, play: number) {
  const [caption, setCaption] = useState<string | null>(null)
  useEffect(() => {
    if (!play) { setCaption(null); return }
    const timers = design.phases.map(([label, at], i) =>
      setTimeout(() => setCaption(`Step ${i + 1} of ${design.phases.length}: ${label}`), at * STEP_MS))
    timers.push(setTimeout(() => setCaption(null), design.elements.length * STEP_MS + 900))
    return () => timers.forEach(clearTimeout)
  }, [design, play])
  return caption
}

async function shrinkPhoto(file: File, maxPx = 1400) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const s = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * s)
    c.height = Math.round(img.naturalHeight * s)
    c.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0, c.width, c.height)
    return c
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** `start`: a saved design to open again. It has a hand shape but no photo. */
export function Maker({ start, signedIn }: { start: Puzzle | null; signedIn: boolean }) {
  const drawn: Fit = start ? { hand: start.hand, A: IDENTITY, mirrored: false, handLength: TEMPLATE_HAND_LENGTH } : TEMPLATE_FIT
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [fit, setFit] = useState<Fit>(drawn)
  const [name, setName] = useState(start?.name ?? 'MEERA')
  const [seed, setSeed] = useState(start?.seed ?? 7)
  const [decoys, setDecoys] = useState(start?.decoys ?? false)
  const [reveal, setReveal] = useState(false)
  const [play, setPlay] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [photoNote, setPhotoNote] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [handCm, setHandCm] = useState(18)
  const [mirror, setMirror] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const clean = cleanName(name)
  const design = useMemo(
    () => buildDesign(fit.hand, { name: clean || 'NAAM', seed, decoys, mirrored: fit.mirrored }),
    [fit, clean, seed, decoys],
  )
  const caption = usePhaseCaption(design, play)
  useEffect(() => { setLink(null); setCode(null); setNote(null) }, [design])

  async function onFile(file: File | undefined) {
    if (!file) return
    setPhotoNote(null)
    try {
      setBusy('Reading your photo…')
      const canvas = await shrinkPhoto(file)
      setBusy('Finding your hand… The first time, this fetches a small hand model.')
      const lm = await detectHand(canvas)
      if (!lm) {
        setPhotoNote('No hand found. Try again with your palm facing the camera, fingers spread, in good light, on a plain background.')
        return
      }
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      setPhoto({ url: canvas.toDataURL('image/jpeg', 0.9), w: canvas.width, h: canvas.height })
      setFit(fitHand(lm, canvas.width, canvas.height, pixels))
      setReveal(false)
    } catch (e) {
      console.error(e)
      setPhotoNote('Something went wrong while reading the photo. Please try another one.')
    } finally {
      setBusy(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const puzzle = (): Puzzle => ({ name: clean, seed, decoys, hand: fit.hand })
  /** Stores the design once; sharing and saving the same design give the same link. */
  async function store() {
    if (code) return code
    const c = await createPuzzle(puzzle())
    setCode(c)
    return c
  }

  async function share() {
    setBusy('Making your link…')
    let url: string, fallback = false
    try {
      url = shortLink(await store())
    } catch {
      url = longLink(puzzle())
      fallback = true
    }
    setBusy(null)
    setLink(url)
    const tail = fallback ? ' It works, but it can’t count who finds the name: the server isn’t answering right now.' : ' Open it yourself later to see how many people found the name.'
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: 'Chhupa Naam', text: 'I hid a name in this mehndi. Can you find it?', url })
        setNote('Shared.' + tail)
        return
      } catch { /* closed or refused: copy instead */ }
    }
    try {
      await navigator.clipboard.writeText(url)
      setNote('Link copied. Paste it to a friend.' + tail)
    } catch {
      setNote('Copy the link above and send it to a friend.' + tail)
    }
  }

  async function save() {
    setBusy('Saving…')
    try {
      await store()
      setNote('Saved to My designs.')
    } catch (e) {
      setNote(e instanceof BackendError ? e.message : 'That didn’t work. Please try again.')
    }
    setBusy(null)
  }

  return (
    <main className="maker">
      <section className="controls">
        <div className="card">
          <h2><span>1</span> Your hand</h2>
          <p className="hint">A photo of your palm, fingers spread. It stays on this device.</p>
          <div className="row">
            <button className="primary" onClick={() => fileRef.current?.click()} onMouseEnter={() => loadDetector().catch(() => {})} disabled={!!busy}>
              {photo ? 'Use another photo' : 'Upload or take a photo'}
            </button>
            {photo && <button onClick={() => { setPhoto(null); setFit(TEMPLATE_FIT) }}>Use the drawn hand</button>}
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => onFile(e.target.files?.[0])} />
          <div aria-live="polite">
            {busy && <p className="note">{busy}</p>}
            {photoNote && <p className="note warn">{photoNote}</p>}
          </div>
        </div>

        <div className="card">
          <h2><span>2</span> The name to hide</h2>
          <input
            className="name"
            value={name}
            maxLength={MAX_NAME + 4}
            onChange={e => setName(e.target.value)}
            placeholder="A name, in English letters"
            aria-label="Name to hide"
            autoComplete="off"
          />
          <p className="hint">{clean.length ? `${clean.length} of ${MAX_NAME} letters: ${clean}` : 'Type a name, A to Z.'}</p>
          <label className="check">
            <input type="checkbox" checked={decoys} onChange={e => setDecoys(e.target.checked)} />
            Tricky: put random letters in the other petals
          </label>
          <div className="row">
            <button onClick={() => setSeed(s => (s * 48271 + 11) % 2147483647)}>New pattern</button>
            <button onClick={() => setReveal(r => !r)}>{reveal ? 'Hide the name' : 'Show the name'}</button>
          </div>
        </div>

        <div className="card">
          <h2><span>3</span> Use it</h2>
          <div className="row">
            <button onClick={() => { setReveal(false); setPlay(p => p + 1) }}>Watch it drawn, step by step</button>
            <button onClick={() => svgRef.current && downloadPng(svgRef.current, `chhupa-naam-${clean.toLowerCase() || 'mehndi'}.png`)}>Download picture</button>
          </div>
          <div className="row print">
            <label>Hand length <input type="number" min={12} max={25} step={0.5} value={handCm} onChange={e => setHandCm(+e.target.value)} /> cm</label>
            <label className="check"><input type="checkbox" checked={mirror} onChange={e => setMirror(e.target.checked)} /> Mirror for transfer</label>
            <button onClick={() => printStencil(design, fit, handCm, mirror)}>Print life-size</button>
          </div>
          <p className="hint">Hand length: from the crease at your wrist to the tip of your middle finger.</p>
          <button className="primary wide" onClick={share} disabled={!clean || !!busy}>Send as a “find the name” puzzle</button>
          {link && <input className="link" readOnly value={link} onFocus={e => e.target.select()} aria-label="Puzzle link" />}
          <div className="row">
            {signedIn
              ? <button onClick={save} disabled={!clean || !!busy}>Save to My designs</button>
              : <button onClick={() => go('/designs')}>Sign in to keep your designs</button>}
          </div>
          <div aria-live="polite">{note && <p className="note">{note}</p>}</div>
        </div>
      </section>

      <section className="stage">
        <DesignSvg design={design} fit={fit} photo={photo} reveal={reveal} play={play} svgRef={svgRef} />
        {caption && <div className="caption">{caption}</div>}
      </section>
    </main>
  )
}
