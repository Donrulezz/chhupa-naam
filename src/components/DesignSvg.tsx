import { useId, useMemo, type CSSProperties, type Ref } from 'react'
import { handBox, type Design } from '../mehndi/engine'
import { photoCrop, matrix, type Fit } from '../mehndi/fit'

export interface Photo { url: string; w: number; h: number }

/** Delay between two strokes in the draw-order animation. */
export const STEP_MS = 16

// Kept inside the SVG so a downloaded picture looks the same as the screen.
const CSS = `
.mehndi .s{fill:none;stroke:var(--henna);stroke-linecap:round;stroke-linejoin:round}
.mehndi .f{fill:var(--henna);stroke:var(--henna);stroke-linejoin:round}
.mehndi .d{fill:var(--henna)}
.mehndi .ink{mix-blend-mode:multiply}
.mehndi.reveal .n{stroke:#0f8a63;stroke-width:8px}
.mehndi.play .s{stroke-dasharray:1;stroke-dashoffset:1;animation:mh-draw .45s ease-out forwards;animation-delay:calc(var(--i) * ${STEP_MS}ms)}
.mehndi.play .f,.mehndi.play .d{opacity:0;animation:mh-fade .3s forwards;animation-delay:calc(var(--i) * ${STEP_MS}ms)}
@keyframes mh-draw{to{stroke-dashoffset:0}}
@keyframes mh-fade{to{opacity:1}}
`

interface Props {
  design: Design
  fit: Fit
  photo?: Photo | null
  reveal?: boolean
  /** 0 = still picture; any other number replays the drawing from the start */
  play?: number
  svgRef?: Ref<SVGSVGElement>
}

export function DesignSvg({ design, fit, photo, reveal = false, play = 0, svgRef }: Props) {
  const clipId = 'hand' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const inner = useMemo(
    () => (play ? design.elements.map((e, i) => e.replace(/^<(\w+) /, `<$1 style="--i:${i}" `)) : design.elements).join(''),
    [design, play],
  )
  const box = handBox(fit.hand)
  const viewBox = (photo ? photoCrop(fit, photo.w, photo.h) : box).join(' ')
  const shapes = design.handShapes.map((d, i) => <path key={i} d={d} />)

  return (
    <svg
      key={play}
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      className={`mehndi${reveal ? ' reveal' : ''}${play ? ' play' : ''}`}
      style={{ '--henna': photo ? '#4e1806' : '#5b1d0c' } as CSSProperties}
      role="img"
      aria-label={reveal ? `Mehndi design with the name ${design.name} highlighted` : 'Mehndi design with a hidden name'}
    >
      <style>{CSS}</style>
      {photo ? (
        <image href={photo.url} width={photo.w} height={photo.h} />
      ) : (
        <rect x={box[0]} y={box[1]} width={box[2]} height={box[3]} fill="#f7efe4" />
      )}
      <g transform={matrix(fit.A)}>
        <clipPath id={clipId}>{shapes}</clipPath>
        {!photo && (
          <>
            <g fill="#e2b48f" stroke="#b98560" strokeWidth={7}>{shapes}</g>
            <g fill="#e2b48f">{shapes}</g>
          </>
        )}
        <g
          clipPath={`url(#${clipId})`}
          className={photo ? 'ink' : undefined}
          opacity={photo ? 0.9 : 1}
          dangerouslySetInnerHTML={{ __html: inner }}
        />
      </g>
    </svg>
  )
}
