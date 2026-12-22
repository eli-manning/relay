// Turns what is happening in the conversation into what the interviewer does.
// Inputs: the interviewer's voice starting or stopping, and what you are saying (live transcript).
// Output: speaking | listening | thinking, plus nods at natural points.
const THINK_AFTER = 350, THINK_MAX = 9000, NOD_GAP = 5500

export class Convo {
  constructor({ onState = () => { }, onNod = () => { }, now = () => performance.now() } = {}) {
    Object.assign(this, { onState, onNod, now }); this.state = 'listening'; this.them = false; this.yourTurnEnded = 0; this.lastNod = -1e9; this.words = 0; this.nodWords = 0
  }
  set(s) { if (s !== this.state) { this.state = s; this.onState(s) } }
  /** The interviewer's voice started or stopped. */
  voice(on) { this.them = on; if (on) { this.yourTurnEnded = 0; this.words = this.nodWords = 0; this.set('speaking') } else if (this.state === 'speaking') this.set('listening') }
  /** You said something (partial or final text for the current sentence). */
  you(text, final) {
    if (this.them || !text?.trim()) return
    const n = text.trim().split(/\s+/).length
    this.set('listening')
    if (final) { this.yourTurnEnded = this.now(); this.words = 0; this.nodWords = 0; if (n > 5) this.nod(); return }
    this.yourTurnEnded = 0; this.words = n
    // A nod lands at the end of a clause, or every dozen or so words of a long answer.
    if (n - this.nodWords >= 14 || (n - this.nodWords >= 6 && /[,.?!]\s*$/.test(text))) { this.nodWords = n; this.nod() }
  }
  nod() { const t = this.now(); if (t - this.lastNod > NOD_GAP) { this.lastNod = t; this.onNod() } }
  /** Call often. You finished and the interviewer has not answered yet: they are thinking. */
  tick() {
    if (this.them || !this.yourTurnEnded) return
    const d = this.now() - this.yourTurnEnded
    if (d > THINK_MAX) { this.yourTurnEnded = 0; this.set('listening') } else if (d > THINK_AFTER) this.set('thinking')
  }
}
