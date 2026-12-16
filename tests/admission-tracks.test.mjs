import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'
import { resolveAdmissionUnit } from '../src/utils/admissionUnits.js'
import { forecastRecord, pickSchoolRepresentative } from '../src/utils/predict.js'

const rows = JSON.parse(readFileSync('data/normalized/admissions.json')).records
const items = adaptAdmissions(rows)
const current = items.filter(r => r.isCurrentActive && r.subject === 'physics')

test('方向随文字而非排位变化，换组、同位次、新设方向均不串线', () => {
  assert.equal(rows.length, 68014)
  assert.equal(new Set(items.map(r => r.id)).size, items.length)
  for (const [school, label, latest, previous] of [
    ['上海政法学院', '创新班', 26329, 25782],
    ['上海政法学院', '试点班', 29394, 23747],
    ['上海政法学院', '民商法', 36096, 28645],
    ['上海政法学院', '刑事司法', 43715, 28645],
    ['上海政法学院', '体育法', 44722, undefined],
    ['西南政法大学', '法学-英语', 10939, 10462],
    ['西南政法大学', '法学-国际经济与贸易', 13157, 8537],
    ['西南政法大学', '法学-法语', 24887, 16015],
    ['广东医科大学', '临床医学东莞校区', 45901, 43608],
    ['广东医科大学', '临床医学湛江校区', 58648, 50228]
  ]) {
    const item = current.find(r => r.school === school && r.ranks[2024] === latest && (r.major + r.campus).includes(label))
    assert.ok(item, label)
    assert.equal(item.ranks[2023], previous, label)
  }
  const software = current.filter(r => r.displaySchool === '电子科技大学（沙河校区）' && r.ranks[2024] === 5716)
  assert.equal(new Set(software.map(r => r.major)).size, 2)
  const nursing = current.filter(r => r.school === '广东医科大学' && r.major === '护理学')
  assert.equal(nursing.length, 2)
  assert.deepEqual(nursing.map(r => r.ranks[2023]), [112735, 112735])
  assert.equal(nursing.find(r => r.campus === '东莞校区').ranks[2022], 121608)
})

test('同组同分同位次不同方向全部保留，身份不明的历史不得复用', () => {
  const base = { ...rows[0], major: '法学', major_code: '0301', year: 2024 }
  const a = { ...base, id: 2, major: '法学（培养民商法人才；住宿费：待定）' }
  const b = { ...base, id: 3, major: '法学（培养经济法人才；住宿费：待定）' }
  const old = { ...base, year: 2023 }
  for (const sample of [[a, b, old], [old, b, a]]) {
    const tracks = adaptAdmissions(sample)
    assert.equal(tracks.length, 3)
    assert.equal(tracks.filter(t => t.isCurrentActive).length, 2)
    assert.ok(tracks.every(t => Object.keys(t.ranks).length === 1))
  }
  const ambiguous = adaptAdmissions([old, base, { ...base, id: 4, min_rank: 120 }])
  assert.equal(ambiguous.filter(t => t.ranks[2023]).length, 1)
  assert.ok(ambiguous.every(t => Object.keys(t.ranks).length === 1))
})

test('招生单位独立于办学地点，与汇总索引一致，旧字段也能修正', () => {
  const summary = JSON.parse(readFileSync('public/data/school-summary.json')).records
  for (const [school, expected] of [
    ['北京交通大学（威海校区）', 24], ['西南大学（荣昌校区）', 46], ['电子科技大学（沙河校区）', 20]
  ]) {
    const samples = rows.filter(r => resolveAdmissionUnit(r).display_school === school)
    assert.equal(samples.length, expected)
    assert.ok(summary.find(s => s.school === school)?.subjects.physics[2024])
  }
  assert.ok(rows.every(r => !/学年|学期|办学|阶段|大一大二|后3年/.test(resolveAdmissionUnit(r).campus)))
  const base = { school: '电子科技大学', major: '集成电路设计与集成系统', campus: '清水河校区' }
  assert.equal(resolveAdmissionUnit({ ...base, year: 2023 }).branch_campus, '沙河校区')
  assert.equal(resolveAdmissionUnit({ ...base, year: 2024 }).branch_campus, '')
  const hainan = current.find(r => r.school === base.school && r.ranks[2024] === 12232)
  assert.equal(hainan.branchCampus, '沙河校区')
  assert.equal(hainan.campus, '海南校区')
  assert.equal(hainan.city, '陵水')
  assert.equal(resolveAdmissionUnit({ school: '某大学', campus: '第一学年沙河校区' }).branch_campus, '')
})

test('仅历史记录可查历年位次，但不预测、不作为院校代表', () => {
  const historical = items.filter(r => !r.isCurrentActive)
  assert.ok(historical.length > 0)
  assert.ok(historical.every(r => r.ranks[r.latestYear] && !forecastRecord(r).hasPrediction))
  assert.equal(pickSchoolRepresentative([{ ...historical[0], predictedRank: 100 }]), null)
})
