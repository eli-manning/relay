// Tells a lower voice from a higher one, so the interviewer on screen can match the voice app.
// Measures the pitch of voiced 40 ms pieces and waits for enough of them before answering.
const LOW = 145, HIGH = 180   // Hz. In between it stays unsure and says nothing.

export function pitchOf(x, rate) {
  let e = 0; for (const v of x) e += v * v
  if (e / x.length < .0004) return 0
  const lo = Math.floor(rate / 320), hi = Math.floor(rate / 70); let best = 0, at = 0
  const score = lag => { let s = 0, a = 0, b = 0; for (let i = 0; i + lag < x.length; i++) { s += x[i] * x[i + lag]; a += x[i] ** 2; b += x[i + lag] ** 2 } return s / Math.sqrt(a * b || 1) }
  const all = []; for (let lag = lo; lag <= hi; lag++) { const s = score(lag); all.push(s); if (s > best) { best = s; at = lag } }
  if (best < .75) return 0
  // The first peak nearly as good as the best one is the real pitch, not a multiple of it.
  for (let i = 1; i < all.length - 1; i++) if (all[i] > best * .92 && all[i] >= all[i - 1] && all[i] >= all[i + 1]) { at = lo + i; break }
  return rate / at
}

export class VoicePitch {
  constructor(onKnown) { this.onKnown = onKnown; this.left = new Float32Array(0); this.found = [] }
  add(pcm, rate) {
    if (this.done) return
    const step = Math.max(1, Math.round(rate / 12000)), r = rate / step, small = new Float32Array(Math.floor(pcm.length / step))
    for (let i = 0; i < small.length; i++) { let s = 0; for (let k = 0; k < step; k++) s += pcm[i * step + k]; small[i] = s / step }
    const x = new Float32Array(this.left.length + small.length); x.set(this.left); x.set(small, this.left.length)
    const n = Math.round(r * .04); let i = 0
    for (; i + n <= x.length; i += n) { const p = pitchOf(x.subarray(i, i + n), r); if (p) this.found.push(p) }
    this.left = x.slice(i)
    if (this.found.length < 60) return   // about two and a half seconds of voiced sound; the first words are often pitched higher
    const mid = [...this.found].sort((a, b) => a - b)[this.found.length >> 1]
    if (mid < LOW || mid > HIGH) { this.done = true; this.onKnown(mid < LOW ? 'm' : 'f', mid) } else if (this.found.length > 200) this.done = true
  }
}
