import test from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { loadAdmissions } from '../src/utils/loadAdmissions.js'
import { recommendationState } from '../src/utils/recommendationState.js'

const records = [{ subject: 'physics' }, { subject: 'history' }]
const encode = payload => gzipSync(JSON.stringify(payload))
const snapshot = encode({ version: 1, total: 2, records })

test('请求失败后可绕过缓存重试，一次读取两个科类', async t => {
  const signal = new AbortController().signal
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/admissions.bin')
    assert.equal(options.signal, signal)
    return options.cache === 'reload' ? new Response(snapshot) : new Response(null, { status: 503 })
  })
  await assert.rejects(loadAdmissions('/admissions.bin', signal), /503/)
  assert.deepEqual(await loadAdmissions('/admissions.bin', signal, true), records)
  assert.equal(request.mock.callCount(), 2)
})

test('损坏、截断、空快照和错误版本均为加载失败', async t => {
  let body
  t.mock.method(globalThis, 'fetch', async () => new Response(body))
  for (body of [
    '<html>404</html>', snapshot.subarray(0, -1),
    encode({ version: 1, total: 0, records: [] }),
    encode({ version: 1, total: 3, records }),
    encode({ version: 2, total: 2, records })
  ]) await assert.rejects(loadAdmissions('/admissions.bin'))
})

test('仅数据就绪且位次有效时展示匹配数，加载和失败均隐藏各档数字', () => {
  const grouped = { 冲: [], 稳: [], 保: [] }
  for (const [status, rank, label] of [
    ['loading', 210000, /加载中/], ['error', 2600, /加载失败/], ['ready', null, /位次/]
  ]) {
    const state = recommendationState(status, rank, grouped)
    assert.match(state.label, label)
    for (const field of ['total', 'chong', 'wen', 'bao']) assert.equal(state[field], null)
  }
  assert.equal(recommendationState('ready', 65000, grouped).total, 0)
  grouped.稳.push({})
  assert.equal(recommendationState('ready', 65000, grouped).total, 1)
})
