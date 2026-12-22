// The four stages of an application. Each has one color, always shown beside its name.
import { h } from './core.js'
export const STAGES = [
  { id: 'applied', label: 'Applied' },
  { id: 'interviewing', label: 'Interviewing' },
  { id: 'offer', label: 'Offer' },
  { id: 'rejected', label: 'Rejected' },
]
const ORDER = ['applied', 'interviewing', 'offer']
// Older, finer stages fold into these.
const ALIAS = { saved: 'applied', 'recruiter screen': 'interviewing', 'technical screen': 'interviewing', onsite: 'interviewing', screen: 'interviewing', phone: 'interviewing', tech: 'interviewing', oa: 'interviewing', final: 'interviewing', withdrawn: 'rejected', closed: 'rejected' }
export const normalizeStage = s => { const k = String(s || 'applied').toLowerCase().trim(); return ALIAS[k] || (STAGES.some(x => x.id === k) ? k : 'applied') }
export const stageMeta = s => STAGES.find(x => x.id === normalizeStage(s)) || STAGES[0]
export const nextStageOf = s => { const i = ORDER.indexOf(normalizeStage(s)); return i >= 0 && i < ORDER.length - 1 ? ORDER[i + 1] : null }
export const stageTag = s => h('span.stg', { style: { '--c': `var(--${normalizeStage(s)})` } }, stageMeta(s).label)
