import test from 'node:test'
import assert from 'node:assert/strict'
import { canExportDraft, createApplicationDraft, emptyDraft } from '../src/utils/applicationDraft.js'
import { normalizeFavoritesList, readStoredFavorites, restoreFavorites } from '../src/utils/favoritesSync.js'
import { buildVolunteerCsv } from '../src/utils/volunteerAudit.js'

const physics = { subject: 'physics', electives: ['化学', '地理'], score: '445', manualRank: '210000' }
const history = { subject: 'history', electives: ['政治', '地理'], score: '478', manualRank: '65000' }
const schools = normalizeFavoritesList([{ school: '广东海洋大学' }, { school: '岭南师范学院' }])
const names = items => items.map(item => item.school)

function fixture() {
  const cache = new Map()
  const storage = { getItem: key => cache.get(key), setItem: (key, value) => cache.set(key, value) }
  // 模拟按插入顺序返回的 Supabase 表；只有 position 能改变跨设备读取顺序。
  const rows = []
  let id = 0
  const client = {
    from(table) {
      assert.equal(table, 'favorites')
      return {
        select(columns) {
          return { eq: async (field, uid) => {
            assert.equal(field, 'user_id')
            if (client.offline) return { error: new Error('offline') }
            if (client.legacy && columns.includes('metadata')) return { error: { code: '42703' } }
            return { data: structuredClone(rows.filter(row => row.user_id === uid)) }
          } }
        },
        async insert(items) {
          for (const item of items) rows.push({ ...item, id: ++id })
          return {}
        },
        update(patch) {
          return { eq: (_, key) => ({ eq: async (_, uid) => {
            if (client.fail) return { error: new Error('failed') }
            Object.assign(rows.find(row => row.id === key && row.user_id === uid), patch)
            return {}
          } }) }
        },
        delete() {
          return { eq: (_, uid) => ({ in: async (_, ids) => {
            for (const key of ids) rows.splice(rows.findIndex(r => r.id === key && r.user_id === uid), 1)
            return {}
          } }) }
        }
      }
    }
  }
  async function open(uid = 'A', options = {}) {
    let state
    const draft = createApplicationDraft({
      client, storage, uid, targetYear: 2026, onChange: s => { state = s }, ...options
    })
    await draft.load()
    return { ...draft, get state() { return state } }
  }
  return { open, cache, storage, client, rows }
}

test('物化地、历史政地刷新恢复，按账号和年份隔离，退出后不向访客泄漏', async () => {
  const { open, cache } = fixture()
  const a = await open()
  a.setCandidate(physics)
  await a.setFavorites(schools)
  a.dispose()
  const b = await open('B')
  assert.deepEqual(b.state.candidate, emptyDraft().candidate)
  assert.deepEqual(b.state.favorites, [])
  b.setCandidate(history)
  assert.deepEqual((await open()).state.candidate, physics)
  assert.deepEqual((await open('B')).state.candidate, history)
  assert.deepEqual((await open('A', { targetYear: 2027 })).state.candidate, emptyDraft().candidate)
  cache.set('favorites', JSON.stringify(schools))
  assert.deepEqual((await open('C')).state.favorites, [])
  assert.deepEqual((await open(null)).state, emptyDraft())
})

test('自动换算与主动清空位次有区别，未知版本和损坏数据不覆盖默认值', async () => {
  const { open, cache } = fixture()
  for (const manualRank of [null, '']) {
    const a = await open()
    a.setCandidate({ ...history, manualRank })
    assert.equal((await open()).state.candidate.manualRank, manualRank)
  }
  for (const raw of ['{', JSON.stringify({ ...physics, version: 2 }), JSON.stringify({ ...history, version: 1, electives: ['数学'] })]) {
    cache.set('candidate:A:2026', raw)
    assert.deepEqual((await open()).state.candidate, emptyDraft().candidate)
  }
})

test('岭南上移后云端行顺序不变，清除本机缓存再读取和 CSV 均以岭南为首', async () => {
  const { open, cache, rows } = fixture()
  const a = await open()
  await a.setFavorites(schools)
  const saving = a.setFavorites(items => [...items].reverse())
  assert.equal(a.state.status, 'saving')
  assert.equal(canExportDraft(a.state), false)
  await saving
  assert.equal(a.state.status, 'saved')
  assert.equal(canExportDraft(a.state), true)
  assert.deepEqual(rows.map(r => r.metadata.position), [1, 0])
  cache.clear()
  const refreshed = await open()
  assert.deepEqual(names(refreshed.state.favorites), ['岭南师范学院', '广东海洋大学'])
  const groupDraft = refreshed.state.favorites.map((item, idx) => ({
    ...item, kind: 'group', groupCode: String(201 + idx), group: String(201 + idx), major: '计算机类', level: '稳'
  }))
  const csv = buildVolunteerCsv(groupDraft).split('\r\n')
  assert.match(csv[1], /^1,稳,岭南师范学院,/)
  assert.match(csv[2], /^2,稳,广东海洋大学,/)
})

test('旧表按本账号缓存恢复，新收藏追加，删除的收藏不会复活', async () => {
  const { open, client, rows } = fixture()
  client.legacy = true
  const a = await open()
  await a.setFavorites(schools)
  await a.setFavorites([...schools].reverse())
  assert.equal(a.state.status, 'local')
  assert.equal(canExportDraft(a.state), true)
  rows.push({ school: '中山大学', user_id: 'A', id: 3 })
  assert.deepEqual(names((await open()).state.favorites), ['岭南师范学院', '广东海洋大学', '中山大学'])
  rows.length = 0
  assert.deepEqual((await open()).state.favorites, [])
})

test('保存失败保留本机待同步顺序，断网不覆盖云端，重试成功后清除标记', async () => {
  const { open, client, storage, rows } = fixture()
  const a = await open()
  await a.setFavorites(schools)
  client.fail = true
  await a.setFavorites([...schools].reverse())
  assert.equal(a.state.status, 'failed')
  assert.equal(canExportDraft(a.state), false)
  assert.equal(readStoredFavorites(storage, 'A').pending, true)
  client.offline = true
  const b = await open()
  assert.equal(b.state.status, 'offline')
  await b.setFavorites([])
  assert.deepEqual(names(b.state.favorites), ['岭南师范学院', '广东海洋大学'])
  assert.deepEqual(rows.map(r => r.metadata.position), [0, 1])
  client.offline = client.fail = false
  await b.retry()
  assert.equal(b.state.status, 'saved')
  assert.equal(readStoredFavorites(storage, 'A').pending, false)
  assert.deepEqual(rows.map(r => r.metadata.position), [1, 0])
})

test('连续修改只确认最后一份，刷新能续传未完成的清空', async () => {
  const { open, rows } = fixture()
  const a = await open()
  a.setFavorites(schools)
  await a.setFavorites([...schools].reverse())
  assert.deepEqual(names(rows), ['岭南师范学院', '广东海洋大学'])
  a.setFavorites([])
  a.dispose()
  assert.deepEqual((await open()).state.favorites, [])
  assert.equal(rows.length, 0)
})

test('存储被禁用时显示未保存，旧表不能将未持久化顺序标为成功', async () => {
  const { open, client } = fixture()
  client.legacy = true
  const a = await open('A', { storage: null })
  a.setCandidate(history)
  assert.equal(a.state.candidateStatus, 'unsaved')
  await a.setFavorites(schools)
  assert.equal(a.state.status, 'failed')
  assert.equal(canExportDraft(a.state), false)
})

test('同校同专业不同组分别按完整键排序', () => {
  const rows = ['201', '202'].map((group, i) => ({
    school: '中山大学', major: '数学', favorite_key: 'major::' + group,
    metadata: { group, position: 1 - i }
  }))
  assert.deepEqual(restoreFavorites(rows, [], 2026).map(item => item.group), ['202', '201'])
})

test('中断后续传只移除明确取消的收藏，保留另一设备新增的院校', async () => {
  const { open, rows } = fixture()
  const a = await open()
  await a.setFavorites(schools)
  a.setFavorites([schools[1]])
  a.dispose()
  rows.push({ id: 3, user_id: 'A', school: '中山大学', favorite_key: 'school::中山大学' })
  assert.deepEqual(names((await open()).state.favorites), ['岭南师范学院', '中山大学'])
  assert.deepEqual(names(rows), ['岭南师范学院', '中山大学'])
})

test('访客登录保留临时志愿，不覆盖已有账号考生信息', async () => {
  const { open } = fixture()
  const guest = await open(null)
  guest.setCandidate(history)
  guest.setFavorites(schools)
  assert.equal(guest.state.candidateStatus, 'unsaved')
  assert.equal(guest.state.status, 'guest')
  const a = await open()
  a.setCandidate(physics)
  const loggedIn = await open('A', { guest: guest.state })
  assert.deepEqual(loggedIn.state.candidate, physics)
  assert.deepEqual(names(loggedIn.state.favorites), names(schools))
})

test('切换账号后忽略旧账号延迟返回的收藏', async () => {
  const { open, storage } = fixture()
  const response = Promise.withResolvers()
  let current
  const old = createApplicationDraft({
    uid: 'A', storage, targetYear: 2026, onChange: next => { current = next },
    client: { from: () => ({ select: () => ({ eq: () => response.promise }) }) }
  })
  const pending = old.load()
  old.dispose()
  current = (await open('B')).state
  response.resolve({ data: schools })
  await pending
  assert.deepEqual(current.favorites, [])
  assert.deepEqual(readStoredFavorites(storage, 'A').items, [])
})
