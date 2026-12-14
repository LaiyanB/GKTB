import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DEMO_PROFILES,
  PROFILE_STORAGE_KEY,
  readStoredProfile,
  writeStoredProfile
} from '../src/utils/profileStorage.js'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'
import { matchesElectives } from '../src/utils/electives.js'
import { classifyRecord, DEFAULT_TARGET_YEAR, forecastRecord, pickSchoolRepresentative } from '../src/utils/predict.js'
import { candidateResult, scoreReference } from '../src/utils/scoreReference.js'

function createMemoryStorage() {
  const map = new Map()
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null },
    setItem(key, value) { map.set(key, String(value)) },
    removeItem(key) { map.delete(key) }
  }
}

test('考生档案可持久保存与恢复，并能清洗异常或超限数据', () => {
  const storage = createMemoryStorage()
  assert.deepEqual(readStoredProfile(storage), {
    subject: 'physics',
    electives: [],
    score: '',
    manualRank: null
  })

  const ok = writeStoredProfile(storage, {
    subject: 'history',
    electives: ['政治', '地理', '化学', '政治'],
    score: '575',
    manualRank: '18500'
  })
  assert.equal(ok, true)
  assert.ok(storage.getItem(PROFILE_STORAGE_KEY))
  assert.deepEqual(readStoredProfile(storage), {
    subject: 'history',
    electives: ['政治', '地理'],
    score: '575',
    manualRank: '18500'
  })

  // 损坏 JSON 与非法字段自动兜底
  storage.setItem(PROFILE_STORAGE_KEY, '{not-valid-json')
  assert.deepEqual(readStoredProfile(storage), {
    subject: 'physics',
    electives: [],
    score: '',
    manualRank: null
  })

  storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify({
    subject: 'unknown',
    electives: ['无效科目', '化学', '生物', '政治'],
    score: 612,
    manualRank: 12000
  }))
  assert.deepEqual(readStoredProfile(storage), {
    subject: 'physics',
    electives: ['化学', '生物'],
    score: '612',
    manualRank: '12000'
  })
})

test('示例试看态禁止覆盖已保存的真实考生档案', () => {
  const storage = createMemoryStorage()
  const saved = {
    subject: 'physics',
    electives: ['化学', '生物'],
    score: '605',
    manualRank: '21000'
  }
  assert.equal(writeStoredProfile(storage, saved), true)

  const demo = DEMO_PROFILES[1]
  const wrote = writeStoredProfile(storage, {
    subject: demo.subject,
    electives: demo.electives,
    score: '',
    manualRank: demo.manualRank
  }, { isDemo: true })

  assert.equal(wrote, false)
  assert.deepEqual(readStoredProfile(storage), saved)
})

test('三个一键试看示例在不依赖 2026 分段表的情况下均可直接生成真实冲稳保院校', () => {
  const segRecords = JSON.parse(readFileSync('public/data/score-segments.json', 'utf8')).records
  const admissionRows = JSON.parse(readFileSync('data/normalized/admissions.json', 'utf8')).records
  const adapted = adaptAdmissions(admissionRows).filter((item) => item.isCurrentActive !== false)

  assert.equal(DEMO_PROFILES.length, 3)

  for (const demo of DEMO_PROFILES) {
    const ref = scoreReference(segRecords, demo.subject, DEFAULT_TARGET_YEAR)
    const { rank } = candidateResult({ score: '', manualRank: demo.manualRank }, ref, 'ready')
    assert.equal(rank, Number(demo.manualRank), demo.id)

    const matched = adapted
      .filter((item) => item.subject === demo.subject)
      .filter((item) => matchesElectives(item.requirement, demo.electives))
      .filter((item) => !item.coop)
      .map((item) => ({ ...item, ...forecastRecord(item, DEFAULT_TARGET_YEAR) }))
      .map((item) => ({ ...item, ...classifyRecord(rank, item.predictedRank, ref.equivalentScore) }))

    const bySchool = new Map()
    for (const item of matched) {
      const key = item.displaySchool || item.school
      if (!bySchool.has(key)) bySchool.set(key, [])
      bySchool.get(key).push(item)
    }
    const reps = [...bySchool.values()].map(pickSchoolRepresentative).filter(Boolean)
    const chong = reps.filter((r) => r.level === '冲').length
    const wen = reps.filter((r) => r.level === '稳').length
    const bao = reps.filter((r) => r.level === '保').length

    assert.ok(chong > 0, `${demo.id} 应有冲刺院校`)
    assert.ok(wen > 0, `${demo.id} 应有稳妥院校`)
    assert.ok(bao > 0, `${demo.id} 应有保底院校`)
  }
})
