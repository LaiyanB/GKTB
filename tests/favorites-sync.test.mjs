import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clearGuestFavorites,
  diffFavoriteRows,
  favoritesStorageKey,
  favoriteSyncRowKey,
  formatFavoritesCopyText,
  GUEST_FAVORITES_STORAGE_KEY,
  GUEST_MAX_FAVORITES,
  mergeGuestFavorites,
  readGuestFavorites,
  readStoredFavorites,
  syncFavoritesIncrementally,
  writeGuestFavorites,
  writeStoredFavorites
} from '../src/utils/favoritesSync.js'

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null },
    setItem(k, v) { map.set(k, String(v)) },
    removeItem(k) { map.delete(k) },
    dump() { return Object.fromEntries(map.entries()) }
  }
}

test('游客缓存 favorites:guest 与账号缓存 favorites:${uid} 严格隔离', () => {
  const storage = createMemoryStorage()
  assert.equal(GUEST_FAVORITES_STORAGE_KEY, 'favorites:guest')
  assert.equal(GUEST_MAX_FAVORITES, 5)
  assert.equal(favoritesStorageKey('uid-123'), 'favorites:uid-123')

  const guestItems = [
    { school: '中山大学', major: '计算机类', level: '冲' },
    { school: '华南理工大学', major: '软件工程', level: '稳' }
  ]
  const userItems = [
    { school: '深圳大学', major: '人工智能', level: '保' }
  ]

  writeGuestFavorites(storage, guestItems)
  writeStoredFavorites(storage, 'uid-123', userItems)

  assert.deepEqual(readGuestFavorites(storage), guestItems)
  assert.deepEqual(readStoredFavorites(storage, 'uid-123'), { items: userItems, source: 'user' })
  // 读取另一个未缓存账号时，绝不串读 favorites:guest
  assert.deepEqual(readStoredFavorites(storage, 'uid-999'), { items: [], source: null })

  clearGuestFavorites(storage)
  assert.deepEqual(readGuestFavorites(storage), [])
  // 清空游客缓存绝不影响账号缓存
  assert.deepEqual(readStoredFavorites(storage, 'uid-123'), { items: userItems, source: 'user' })
})

test('readGuestFavorites 容错损坏 JSON 与无效条目', () => {
  const broken = createMemoryStorage({ [GUEST_FAVORITES_STORAGE_KEY]: '{invalid-json' })
  assert.deepEqual(readGuestFavorites(broken), [])

  const mixed = createMemoryStorage({
    [GUEST_FAVORITES_STORAGE_KEY]: JSON.stringify([
      null,
      { major: '无校名' },
      { school: '暨南大学', major: '金融学' }
    ])
  })
  assert.deepEqual(readGuestFavorites(mixed), [{ school: '暨南大学', major: '金融学' }])
})

test('mergeGuestFavorites 保留云端已有顺序并按 favoriteSyncRowKey 去重追加游客新增项', () => {
  const cloud = [
    { id: 1, school: '中山大学', major: '计算机类', level: '冲', note: '云端备注' },
    { id: 2, school: '深圳大学', major: '人工智能', level: '稳', note: '' }
  ]
  const guest = [
    { school: '中山大学', major: '计算机类', level: '稳', note: '游客重复项' },
    { school: '广东工业大学', major: '自动化', level: '保' },
    { school: '广东工业大学', major: '自动化', level: '保' },
    { school: '华南师范大学', major: '', level: '稳' }
  ]

  const res = mergeGuestFavorites(cloud, guest)
  assert.equal(res.addedCount, 2)
  assert.deepEqual(
    res.merged.map((x) => favoriteSyncRowKey(x)),
    ['中山大学::计算机类', '深圳大学::人工智能', '广东工业大学::自动化', '华南师范大学::']
  )
  // 云端原条目的顺序与内容保持不变
  assert.equal(res.merged[0].note, '云端备注')
  assert.equal(res.merged[0].level, '冲')
  assert.deepEqual(
    res.addedItems.map((x) => x.school),
    ['广东工业大学', '华南师范大学']
  )
})

test('formatFavoritesCopyText 格式化志愿名单正确', () => {
  const text = formatFavoritesCopyText([
    { school: '中山大学', major: '计算机类', city: '广州' },
    { school: '深圳大学', major: '', city: '深圳' }
  ])
  assert.equal(text, '1. 中山大学 · 计算机类  广州\n2. 深圳大学  深圳')
})

test('syncFavoritesIncrementally 正常增量增改删，且 insert 失败时绝不执行 delete', async () => {
  // 1) insert 失败时不得触发 delete
  let deleteCalled = false
  const failingClient = {
    from(table) {
      assert.equal(table, 'favorites')
      return {
        select() {
          return {
            eq: async () => ({
              data: [{ id: 10, school: '旧校', major: '旧专业', level: '保', note: null }],
              error: null
            })
          }
        },
        async insert() {
          return { error: new Error('insert failed') }
        },
        delete() {
          deleteCalled = true
          return { eq() { return { in: async () => ({ error: null }) } } }
        }
      }
    }
  }

  const failRes = await syncFavoritesIncrementally(failingClient, 'u1', [
    { school: '新校', major: '新专业', level: '冲', note: null }
  ])
  assert.equal(failRes.ok, false)
  assert.equal(failRes.stage, 'insert')
  assert.equal(deleteCalled, false)

  // 2) 正常增改删路径
  const ops = { inserted: [], updated: [], deleted: [] }
  const okClient = {
    from(table) {
      assert.equal(table, 'favorites')
      return {
        select() {
          return {
            eq: async () => ({
              data: [
                { id: 1, school: '保留校', major: '专业A', level: '冲', note: '旧' },
                { id: 2, school: '删除校', major: '专业B', level: '保', note: null }
              ],
              error: null
            })
          }
        },
        async insert(rows) {
          ops.inserted.push(...rows)
          return { error: null }
        },
        update(patch) {
          return {
            eq(_, id) {
              return {
                eq: async () => {
                  ops.updated.push({ id, patch })
                  return { error: null }
                }
              }
            }
          }
        },
        delete() {
          return {
            eq() {
              return {
                in: async (_, ids) => {
                  ops.deleted.push(...ids)
                  return { error: null }
                }
              }
            }
          }
        }
      }
    }
  }

  const desired = [
    { school: '保留校', major: '专业A', level: '稳', note: '新' },
    { school: '新增校', major: '专业C', level: '保', note: null }
  ]
  const diff = diffFavoriteRows(
    [
      { id: 1, school: '保留校', major: '专业A', level: '冲', note: '旧' },
      { id: 2, school: '删除校', major: '专业B', level: '保', note: null }
    ],
    desired,
    'u1'
  )
  assert.equal(diff.toInsert.length, 1)
  assert.equal(diff.toUpdate.length, 1)
  assert.deepEqual(diff.toDeleteIds, [2])

  const okRes = await syncFavoritesIncrementally(okClient, 'u1', desired)
  assert.deepEqual(okRes, { ok: true, inserted: 1, updated: 1, deleted: 1 })
  assert.equal(ops.inserted.length, 1)
  assert.equal(ops.updated.length, 1)
  assert.deepEqual(ops.deleted, [2])
})
