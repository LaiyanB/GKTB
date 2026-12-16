import test from 'node:test'
import assert from 'node:assert/strict'
import { computeTrend } from '../src/utils/predict.js'

test('排位趋势文案消除歧义且保持方向映射', () => {
  const easier = computeTrend({ 2024: 12000, 2023: 10000 }, [2024, 2023])
  assert.equal(easier.direction, 'up')
  assert.equal(easier.label, '门槛略降 · 位次后移 2,000 名')

  const harder = computeTrend({ 2024: 8000, 2023: 10000 }, [2024, 2023])
  assert.equal(harder.direction, 'down')
  assert.equal(harder.label, '竞争变热 · 位次前移 2,000 名')

  const stable = computeTrend({ 2024: 10100, 2023: 10000 }, [2024, 2023])
  assert.equal(stable.direction, 'flat')
  assert.equal(stable.label, '近年排位较稳定')

  const insufficient = computeTrend({ 2024: 10000 }, [2024])
  assert.equal(insufficient.direction, 'flat')
  assert.equal(insufficient.label, '数据不足')
})
