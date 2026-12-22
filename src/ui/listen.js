// Live transcription for both sides of the interview, on this computer.
// "you" is the microphone; "them" is the interviewer audio Relay already follows for lip sync.
// Each side is cut into utterances at pauses and sent to Whisper in a worker.
// Emits the same events as the Mac app: { who, text, final, at, end } (ms since 1970).

const RATE = 16000
const FRAME = 320                      // 20 ms
const WORKLET = `registerProcessor('relay-tap', class extends AudioWorkletProcessor {
  process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true }
})`

class Lane {
  constructor(who, owner) { Object.assign(this, { who, owner }); this.reset(); this.floor = 0.004; this.carry = new Float32Array(0) }
  reset() { this.chunks = []; this.samples = 0; this.speaking = false; this.quiet = 0; this.began = 0; this.voiced = 0; this.pre = [] }
  push(block) {
    // Re-frame into 20 ms pieces.
    let buf = this.carry.length ? concat([this.carry, block]) : block, i = 0
    for (; i + FRAME <= buf.length; i += FRAME) this.frame(buf.subarray(i, i + FRAME))
    this.carry = buf.slice(i)
  }
  frame(f) {
    let e = 0; for (let i = 0; i < f.length; i++) e += f[i] * f[i]
    const rms = Math.sqrt(e / f.length), now = Date.now()
    if (this.who === 'them' && rms > .006) this.owner.themLoudUntil = now + 350
    // Half-duplex: while the interviewer is audible the mic mostly hears the speakers.
    if (this.who === 'you' && now < this.owner.themLoudUntil) f = new Float32Array(f.length)
    const level = this.who === 'you' && now < this.owner.themLoudUntil ? 0 : rms
    const loud = level > Math.max(.008, this.floor * 3)
    if (!loud) this.floor = this.floor * .995 + Math.min(level, .05) * .005
    if (!this.speaking) {
      this.pre.push(f.slice()); if (this.pre.length > 15) this.pre.shift()
      if (loud) { this.speaking = true; this.began = now - this.pre.length * 20; this.chunks = [...this.pre]; this.samples = this.pre.length * FRAME; this.pre = []; this.quiet = 0; this.voiced = 1; this.lastInterim = now }
      return
    }
    this.chunks.push(f.slice()); this.samples += FRAME
    if (loud) { this.quiet = 0; this.voiced++ } else this.quiet++
    const seconds = this.samples / RATE
    if (this.quiet * 20 >= 1100 || seconds >= 24) return this.close(now)
    if (now - this.lastInterim > 2200 && seconds > 1.2) { this.lastInterim = now; this.owner.interim(this) }
  }
  close(now) {
    const voicedSec = this.voiced * .02
    if (voicedSec >= .25) this.owner.final(this, concat(this.chunks), this.began, now - this.quiet * 20)
    this.reset()
  }
}

function concat(list) { let n = 0; for (const a of list) n += a.length; const out = new Float32Array(n); let o = 0; for (const a of list) { out.set(a, o); o += a.length } return out }

export class Listener {
  constructor({ onText = () => { }, onState = () => { } } = {}) {
    Object.assign(this, { onText, onState })
    this.themLoudUntil = 0; this.running = false; this.lanes = {}; this.jobs = new Map(); this.busy = false; this.queue = []; this.seq = 0
  }
  worker() {
    if (this.w) return this.w
    this.w = new Worker('/js/whisper-worker.js', { type: 'module' })
    this.w.onmessage = ({ data }) => {
      if (globalThis.RELAY_DEBUG) console.log('listen', data.type, data.text ?? data.device ?? data.message ?? data.loaded ?? '', data.error || '')
      if (data.type === 'progress') this.onState('loading', Math.round(100 * data.loaded / Math.max(1, data.total)))
      else if (data.type === 'ready') { this.ready = true; this.onState(this.running ? 'on' : 'ready', data.device) }
      else if (data.type === 'error') { this.onState('error', 'Speech model failed to load: ' + data.message); this.stop() }
      else if (data.type === 'text') {
        const job = this.jobs.get(data.id); this.jobs.delete(data.id); this.busy = false
        const stale = job && !job.final && !(this.lanes[job.who]?.speaking && this.lanes[job.who].began === job.at)
        if (job && !stale && (data.text || job.final)) this.onText({ who: job.who, text: data.text, final: job.final, at: job.at, end: job.end })
        this.pump()
      }
    }
    return this.w
  }
  /** Start the microphone (and the interviewer's stream if there is one). */
  async start(themStream) {
    if (this.running) return
    this.onState('starting')
    try {
      this.worker().postMessage({ type: 'load', device: globalThis.RELAY_ASR_DEVICE })
      this.ctx = new AudioContext({ sampleRate: RATE })
      await this.ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })))
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
      this.attach('you', this.mic)
      if (themStream) this.attach('them', themStream)
      this.running = true
      this.onState(this.ready ? 'on' : 'loading', 0)
    } catch (e) {
      this.stop(true)
      this.onState('error', e.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it for Relay and try again.' : e.message)
    }
  }
  attach(who, stream) {
    if (!this.ctx || !stream?.getAudioTracks().length) return
    this.detach(who)
    const src = this.ctx.createMediaStreamSource(stream), node = new AudioWorkletNode(this.ctx, 'relay-tap')
    const lane = this.lanes[who] = new Lane(who, this)
    node.port.onmessage = e => lane.push(e.data)
    src.connect(node); lane.nodes = [src, node]
  }
  detach(who) { const l = this.lanes[who]; if (!l) return; if (l.speaking) l.close(Date.now()); l.nodes?.forEach(n => n.disconnect()); delete this.lanes[who] }
  /** Follow a new interviewer stream (after linking or relinking the voice). */
  setThem(stream) { if (!this.running) return; if (stream) this.attach('them', stream); else this.detach('them') }

  interim(lane) {
    if (this.busy || this.queue.length) return          // finals first
    this.send({ who: lane.who, final: false, at: lane.began, end: Date.now() }, concat(lane.chunks))
  }
  final(lane, audio, at, end) { this.send({ who: lane.who, final: true, at, end }, audio) }
  send(job, audio) {
    if (!job.final) this.queue = this.queue.filter(j => j.job.final || j.job.who !== job.who)
    this.queue.push({ job, audio }); this.pump()
  }
  pump() {
    if (this.busy || !this.queue.length || !this.w) return
    const { job, audio } = this.queue.shift(), id = ++this.seq
    this.jobs.set(id, job); this.busy = true
    if (globalThis.RELAY_DEBUG) console.log('listen send', job.who, job.final, (audio.length / RATE).toFixed(1) + 's')
    this.w.postMessage({ type: 'run', id, audio, seconds: audio.length / RATE }, [audio.buffer])
  }
  stop(quiet = false) {
    for (const who of Object.keys(this.lanes)) this.detach(who)
    this.mic?.getTracks().forEach(t => t.stop()); this.mic = null
    this.ctx?.close().catch(() => { }); this.ctx = null
    const was = this.running; this.running = false
    if (!quiet && was) this.onState('off')
  }
}
