import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { candidateResult, editCandidate, isValidScore, SCORE_MAX, SCORE_MIN, scoreReference } from '../src/utils/scoreReference.js'

const records = JSON.parse(readFileSync('public/data/score-segments.json')).records
const exact = scoreReference(records, 'physics', 2024)
const history = scoreReference(records, 'history', 2026)

test('广东高考分数有效范围 0–750，含边界，超满分判为无效', () => {
  assert.equal(SCORE_MIN, 0)
  assert.equal(SCORE_MAX, 750)
  for (const score of [0, '0', 580, '580', 750, '750']) assert.equal(isValidScore(score), true)
  for (const score of ['', null, undefined, -1, 751, 810, 958, '580.5', '1e2', Infinity, NaN, ' 580']) {
    assert.equal(isValidScore(score), false)
  }
})

test('超满分不写入考生摘要也不参与测算，合法官方位次仍可按位次估算', () => {
  for (const [subject, score, rank] of [['history', '810', '2600'], ['history', '751', '140000'], ['physics', '958', '72000']]) {
    const ref = scoreReference(records, subject, 2026)
    const result = candidateResult({ score, manualRank: rank }, ref, 'ready')
    assert.equal(result.rank, Number(rank))
    assert.equal(result.scoreState, 'invalid')
    assert.equal(result.summaryScore, '')
    assert.equal(result.estimateBy, 'rank')
    assert.match(result.hint, /有效范围/)
    assert.match(result.hint, /0–750/)
    assert.match(result.hint, /按位次估算/)
  }
})

test('没有合法位次时无效分数不产生位次', () => {
  for (const score of ['810', '751', '958']) {
    const result = candidateResult({ score, manualRank: null }, history, 'ready')
    assert.equal(result.rank, null)
    assert.equal(result.scoreState, 'invalid')
    assert.equal(result.summaryScore, '')
    assert.equal(result.estimateBy, null)
  }
})

test('有效分数仍按分数估算并写摘要，无效分数不会清掉已有手填位次', () => {
  const scored = candidateResult({ score: '580', manualRank: null }, exact, 'ready')
  assert.equal(scored.rank, 37892)
  assert.equal(scored.estimateBy, 'score')
  assert.equal(scored.summaryScore, '580')
  assert.equal(scored.scoreState, 'valid')
  assert.equal(scored.hint.includes('按分数估算'), true)

  const manualState = { subject: 'physics', score: '580', manualRank: '2600' }
  assert.equal(editCandidate(manualState, { score: '810' }, true).manualRank, '2600')
  assert.equal(editCandidate(manualState, { score: '600' }, true).manualRank, null)
  assert.equal(editCandidate(manualState, { score: '' }, true).manualRank, null)
})

test('分数输入旁展示有效范围提示，摘要与页头使用清洗后的分数', () => {
  const sidebar = readFileSync('src/components/Sidebar.jsx', 'utf8')
  assert.match(sidebar, /score-range-hint/)
  assert.match(sidebar, /scoreHint/)
  const app = readFileSync('src/App.jsx', 'utf8')
  assert.match(app, /score: summaryScore/)
  assert.match(app, /score=\{summaryScore\}/)
})
