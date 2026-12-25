// Serve MediaPipe's WebAssembly from this app instead of a CDN, so no third-party script runs.
import fs from 'node:fs'
const from = 'node_modules/@mediapipe/tasks-vision/wasm', to = 'public/mediapipe'
fs.mkdirSync(to, { recursive: true })
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) fs.copyFileSync(`${from}/${f}`, `${to}/${f}`)
console.log('copied MediaPipe wasm to', to)
