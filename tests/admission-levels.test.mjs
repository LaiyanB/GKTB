import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'
import {
  JUNIOR_COLLEGE_MISSING_MESSAGE,
  countAdmissionBatches,
  countAdmissionLevels,
  levelOfBatch,
  matchesAdmissionBatch,
  matchesAdmissionLevel,
  missingAdmissionDataMessage
} from '../src/utils/admissionLevels.js'

const rows = JSON.parse(readFileSync('data/normalized/admissions.json')).records
const active = adaptAdmissions(rows).filter((item) => item.isCurrentActive)

test('学历层次由批次推导，本科提前批归本科，专科批归专科', () => {
  assert.equal(levelOfBatch('本科批'), '本科')
  assert.equal(levelOfBatch('本科提前批'), '本科')
  assert.equal(levelOfBatch('专科批'), '专科')
  assert.equal(levelOfBatch(''), '')
  assert.deepEqual(countAdmissionLevels(active), { 本科: 19338, 专科: 0 })
  assert.equal(countAdmissionBatches(active)['本科批'], 18099)
  assert.equal(countAdmissionBatches(active)['本科提前批'], 1239)
})

test('本科提前批进入当前有效池，学历层次和批次筛选都能命中', () => {
  const early = active.filter((item) => item.batch === '本科提前批')
  assert.equal(early.length, 1239)
  assert.ok(early.every((item) => item.latestYear === 2022))
  assert.equal(active.filter((item) => matchesAdmissionLevel(item, '专科')).length, 0)
  assert.equal(active.filter((item) => matchesAdmissionBatch(item, '本科提前批')).length, 1239)
  assert.equal(active.filter((item) => matchesAdmissionLevel(item, '本科') && matchesAdmissionBatch(item, '本科批')).length, 18099)
})

test('专科数据尚未导入时给出明确提示，不静默返回空', () => {
  const notice = missingAdmissionDataMessage({
    level: '专科',
    levelCounts: countAdmissionLevels(active),
    batchCounts: countAdmissionBatches(active)
  })
  assert.equal(notice, JUNIOR_COLLEGE_MISSING_MESSAGE)
  assert.match(notice, /专科/)
  assert.match(notice, /尚未导入/)
  assert.equal(missingAdmissionDataMessage({ level: '本科', levelCounts: countAdmissionLevels(active) }), '')
  assert.match(missingAdmissionDataMessage({
    level: '不限',
    batch: '专科批',
    batchCounts: countAdmissionBatches(active)
  }), /尚未导入/)
})
