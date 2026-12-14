import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'
import { formatElectiveRequirement, matchesElectives } from '../src/utils/electives.js'
import { forecastRecord } from '../src/utils/predict.js'
import { filterDetailMajors, resolveMajorRowStatus, sortDetailMajors } from '../src/utils/detailMajors.js'

test('formatElectiveRequirement 提取精简选科要求文案', () => {
  assert.equal(formatElectiveRequirement('首选物理，再选不限'), '再选不限')
  assert.equal(formatElectiveRequirement('首选物理，再选化学'), '再选化学')
  assert.equal(formatElectiveRequirement('首选物理，再选化学/生物(2选1)'), '再选化学/生物(2选1)')
  assert.equal(formatElectiveRequirement('首选历史，再选思想政治、地理(2科必选)'), '再选思想政治、地理(2科必选)')
  assert.equal(formatElectiveRequirement(''), '再选不限')
  assert.equal(formatElectiveRequirement(null), '再选不限')
})

test('sortDetailMajors 同科类下在招且符合选科排前，其余排后，组内按预测排位升序', () => {
  const input = [
    { id: 'h1', subject: 'history', isCurrentActive: true, electivesMatched: true, predictedRank: 500 },
    { id: 'p-old', subject: 'physics', isCurrentActive: false, electivesMatched: true, predictedRank: null },
    { id: 'p-mismatch', subject: 'physics', isCurrentActive: true, electivesMatched: false, predictedRank: 1000 },
    { id: 'p-ok-2', subject: 'physics', isCurrentActive: true, electivesMatched: true, predictedRank: 3200 },
    { id: 'p-ok-1', subject: 'physics', isCurrentActive: true, electivesMatched: true, predictedRank: 1800 },
    { id: 'p-mismatch-2', subject: 'physics', isCurrentActive: true, electivesMatched: false, predictedRank: 2500 }
  ]

  const sorted = sortDetailMajors(input)
  assert.deepEqual(
    sorted.map((m) => m.id),
    ['p-ok-1', 'p-ok-2', 'p-mismatch', 'p-mismatch-2', 'p-old', 'h1']
  )
})

test('filterDetailMajors 一键只看符合选科且在招专业', () => {
  const list = [
    { id: 'a', isCurrentActive: true, electivesMatched: true },
    { id: 'b', isCurrentActive: true, electivesMatched: false },
    { id: 'c', isCurrentActive: false, electivesMatched: true }
  ]
  assert.deepEqual(filterDetailMajors(list, false).map((m) => m.id), ['a', 'b', 'c'])
  assert.deepEqual(filterDetailMajors(list, true).map((m) => m.id), ['a'])
  assert.deepEqual(filterDetailMajors(list.slice(1), true), [])
})

test('resolveMajorRowStatus 准确区分仅历史、科类不符、选科不符、正常分档与未填排位', () => {
  const hist = resolveMajorRowStatus(
    { isCurrentActive: false, subject: 'physics', subjectMatched: true, electivesMatched: true, requirement: '首选物理，再选化学', level: null },
    { userSubject: 'physics', hasUserRank: true }
  )
  assert.equal(hist.kind, 'historical')
  assert.equal(hist.label, '仅历史')
  assert.equal(hist.muted, true)
  assert.equal(hist.canFavorite, false)

  const subjMismatch = resolveMajorRowStatus(
    { isCurrentActive: true, subject: 'history', subjectMatched: false, electivesMatched: true, requirement: '首选历史，再选不限', level: null },
    { userSubject: 'physics', hasUserRank: true }
  )
  assert.equal(subjMismatch.kind, 'subject-mismatch')
  assert.equal(subjMismatch.label, '科类不符')
  assert.equal(subjMismatch.muted, true)
  assert.equal(subjMismatch.canFavorite, false)

  const elecMismatch = resolveMajorRowStatus(
    { isCurrentActive: true, subject: 'physics', subjectMatched: true, electivesMatched: false, requirement: '首选物理，再选化学', level: null },
    { userSubject: 'physics', hasUserRank: true }
  )
  assert.equal(elecMismatch.kind, 'elective-mismatch')
  assert.equal(elecMismatch.label, '选科不符')
  assert.equal(elecMismatch.reason, '需：再选化学')
  assert.equal(elecMismatch.requirementLabel, '要求：再选化学')
  assert.equal(elecMismatch.muted, true)
  assert.equal(elecMismatch.canFavorite, false)

  const tiered = resolveMajorRowStatus(
    { isCurrentActive: true, subject: 'physics', subjectMatched: true, electivesMatched: true, requirement: '首选物理，再选不限', level: '稳' },
    { userSubject: 'physics', hasUserRank: true }
  )
  assert.equal(tiered.kind, 'level')
  assert.equal(tiered.label, '稳')
  assert.equal(tiered.requirementLabel, '再选不限')
  assert.equal(tiered.muted, false)
  assert.equal(tiered.canFavorite, true)

  const noRank = resolveMajorRowStatus(
    { isCurrentActive: true, subject: 'physics', subjectMatched: true, electivesMatched: true, requirement: '首选物理，再选不限', level: null },
    { userSubject: 'physics', hasUserRank: false }
  )
  assert.equal(noRank.kind, 'unranked')
  assert.equal(noRank.label, '填排位后分档')
  assert.equal(noRank.canFavorite, true)

  const unrankedWithRank = resolveMajorRowStatus(
    { isCurrentActive: true, subject: 'physics', subjectMatched: true, electivesMatched: true, requirement: '首选物理，再选不限', level: null },
    { userSubject: 'physics', hasUserRank: true }
  )
  assert.equal(unrankedWithRank.kind, 'unranked')
  assert.equal(unrankedWithRank.label, '未分档')
  assert.equal(unrankedWithRank.canFavorite, true)
})

test('真实数据中物理+政地可识别必选化学冲突并置后，补全字段与收藏结构一致', () => {
  const rows = JSON.parse(readFileSync('data/normalized/admissions.json', 'utf8')).records
  const items = adaptAdmissions(rows)
  const schoolRecords = items.filter((r) => (r.displaySchool || r.school) === '中山大学' && r.subject === 'physics')
  assert.ok(schoolRecords.length > 0)

  const userElectives = ['政治', '地理']
  const mapped = sortDetailMajors(
    schoolRecords.map((r) => {
      const f = forecastRecord(r, 2026)
      return {
        id: r.id,
        school: r.school,
        displaySchool: r.displaySchool || r.school,
        city: r.city || '',
        is985: Boolean(r.is985),
        is211: Boolean(r.is211),
        isDoubleFirstClass: Boolean(r.isDoubleFirstClass),
        dataYears: f.dataYears,
        note: r.note || '',
        isCurrentActive: r.isCurrentActive,
        subject: r.subject,
        subjectMatched: true,
        electivesMatched: matchesElectives(r.requirement, userElectives),
        group: r.group,
        requirement: r.requirement || '',
        major: r.major,
        ranks: { ...(r.ranks || {}) },
        predictedRank: f.predictedRank,
        level: null
      }
    })
  )

  const eligible = mapped.filter((m) => m.isCurrentActive && m.electivesMatched)
  const mismatched = mapped.filter((m) => m.isCurrentActive && !m.electivesMatched)
  assert.ok(eligible.length > 0, '中山大学物理类应存在政地可报专业')
  assert.ok(mismatched.length > 0, '中山大学物理类应存在必选化学等不符专业')

  const firstMismatchIdx = mapped.findIndex((m) => !(m.isCurrentActive && m.electivesMatched))
  assert.equal(firstMismatchIdx, eligible.length, '符合选科的在招专业应全部排在前面')

  const sample = eligible[0]
  assert.equal(sample.school, '中山大学')
  assert.equal(sample.is985, true)
  assert.equal(sample.is211, true)
  assert.equal(sample.isDoubleFirstClass, true)
  assert.ok(Array.isArray(sample.dataYears) && sample.dataYears.length > 0)
  assert.ok(sample.major && sample.group)
  assert.equal(filterDetailMajors(mapped, true).length, eligible.length)
})
