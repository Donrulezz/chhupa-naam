// Finds the 21 hand landmarks in the browser with MediaPipe. Nothing is uploaded:
// the model file is fetched once, and the photo is only read locally.
import type { HandLandmarker } from '@mediapipe/tasks-vision'
import type { Landmark } from './fit'

const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
let ready: Promise<HandLandmarker> | null = null

export function loadDetector() {
  ready ??= (async () => {
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision')
    const files = await FilesetResolver.forVisionTasks(`${location.origin}/mediapipe`)
    return HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numHands: 1,
      minHandDetectionConfidence: 0.35,
    })
  })()
  ready.catch(() => { ready = null })
  return ready
}

export async function detectHand(img: HTMLCanvasElement | HTMLImageElement): Promise<Landmark[] | null> {
  const detector = await loadDetector()
  return detector.detect(img).landmarks[0] ?? null
}
