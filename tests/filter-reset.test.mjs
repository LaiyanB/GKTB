import test from 'node:test'
import assert from 'node:assert/strict'
import { clearCandidateInfo, PREFERENCE_FILTER_DEFAULTS, resetPreferenceFilters } from '../src/utils/filterScope.js'

// 复现 #33：物化生 558/72000、东莞+计算机
function physicsCase() {
  return {
    subject: 'physics',
    electives: ['化学', '生物'],
    score: '558',
    manualRank: '72000',
    city: '东莞',
    major: '计算机',
    publicOnly: true,
    noCoop: false,
    only985: true,
    only211: true,
    onlyDoubleFirstClass: true
  }
}

// 复现 #33：史政地 478/65000、佛山+学前教育
function historyCase() {
  return {
    subject: 'history',
    electives: ['政治', '地理'],
    score: '478',
    manualRank: '65000',
    city: '佛山',
    major: '学前教育',
    publicOnly: true,
    noCoop: false,
    only985: true,
    only211: true,
    onlyDoubleFirstClass: true
  }
}

test('物理类：快捷筛选重置只清偏好筛选，再选科目 2/2 与分数位次完整保留', () => {
  const before = physicsCase()
  const after = resetPreferenceFilters(before)

  // 硬资格（首选科类、再选科目、分数、位次）一项都不能动
  assert.equal(after.subject, 'physics')
  assert.deepEqual(after.electives, ['化学', '生物'])
  assert.equal(after.score, '558')
  assert.equal(after.manualRank, '72000')

  // 偏好筛选回到默认
  assert.equal(after.city, '不限')
  assert.equal(after.major, '')
  assert.equal(after.publicOnly, false)
  assert.equal(after.noCoop, false)
  assert.equal(after.only985, false)
  assert.equal(after.only211, false)
  assert.equal(after.onlyDoubleFirstClass, false)
  assert.equal(after.admissionLevel, '本科')
  assert.equal(after.admissionBatch, '本科批')
  assert.equal(after.tuitionCap, '')

  // 原状态不被修改
  assert.equal(before.city, '东莞')
  assert.deepEqual(before.electives, ['化学', '生物'])
})

test('历史类：快捷筛选重置只清偏好筛选，再选科目 2/2 与分数位次完整保留', () => {
  const before = historyCase()
  const after = resetPreferenceFilters(before)

  assert.equal(after.subject, 'history')
  assert.deepEqual(after.electives, ['政治', '地理'])
  assert.equal(after.score, '478')
  assert.equal(after.manualRank, '65000')

  assert.equal(after.city, '不限')
  assert.equal(after.major, '')
  assert.equal(after.publicOnly, false)
  assert.equal(after.noCoop, false)
  assert.equal(after.only985, false)
  assert.equal(after.only211, false)
  assert.equal(after.onlyDoubleFirstClass, false)
  assert.equal(after.admissionLevel, '本科')
  assert.equal(after.admissionBatch, '本科批')
  assert.equal(after.tuitionCap, '')
})

test('清空考生信息是独立入口：清空首选科类、再选科目、分数和位次，不动偏好筛选', () => {
  const before = physicsCase()
  const after = clearCandidateInfo(before)

  assert.equal(after.subject, 'physics')
  assert.deepEqual(after.electives, [])
  assert.equal(after.score, '')
  assert.equal(after.manualRank, null)

  assert.equal(after.city, '东莞')
  assert.equal(after.major, '计算机')
  assert.equal(after.publicOnly, true)
  assert.equal(after.noCoop, false)
})

test('偏好筛选默认值与重置结果一致', () => {
  assert.deepEqual(
    { ...PREFERENCE_FILTER_DEFAULTS },
    {
      city: '不限',
      major: '',
      publicOnly: false,
      noCoop: false,
      only985: false,
      only211: false,
      onlyDoubleFirstClass: false,
      admissionLevel: '本科',
      admissionBatch: '本科批',
      tuitionCap: ''
    }
  )
})
