import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classifyRecord, forecastRecord } from '../src/utils/predict.js'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'
import { candidateResult, editCandidate, initialCandidate, scoreReference } from '../src/utils/scoreReference.js'

const records = JSON.parse(readFileSync('public/data/score-segments.json')).records
const exact = scoreReference(records, 'physics', 2024)
const history = scoreReference(records, 'physics', 2026)

test('空初始态、手填覆盖、主动清空、科类切换和分数失效', () => {
  assert.equal(initialCandidate.score, '')
  assert.equal(candidateResult(initialCandidate, history).input, '')
  const scored = editCandidate(initialCandidate, { score: '580' }, true)
  assert.equal(candidateResult(scored, exact).rank, 37892)
  assert.equal(candidateResult(scored, history).rank, null)
  const manual = editCandidate(scored, { manualRank: '12345' })
  assert.equal(candidateResult(manual, exact).rank, 12345)
  assert.equal(candidateResult(editCandidate(manual, { manualRank: '' }), exact).rank, null)
  assert.equal(candidateResult(editCandidate(manual, { score: '' }, true), exact).rank, null)
  assert.equal(candidateResult(editCandidate(manual, { score: '599' }, false), history).rank, 12345)
  const switched = editCandidate(manual, { subject: 'history' })
  assert.equal(candidateResult(switched, scoreReference(records, 'history', 2026)).input, '')
  assert.match(candidateResult(manual, history).hint, /2024 年历史/)
})

test('优先目标年，同科类同层次向前查找，坏表、未来表和缺表均不能回填位次', () => {
  const extra = { year: 2025, subject: 'physics', tier: 'undergraduate', score: 600, cumulative: 55 }
  const mix = [...records, extra, { ...extra, year: 2027 }, { ...extra, year: 2026, tier: 'junior_college' }]
  assert.equal(scoreReference(mix, 'physics', 2025).officialRank(600), 55)
  const ref = scoreReference(mix, 'physics', 2026)
  assert.equal(ref.year, 2025)
  assert.equal(ref.officialRank(600), null)
  assert.equal(ref.equivalentScore(55), 600)
  assert.equal(scoreReference(mix, 'history', 2026).year, 2024)
  assert.equal(scoreReference(mix, 'physics', 2021).year, undefined)
  const bad = scoreReference([...mix, { ...extra, score: 599, cumulative: 10 }], 'physics', 2025)
  assert.equal(bad.year, 2024)
  assert.equal(bad.officialRank(580), null)
  assert.equal(classifyRecord(1000, 1200).level, null)
})

test('不钳制越界值，不把顶部合并段末位冒充个人位次', () => {
  for (const value of ['', ' ', -1, 0, '1e2', '1.5', Infinity, NaN, 450962]) {
    assert.equal(history.equivalentScore(value), null)
    assert.equal(classifyRecord(value, 10000, history.equivalentScore).level, null)
    assert.equal(classifyRecord(10000, value, history.equivalentScore).probability, null)
  }
  for (const score of [99, 580.5, 695, 750, 751]) assert.equal(exact.officialRank(score), null)
  assert.equal(history.equivalentScore(1), 695)
  assert.equal(history.equivalentScore(31), 695)
  assert.equal(history.equivalentScore(32), 694)
  assert.equal(history.equivalentScore(450961), 100)
  assert.match(candidateResult({ score: '720' }, exact).hint, /合并段.*手填/)
  assert.match(candidateResult({ manualRank: '450962' }, history).hint, /超出参考表/)
  assert.equal(scoreReference(records, 'history', 2026).equivalentScore(20), 665)
})

test('按等效分差分档，沿用各档含边界规则', () => {
  for (const [diff, level] of [[16, '险'], [15, '冲'], [4, '冲'], [3, '稳'], [-7, '稳'], [-8, '保'], [-30, '保'], [-31, '垫']]) {
    const result = classifyRecord(37892, exact.officialRank(580 + diff), history.equivalentScore)
    assert.equal(result.scoreDiff, diff)
    assert.equal(result.level, level)
  }
})

test('全量专业预测仅在有效位次下分档，分差可由同表反查复算', () => {
  const rows = JSON.parse(readFileSync('data/normalized/admissions.json')).records
  assert.equal(rows.length, 68014)
  const refs = { physics: history, history: scoreReference(records, 'history', 2026) }
  const levels = new Set()
  for (const item of adaptAdmissions(rows).filter(r => r.isCurrentActive)) {
    const { predictedRank } = forecastRecord(item, 2026)
    const { equivalentScore } = refs[item.subject]
    assert.equal(classifyRecord('', predictedRank, equivalentScore).level, null)
    const result = classifyRecord(56000, predictedRank, equivalentScore)
    const score = equivalentScore(predictedRank)
    if (score == null) assert.equal(result.level, null)
    else {
      assert.equal(result.scoreDiff, score - equivalentScore(56000))
      levels.add(result.level)
    }
  }
  assert.deepEqual(levels, new Set(['险', '冲', '稳', '保', '垫']))
})
