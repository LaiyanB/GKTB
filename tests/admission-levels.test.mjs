import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'
import {
  BATCH_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  educationLevelOfBatch,
  formatAdmissionLevel,
  matchesBatch,
  matchesEducationLevel,
  missingFilterNotice,
  summarizeAdmissionCoverage
} from '../src/utils/admissionLevels.js'

const rows = JSON.parse(readFileSync('data/normalized/admissions.json', 'utf8')).records
const records = adaptAdmissions(rows)

test('批次名推导学历层次', () => {
  assert.equal(educationLevelOfBatch('本科批'), '本科')
  assert.equal(educationLevelOfBatch('本科提前批'), '本科')
  assert.equal(educationLevelOfBatch('提前批本科'), '本科')
  assert.equal(educationLevelOfBatch('专科批'), '专科')
  assert.equal(educationLevelOfBatch('提前批专科'), '专科')
  assert.equal(educationLevelOfBatch(''), '')
})

test('学历层次与录取批次筛选按批次字段生效', () => {
  const undergraduate = { batch: '本科批' }
  const junior = { batch: '专科批' }
  assert.equal(matchesEducationLevel(undergraduate, '本科'), true)
  assert.equal(matchesEducationLevel(undergraduate, '专科'), false)
  assert.equal(matchesEducationLevel(undergraduate, '不限'), true)
  assert.equal(matchesBatch(undergraduate, '本科批'), true)
  assert.equal(matchesBatch(undergraduate, '专科批'), false)
  assert.equal(matchesBatch(undergraduate, '不限'), true)
  assert.equal(matchesEducationLevel(junior, '专科'), true)
  assert.ok(EDUCATION_LEVEL_OPTIONS.includes('专科'))
  assert.ok(BATCH_OPTIONS.includes('本科提前批'))
})

test('当前数据池只覆盖本科批时，选专科/提前批给出明确尚未导入提示而非静默返回空', () => {
  const coverage = summarizeAdmissionCoverage(records)
  assert.deepEqual(coverage.levels, ['本科'])
  assert.deepEqual(coverage.batches, ['本科批'])
  assert.equal(missingFilterNotice({ educationLevel: '本科', batch: '本科批', coverage }), '')

  const levelNotice = missingFilterNotice({ educationLevel: '专科', batch: '不限', coverage })
  assert.match(levelNotice, /尚未导入/)
  assert.match(levelNotice, /专科/)
  assert.match(levelNotice, /本科/)

  const batchNotice = missingFilterNotice({ educationLevel: '不限', batch: '本科提前批', coverage })
  assert.match(batchNotice, /尚未导入/)
  assert.match(batchNotice, /本科提前批/)

  assert.equal(records.filter((record) => matchesEducationLevel(record, '专科')).length, 0)
  assert.ok(records.filter((record) => matchesEducationLevel(record, '本科')).length > 0)
  assert.equal(formatAdmissionLevel({ batch: '本科批' }), '本科 · 本科批')
})
