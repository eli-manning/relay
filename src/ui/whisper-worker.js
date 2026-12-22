// On-device speech-to-text with Whisper (transformers.js + ONNX Runtime Web).
// Used on Windows, Linux and in browsers; the Mac app uses Apple's recognizer instead.
// The model is fetched once through Relay's local server (/models) and cached on disk.
import { pipeline, env } from '@huggingface/transformers'

const ORIGIN = self.location.origin
env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = '/models/'   // relative: transformers.js only checks which files exist for non-URL paths
env.useBrowserCache = false
env.backends.onnx.wasm.wasmPaths = ORIGIN + '/ort/'
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1

const MODEL = 'onnx-community/whisper-base.en'
let asr = null, loading = null

async function load(prefer) {
  if (asr) return asr
  loading ||= (async () => {
    const files = {}
    const progress = p => {
      if (p.status === 'progress' && p.total) { files[p.file] = [p.loaded, p.total]; const all = Object.values(files); postMessage({ type: 'progress', loaded: all.reduce((a, x) => a + x[0], 0), total: all.reduce((a, x) => a + x[1], 0) }) }
    }
    const dtype = { encoder_model: 'q8', decoder_model_merged: 'q8' }
    let device = 'wasm'
    // A pretend graphics card (drawn by the processor) is far slower than using the processor directly.
    const software = a => a.isFallbackAdapter || a.info?.isFallbackAdapter || /swiftshader|llvmpipe|software|basic render/i.test(`${a.info?.vendor} ${a.info?.architecture} ${a.info?.device} ${a.info?.description}`)
    if (prefer !== 'wasm' && navigator.gpu) try { const a = await navigator.gpu.requestAdapter(); if (a && !software(a)) device = 'webgpu' } catch { }
    try { asr = await pipeline('automatic-speech-recognition', MODEL, { dtype: device === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q8' } : dtype, device, progress_callback: progress }) }
    catch (e) { if (device === 'wasm') throw e; device = 'wasm'; asr = await pipeline('automatic-speech-recognition', MODEL, { dtype, device, progress_callback: progress }) }
    postMessage({ type: 'ready', device })
    return asr
  })()
  try { return await loading } catch (e) { loading = null; throw e }
}

// Whisper invents these on noise and silence.
const JUNK = /^\s*(\[.*?\]|\(.*?\)|thanks? (you )?(for watching|so much)?\.?|you\.?|bye\.?|\.+)\s*$/i

onmessage = async ({ data }) => {
  if (data.type === 'load') { try { await load(data.device) } catch (e) { postMessage({ type: 'error', message: String(e.message || e) }) } return }
  if (data.type !== 'run') return
  try {
    const model = await load()
    const out = await model(data.audio, { chunk_length_s: 30 })
    let text = (out.text || '').replace(/\[BLANK_AUDIO\]|\[.*?\]|\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim()
    if (JUNK.test(text) && data.seconds < 2.5) text = ''
    postMessage({ type: 'text', id: data.id, text })
  } catch (e) { postMessage({ type: 'text', id: data.id, text: '', error: String(e.message || e) }) }
}
