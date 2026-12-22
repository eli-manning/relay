// The interviewer's behaviour follows the conversation.
import { Convo } from '../src/convo.js'
import assert from 'node:assert'
let t = 0; const log = []; const c = new Convo({ onState: s => log.push(s), onNod: () => log.push('nod'), now: () => t })
c.voice(true); c.voice(false); assert.deepEqual(log.splice(0), ['speaking', 'listening'])
t = 10000; c.you('so if I understand this right,', false); assert.deepEqual(log.splice(0), ['nod'])           // clause end
t = 11000; c.you('so if I understand this right, we want the longest window without repeats.', false); assert.deepEqual(log.splice(0), [])   // not twice in a row
t = 12000; c.you('So if I understand this right, we want the longest window without repeats.', true); c.tick(); assert.equal(c.state, 'listening')
t = 12500; c.tick(); assert.equal(c.state, 'thinking')
c.you('Oh and', false); assert.equal(c.state, 'listening'); c.tick(); assert.equal(c.state, 'listening')      // you kept going
c.you('Oh and is it sorted?', true); t = 13500; c.tick(); assert.equal(c.state, 'thinking'); c.voice(true); assert.equal(c.state, 'speaking')
c.you('echo of the interviewer', true); c.voice(false); t = 20000; c.tick(); assert.equal(c.state, 'listening')
c.you('done', true); t = 40000; c.tick(); assert.equal(c.state, 'listening')                                      // no answer: stop thinking
console.log('CONVO PASS')
