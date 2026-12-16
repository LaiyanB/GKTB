import test from 'node:test'
import assert from 'node:assert/strict'
import { createFavoritesStore } from '../src/utils/favoritesStore.js'
import { isSameFavorite } from '../src/utils/favoritesSync.js'

const ocean = { id: 1, school: '广东海洋大学', user_id: 'a' }
const lingnan = { id: 2, school: '岭南师范学院', user_id: 'a', favorite_key: 'school::岭南师范学院' }
const searchResult = { kind: 'school', school: lingnan.school, displaySchool: lingnan.school }

function fixture() {
  const cache = new Map()
  const storage = {
    getItem: key => cache.get(key),
    setItem: (key, value) => cache.set(key, value)
  }
  const db = {
    rows: [ocean, lingnan],
    reads: 0,
    deletes: 0,
    from(table) {
      assert.equal(table, 'favorites')
      return {
        select: () => ({
          eq: async (column, uid) => {
            assert.equal(column, 'user_id')
            db.reads++
            if (db.readError) throw db.readError
            return { data: db.rows.filter(row => row.user_id === uid) }
          }
        }),
        delete: () => ({
          eq(column, uid) {
            assert.equal(column, 'user_id')
            return {
              in(key, ids) {
                assert.equal(key, 'id')
                return {
                  async select(fields) {
                    assert.equal(fields, 'id')
                    db.deletes++
                    await db.delay
                    if (db.failure) return db.failure
                    const matches = row => row.user_id === uid && ids.includes(row.id)
                    const data = db.rows.filter(matches).map(({ id }) => ({ id }))
                    db.rows = db.rows.filter(row => !matches(row))
                    return { data }
                  }
                }
              }
            }
          }
        })
      }
    }
  }
  let state
  function open() {
    return createFavoritesStore(db, storage, 2026, next => { state = next })
  }
  function check(count, starred) {
    assert.equal(state.items.length, count)
    assert.equal(state.items.some(item => isSameFavorite(item, searchResult)), starred)
    const raw = JSON.parse(cache.get('favorites:a'))
    assert.deepEqual(Array.isArray(raw) ? raw : raw.items, state.items)
  }
  return { db, cache, open, check, state: () => state }
}

for (const [name, action] of [
  ['清单 ×', (store, item) => store.remove(item)],
  ['清单 ★', (store, item) => store.toggle(item)],
  ['搜索 ★', store => store.toggle(searchResult)]
]) {
  test(name + ' 仅在确认删除后更新列表、星标和缓存，刷新不恢复', async () => {
    const { db, open, check, state } = fixture()
    const store = open()
    await store.connect('a')
    let release
    db.delay = new Promise(resolve => { release = resolve })
    const pending = action(store, state().items[1])
    await store.connect('a')
    check(2, true)
    assert.ok(state().pending)
    assert.equal(db.reads, 2)
    release()
    await pending
    assert.equal(db.deletes, 1)
    check(1, false)
    await open().connect('a')
    check(1, false)
    assert.equal(state().items[0].school, ocean.school)
  })
}

test('删除失败和零行响应均保留原状态，重试相同操作后才提交', async () => {
  const { db, open, check, state } = fixture()
  const store = open()
  await store.connect('a')
  db.failure = { error: { message: '连接中断' } }
  await store.remove(state().items[1])
  check(2, true)
  assert.match(state().error, /连接中断/)
  db.failure = { data: [] }
  await state().retry()
  check(2, true)
  assert.match(state().error, /未确认删除/)
  db.failure = null
  await state().retry()
  check(1, false)
  assert.equal(state().error, undefined)
})

test('移出最后一条后不从旧缓存回填', async () => {
  const { cache, open, state, check } = fixture()
  const store = open()
  await store.connect('a')
  await store.remove(state().items[1])
  await store.toggle(state().items[0])
  check(0, false)
  cache.set('favorites', JSON.stringify([lingnan]))
  await open().connect('a')
  check(0, false)
  cache.set('favorites:a', JSON.stringify([ocean, lingnan]))
  await open().connect('a')
  check(0, false)
})

test('加载失败时缓存仅用于展示，重试加载成功后才允许删除', async () => {
  const { cache, db, open, state, check } = fixture()
  const store = open()
  cache.set('favorites:a', JSON.stringify([ocean]))
  db.readError = new Error('断网')
  await store.connect('a')
  await store.remove(state().items[0])
  assert.match(state().error, /断网/)
  assert.equal(db.deletes, 0)
  db.readError = null
  await state().retry()
  check(2, true)
})

test('切换账号后丢弃前一账号迟到的删除结果', async () => {
  const { db, open, state } = fixture()
  db.rows.push({ ...lingnan, id: 3, user_id: 'b' })
  const store = open()
  await store.connect('a')
  let release
  db.delay = new Promise(resolve => { release = resolve })
  const pending = store.toggle(searchResult)
  await store.connect('b')
  release()
  await pending
  assert.deepEqual(state().items.map(item => item.school), [lingnan.school])
  assert.equal(state().error, undefined)
})

test('只移出指定院校，保留同校专业及其他页面新增的收藏', async () => {
  const { db, open, state, check } = fixture()
  const store = open()
  await store.connect('a')
  db.rows.push({ id: 3, user_id: 'a', school: lingnan.school, major: '汉语言文学' })
  await store.remove(state().items[1])
  check(2, false)
  assert.deepEqual(db.rows.map(row => row.id), [1, 3])
  await open().connect('a')
  check(2, false)
})

test('删除成功但响应丢失时重试不会重新收藏', async () => {
  const { db, open, state, check } = fixture()
  const store = open()
  await store.connect('a')
  db.failure = { error: { message: '请求超时' } }
  await store.toggle(searchResult)
  check(2, true)
  db.rows = [ocean]
  await state().retry()
  check(1, false)
  assert.equal(db.deletes, 1)
})
