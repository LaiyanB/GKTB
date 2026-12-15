import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  parseTuition,
  formatTuitionRange,
  resolveTuition,
  normalizeTuitionCap,
  isTuitionWithinCap,
  isTuitionPending,
  summarizeTuition,
  TUITION_SOURCE
} from '../src/utils/tuition.js'

test('parseTuition 解析每学年学费与区间，未知值不当 0 元', () => {
  const single = parseTuition('5000元/学年')
  assert.equal(single.known, true)
  assert.equal(single.min, 5000)
  assert.equal(single.max, 5000)
  assert.equal(single.unit, '元/学年')

  const range = parseTuition('88000~95000元/学年')
  assert.equal(range.known, true)
  assert.equal(range.min, 88000)
  assert.equal(range.max, 95000)
  assert.equal(formatTuitionRange(range), '88000–95000 元/学年')

  assert.equal(parseTuition('5900.元/学年').min, 5900)
  assert.equal(parseTuition('免费').known, true)
  assert.equal(parseTuition('免费').min, 0)

  assert.equal(parseTuition('待定').known, false)
  assert.equal(parseTuition('').known, false)
  assert.equal(parseTuition('未知').known, false)
  assert.equal(formatTuitionRange(parseTuition('待定')), '待核实')
})

test('resolveTuition 取最新年度学费并带来源/年度/单位', () => {
  const item = { tuitions: { 2023: '5000元/学年', 2024: '6000元/学年' }, tuition: '6000元/学年' }
  const info = resolveTuition(item)
  assert.equal(info.known, true)
  assert.equal(info.year, 2024)
  assert.equal(info.unit, '元/学年')
  assert.equal(info.source, TUITION_SOURCE)
  assert.equal(info.label, '6000 元/学年')

  const unknown = resolveTuition({ tuitions: { 2024: '待定' } })
  assert.equal(unknown.known, false)
  assert.equal(unknown.label, '待核实')
})

test('学费上限筛选：已知且在预算内才计入，待核实不计为 0 元', () => {
  const cheap = { tuitions: { 2024: '5000元/学年' } }
  const expensive = { tuitions: { 2024: '88000~95000元/学年' } }
  const unknown = { tuitions: { 2024: '待定' } }
  const missing = { tuitions: {} }

  assert.equal(normalizeTuitionCap(''), null)
  assert.equal(normalizeTuitionCap('7000'), 7000)
  assert.equal(isTuitionWithinCap(cheap, ''), true)
  assert.equal(isTuitionWithinCap(cheap, 7000), true)
  assert.equal(isTuitionWithinCap(expensive, 7000), false)
  assert.equal(isTuitionWithinCap(unknown, 7000), false)
  assert.equal(isTuitionWithinCap(missing, 7000), false)

  assert.equal(isTuitionPending(unknown, 7000), true)
  assert.equal(isTuitionPending(missing, 7000), true)
  assert.equal(isTuitionPending(cheap, 7000), false)
  assert.equal(isTuitionPending(unknown, ''), false)
})

test('summarizeTuition 汇总专业组学费区间并单列待核实数', () => {
  const group = [
    { tuitions: { 2024: '5000元/学年' } },
    { tuitions: { 2024: '8000元/学年' } },
    { tuitions: { 2024: '待定' } },
    { tuitions: {} }
  ]
  const summary = summarizeTuition(group)
  assert.equal(summary.known, true)
  assert.equal(summary.min, 5000)
  assert.equal(summary.max, 8000)
  assert.equal(summary.label, '5000–8000 元/学年')
  assert.equal(summary.year, 2024)
  assert.equal(summary.unknownCount, 2)
  assert.equal(summary.source, TUITION_SOURCE)
  assert.equal(summarizeTuition([{ tuitions: { 2024: '待定' } }]).known, false)
})

test('admissions.json 学费回填：有覆盖率且待定仍保持未知', () => {
  const rows = JSON.parse(readFileSync('data/normalized/admissions.json')).records
  const filled = rows.filter((r) => String(r.tuition || '').trim() !== '')
  assert.equal(rows.length, 68014)
  assert.equal(filled.length, 53290)
  assert.ok(filled.some((r) => /元\/学年$/.test(r.tuition)))
  assert.ok(rows.some((r) => r.tuition === '待定'))
})
