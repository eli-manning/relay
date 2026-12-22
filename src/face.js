// Drives the interviewer's face from the voice app's audio.
// Audio arrives from the native process tap (or a tab share in a browser), goes through the
import { HeadAudioExtractor } from './avatarz/src/extract/headaudio'
import { createFrame } from './avatarz/src/types'
import { PEOPLE, personId, portraitURL } from './people.js'
import { graphicsCard } from './gpu.js'

export { PEOPLE }
const blank = createFrame()
export class Face {
  /** tap: the Mac app taps the voice app's audio natively. Otherwise audio comes from a capture stream. */
  constructor(stage, { onStatus = () => { }, onSpeaking = () => { }, onFrame = null, onStream = () => { }, onLook = null, mac = () => { }, tap = false } = {}) {
    Object.assign(this, { stage, onStatus, onSpeaking, onFrame, onStream, onLook, mac, tap })
    this.ctx = null; this.driver = null; this.input = null; this.linked = false; this.heard = false; this.speaking = false
    this.when = 0; this.hits = 0; this.last = performance.now(); this.preview = false; this.sentAt = 0
    const loop = t => { if (this.dead) return; requestAnimationFrame(loop); this.tick(t) }
    requestAnimationFrame(loop)
    // Keep animating when the window is hidden (rAF pauses) so linked audio is still processed.
    this.keepalive = setInterval(() => { if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => { }); if (performance.now() - this.last > 240 && this.ctx) this.tick(performance.now()) }, 100)
  }
  status(s, detail = '') { this.state = s; this.onStatus(s, detail) }

  /** Shows a person. One canvas and one renderer for the life of the face: switching only swaps the model,
   *  and the previous person stays up until the next is ready. While nobody is drawn yet, the stage shows a
   *  skeleton: the person's portrait, blurred, with a sheen (CSS: .stage.loading). */
  async setPerson(id) {
    const turn = this.turn = (this.turn || 0) + 1
    this.person = personId(id)
    const stage = this.stage
    stage.dataset.person = this.person
    stage.style.setProperty('--portrait', `url("${portraitURL(this.person)}")`)
    clearTimeout(this.slow)
    if (!this.shown) stage.classList.add('loading')
    else this.slow = setTimeout(() => stage.classList.add('loading'), 140)   // only when a switch is not instant
    try {
      if (!graphicsCard()) throw Error('no graphics card, so the picture stays')
      const rig = await (this.made ||= (async () => {
        const { Interviewer } = await import('./cast/rig.js')
        const canvas = document.createElement('canvas'); canvas.className = 'facecanvas'
        stage.replaceChildren(canvas)
        const r = new Interviewer(); r.mount(canvas); this.rig = r; return r
      })())
      if (this.dead) return
      await rig.setAvatar(this.person)
      if (this.dead || turn !== this.turn) return
      clearTimeout(this.slow); this.shown = true
      stage.classList.remove('loading', 'failed')
      rig.setState(this.speaking ? 'speaking' : this.mood || 'listening')
    } catch (err) {
      if (this.dead || turn !== this.turn || /replaced|closed/.test(err?.message)) return
      clearTimeout(this.slow); stage.classList.remove('loading'); stage.classList.add('failed')
      this.onLook?.('failed')
      console.warn('3D interviewer unavailable', err)
    }
  }
  /** Ready the other people in the background so picking one is instant. */
  preload(ids) { if (graphicsCard()) import('./cast/rig.js').then(({ preload }) => preload(ids)) }
  dropRigs() { clearTimeout(this.slow); this.rig?.dispose?.(); this.rig = null; this.made = null; this.shown = false }

  async startContext() {
    const ctx = this.ctx = new AudioContext()
    await ctx.resume()
    this.input = ctx.createGain()
    this.meter = ctx.createAnalyser(); this.meter.fftSize = 2048; this.input.connect(this.meter)
    try {
      const d = new HeadAudioExtractor({ workletUrl: '/avatar/headworklet.min.mjs', modelUrl: '/avatar/model-en-mixed.bin', openRate: 30, closeRate: 30, silenceMs: 160 })
      await d.start(this.input, ctx); if (this.ctx === ctx) this.driver = d; else d.stop()
    } catch {
      // Fallback: loudness only.
      const v = createFrame(), data = new Float32Array(2048), meter = this.meter
      this.driver = { stop() { }, read() { meter.getFloatTimeDomainData(data); let e = 0; for (const x of data) e += x * x; v.energy = Math.min(1, Math.sqrt(e / data.length) * 6); v.speaking = v.energy > .06; v.jawOpen = v.energy * .65; v.visemes[10] = v.jawOpen; return v } }
    }
    return ctx
  }

  /**
   * Follow the voice app.
   * Mac app: the native side taps the voice app's audio.
   * source 'capture': getDisplayMedia (the desktop app hands over its voice window or the system's sound;
   *   a browser asks you to pick the tab).
   * source 'monitor': Linux system sound through the PulseAudio / PipeWire "Monitor of …" input.
   */
  async link(provider, source = 'capture') {
    if (this.ctx) this.unlink(true)
    this.status('linking')
    try {
      const ctx = await this.startContext()
      if (this.dead || ctx !== this.ctx) return
      const mute = ctx.createGain(); mute.gain.value = 0; this.meter.connect(mute); mute.connect(ctx.destination)
      if (this.tap) { this.linked = true; this.mac('start', provider) }
      else {
        let cap
        if (source === 'monitor') {
          const probe = await navigator.mediaDevices.getUserMedia({ audio: true }); probe.getTracks().forEach(t => t.stop())
          const mon = (await navigator.mediaDevices.enumerateDevices()).find(d => d.kind === 'audioinput' && /monitor/i.test(d.label))
          if (!mon) throw Error('No “Monitor of …” audio input found. Install pipewire-pulse or pavucontrol, or use the voice in Relay’s window.')
          cap = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: mon.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
        } else {
          cap = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, selfBrowserSurface: 'exclude', systemAudio: 'exclude' })
          cap.getVideoTracks().forEach(t => t.stop())
        }
        const track = cap.getAudioTracks()[0]; if (!track) throw Error('Choose a tab and turn on “Share tab audio”.')
        ctx.createMediaStreamSource(cap).connect(this.input); this.stream = cap; this.linked = true
        track.onended = () => this.unlink()
        this.onStream(cap)
        this.status('linked')
      }
      clearTimeout(this.noAudio)
      this.noAudio = setTimeout(() => { if (this.linked && !this.heard) this.status('waiting') }, 9000)
    } catch (e) { this.unlink(true); this.status('failed', e.name === 'NotAllowedError' ? 'Sharing was cancelled.' : e.message) }
  }
  /** Returns a MediaStream of the interviewer's audio (used for local Whisper transcription on Mac). */
  audioStream() {
    if (this.stream) return this.stream
    if (!this.ctx || !this.input) return null
    if (!this.dest) { this.dest = this.ctx.createMediaStreamDestination(); this.input.connect(this.dest) }
    return this.dest.stream
  }
  unlink(quiet = false) {
    clearTimeout(this.noAudio)
    if (this.linked && this.tap) this.mac('stop')
    this.linked = false; this.heard = false; this.hits = 0; this.when = 0; this.preview = false; this.dest = null
    this.driver?.stop(); this.driver = null; this.input = null; this.meter = null
    if (this.stream) { this.stream.getTracks().forEach(t => t.stop()); this.stream = null; this.onStream(null) }
    this.ctx?.close().catch(() => { }); this.ctx = null
    if (!quiet) this.status('unlinked')
  }
  /** Messages from the native audio tap. */
  native(op, text) {
    if (!this.linked) return
    if (op === 'failed') { this.unlink(true); this.status('failed', text); return }
    if (op === 'linked') { if (!this.heard) this.status('linked'); return }
    if (op === 'silent') { if (!this.heard) this.status('silent'); return }
    if (op !== 'audio' || !this.input) return
    const split = text.indexOf('|'), rate = +text.slice(0, split)
    const raw = Uint8Array.from(atob(text.slice(split + 1)), c => c.charCodeAt(0)), pcm = new Float32Array(raw.buffer)
    let sum = 0; for (const x of pcm) sum += x * x
    if (sum / pcm.length > .0001 && !this.heard && ++this.hits >= 6) { this.heard = true; this.status('speech') }
    const ctx = this.ctx, buf = ctx.createBuffer(1, pcm.length, rate); buf.copyToChannel(pcm, 0)
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(this.input)
    if (this.when < ctx.currentTime || this.when > ctx.currentTime + .25) this.when = ctx.currentTime + .02
    src.start(this.when); this.when += buf.duration
  }
  /** Play a short local voice sample so you can see the lip sync. */
  async demo() {
    if (this.ctx) return
    try {
      this.preview = true
      const ctx = await this.startContext()   // silent on purpose: the real voice comes from the voice app
      const mute = ctx.createGain(); mute.gain.value = 0; this.input.connect(mute); mute.connect(ctx.destination)
      const male = PEOPLE.find(p => p[0] === this.person)?.[2] === 'm'
      const buf = await ctx.decodeAudioData(await (await fetch('/avatar/' + (male ? 'sample-m' : 'sample-f') + '.wav')).arrayBuffer())
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(this.input)
      src.onended = () => { if (this.ctx === ctx) { this.unlink(true); this.status('previewed') } }
      this.status('preview'); src.start()
    } catch (e) { this.unlink(true); this.status('failed', 'Preview failed: ' + e.message) }
  }
  dispose() { this.dead = true; clearInterval(this.keepalive); this.unlink(true); this.dropRigs() }
  /** What the interviewer is doing between sentences: 'listening' or 'thinking'. */
  setState(s) { this.mood = s === 'speaking' ? 'listening' : s; if (!this.speaking) this.rig?.setState(this.mood) }
  nod() { if (this.speaking) return; if (this.rig?.nod) this.rig.nod(); else this.rig?.life?.head.speechBeat?.(this.rig.life.t) }

  tick(t) {
    const v = this.driver?.read() || blank
    // Short gaps between words are still talking; without the hold the face flickers between states.
    const sound = v.speaking || v.energy > .12; if (sound) this.soundAt = t
    const talking = sound || (this.speaking && t - this.soundAt < 450)
    if (sound && this.driver && !this.preview && !this.heard && ++this.hits >= 6) { this.heard = true; this.status('speech') }
    if (talking !== this.speaking) { this.speaking = talking; this.rig?.setState(talking ? 'speaking' : (this.mood || 'listening')); this.onSpeaking(talking) }
    const dt = Math.min(.1, (t - this.last) / 1000); this.last = t
    this.rig?.frame(v, dt)
    // Mirror the face to other screens at ~20 fps.
    if (this.onFrame && t - this.sentAt > 50) { this.sentAt = t; this.onFrame({ v: Array.from(v.visemes, x => Math.round(x * 100) / 100), j: Math.round(v.jawOpen * 100) / 100, e: Math.round(v.energy * 100) / 100, s: v.speaking }) }
  }
}
