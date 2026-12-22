import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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

test('流式下载持续收到数据时不会触发空闲超时，真正卡死才报请求超时', async t => {
  const chunks = [
    snapshot.subarray(0, Math.floor(snapshot.length / 3)),
    snapshot.subarray(Math.floor(snapshot.length / 3), Math.floor((snapshot.length * 2) / 3)),
    snapshot.subarray(Math.floor((snapshot.length * 2) / 3))
  ]

  // 每 35ms 来一块数据，总时长 ~105ms > idleTimeoutMs(80ms)，应成功完成
  const mockOk = t.mock.method(globalThis, 'fetch', async () => {
    const stream = new ReadableStream({
      async start(controller) {
        for (const chunk of chunks) {
          await new Promise(r => setTimeout(r, 35))
          controller.enqueue(chunk)
        }
        controller.close()
      }
    })
    return new Response(stream)
  })
  const loaded = await loadAdmissions('/admissions.bin', undefined, false, {
    idleTimeoutMs: 80,
    maxTimeoutMs: 1000
  })
  assert.deepEqual(loaded, records)
  mockOk.mock.restore()

  // 一直挂起不返回字节时，到达 idleTimeoutMs 立即超时并带 TIMEOUT 标识
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
  }))
  await assert.rejects(
    loadAdmissions('/admissions.bin', undefined, false, { idleTimeoutMs: 50, maxTimeoutMs: 500 }),
    err => err.message === '请求超时' && err.code === 'TIMEOUT'
  )
})

test('Cloudflare Pages 与 Vercel 均已配置 /assets/* 不可变强缓存', () => {
  const cfHeaders = readFileSync('public/_headers', 'utf8')
  assert.match(cfHeaders, /\/assets\/\*/)
  assert.match(cfHeaders, /max-age=31536000,\s*immutable/)

  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'))
  const assetsRule = vercel.headers?.find(h => h.source === '/assets/(.*)')
  assert.ok(assetsRule)
  assert.match(assetsRule.headers[0].value, /max-age=31536000,\s*immutable/)
})
