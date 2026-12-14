import { ELECTIVE_OPTIONS } from './electives.js'

export const PROFILE_STORAGE_KEY = 'gd-admissions-profile-v1'

export const DEFAULT_PROFILE = Object.freeze({
  subject: 'physics',
  electives: [],
  score: '',
  manualRank: null
})

export const DEMO_PROFILES = Object.freeze([
  {
    id: 'physics-38000',
    label: '试看：物理 + 化生 · 38,000 名',
    desc: '查看深圳大学、广工等热门本科冲稳保梯队',
    subject: 'physics',
    electives: ['化学', '生物'],
    manualRank: '38000'
  },
  {
    id: 'history-20000',
    label: '试看：历史 + 政地 · 20,000 名',
    desc: '查看财经、法学与综合类历史科类匹配院校',
    subject: 'history',
    electives: ['政治', '地理'],
    manualRank: '20000'
  },
  {
    id: 'physics-5000',
    label: '试看：高分冲 985 · 物理 5,000 名',
    desc: '查看中山大学、华工等双一流与 985 梯度',
    subject: 'physics',
    electives: ['化学', '生物'],
    manualRank: '5000'
  }
])

export function sanitizeElectives(value) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const item of value) {
    if (ELECTIVE_OPTIONS.includes(item) && !out.includes(item)) {
      out.push(item)
      if (out.length === 2) break
    }
  }
  return out
}

export function sanitizeProfile(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PROFILE, electives: [] }
  }
  const subject = raw.subject === 'history' ? 'history' : 'physics'
  const electives = sanitizeElectives(raw.electives)
  const score = (typeof raw.score === 'string' || typeof raw.score === 'number')
    ? String(raw.score)
    : ''
  const manualRank = raw.manualRank == null
    ? null
    : (typeof raw.manualRank === 'string' || typeof raw.manualRank === 'number')
      ? String(raw.manualRank)
      : null
  return { subject, electives, score, manualRank }
}

export function readStoredProfile(storage) {
  if (!storage || typeof storage.getItem !== 'function') {
    return { ...DEFAULT_PROFILE, electives: [] }
  }
  try {
    const raw = storage.getItem(PROFILE_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_PROFILE, electives: [] }
    return sanitizeProfile(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_PROFILE, electives: [] }
  }
}

export function writeStoredProfile(storage, profile, options = {}) {
  if (options.isDemo) return false
  if (!storage || typeof storage.setItem !== 'function') return false
  try {
    const clean = sanitizeProfile(profile)
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(clean))
    return true
  } catch {
    return false
  }
}
