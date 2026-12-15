import {
  isSameFavorite,
  normalizeFavoriteEntry,
  normalizeFavoritesList,
  readStoredFavorites,
  syncFavoritesIncrementally,
  writeStoredFavorites
} from './favoritesSync.js'

async function fetchRows(client, uid) {
  const { data, error } = await client.from('favorites').select('*').eq('user_id', uid)
  if (error) throw error
  if (!Array.isArray(data)) throw new Error('未收到云端清单')
  return data
}

// 只删除本次选中的记录，避免全量比对时更新无关行，或误删其他页面新增的收藏。
async function deleteFavorites(client, uid, ids) {
  if (!ids.length) return // 已经移出，重试也不会重新收藏
  if (ids.some(id => id == null)) throw new Error('云端记录缺少编号')

  const { data, error } = await client.from('favorites').delete()
    .eq('user_id', uid).in('id', ids).select('id')
  if (error) throw error
  const deleted = new Set(data?.map(row => row.id))
  if (!ids.every(id => deleted.has(id))) throw new Error('云端未确认删除，请检查登录状态或权限')
}

// 工作台、搜索和管理页共享已确认的清单。请求期间保留上一版，失败无需逆向切换星标。
export function createFavoritesStore(client, storage, targetYear, publish) {
  let account = { uid: null }
  let items = []
  let busy = false
  let ready = true

  function commit(next) {
    items = next
    if (account.uid) writeStoredFavorites(storage, account.uid, items)
    publish({ items })
  }

  async function run(label, operation) {
    if (busy) {
      publish({ items, pending: '正在同步志愿清单，请稍后再操作' })
      return
    }
    const owner = account
    busy = true
    publish({ items, pending: `正在${label}…` })
    try {
      const next = await operation(owner.uid)
      if (owner !== account) return
      ready = true
      commit(next)
    } catch (error) {
      if (owner !== account) return
      if (!ready) {
        const cached = readStoredFavorites(storage, owner.uid)
        items = cached.source === 'user' ? cached.items : []
      }
      const reason = error?.message || '无法连接云端'
      const retry = () => {
        if (owner === account) return run(label, operation)
      }
      publish({ items, error: `${label}失败：${reason}`, retry })
    } finally {
      if (owner === account) busy = false
    }
  }

  async function save(uid, next) {
    if (uid) {
      const result = await syncFavoritesIncrementally(client, uid, next)
      if (!result.ok) throw result.error
    }
    return next
  }

  function connect(uid) {
    // 切回标签页时 Supabase 可能重复通知同一会话，不能用旧读请求覆盖正在提交的修改。
    if (account.uid === uid) return
    const guest = account.uid ? [] : items
    account = { uid }
    busy = false
    ready = !uid
    if (!uid) return commit([])

    items = []
    const owner = account
    return run('加载志愿清单', async () => {
      const rows = await fetchRows(client, uid)
      if (owner !== account) return
      // 成功读到空数组也是权威结果。只有本次登录前的游客新增项可以合入。
      const loaded = normalizeFavoritesList(rows, { targetYear })
      const added = guest.filter(g => !loaded.some(item => isSameFavorite(item, g)))
      return added.length ? save(uid, loaded.concat(added)) : loaded
    })
  }

  function removeItems(removed, label) {
    if (!ready || !removed.length) return
    if (!account.uid) return commit(items.filter(item => !removed.includes(item)))
    const owner = account
    return run(label, async uid => {
      const rows = await fetchRows(client, uid)
      if (owner !== account) return
      const matches = row => removed.some(item => isSameFavorite(row, item))
      const ids = rows.filter(matches).map(row => row.id)
      await deleteFavorites(client, uid, ids)

      // 以本次读取的云端记录为准，同时保留用户调整过的顺序。
      const remaining = normalizeFavoritesList(rows.filter(row => !matches(row)), { targetYear })
      const order = new Map(items.map((item, index) => [item.favoriteKey, index]))
      const position = item => order.get(item.favoriteKey) ?? items.length
      return remaining.sort((a, b) => position(a) - position(b))
    })
  }

  function remove(target) {
    return removeItems(items.filter(item => isSameFavorite(item, target)), '移出志愿')
  }

  function toggle(raw) {
    if (!ready) return
    const entry = normalizeFavoriteEntry(raw, { targetYear })
    if (!entry) return
    if (items.some(item => isSameFavorite(item, entry))) return remove(entry)
    const next = items.concat(entry)
    if (!account.uid) return commit(next)
    return run('收藏志愿', uid => save(uid, next))
  }

  function reorder(transform) {
    if (!ready || busy) return
    commit(transform(items))
  }

  return { connect, remove, toggle, reorder, clear: () => removeItems(items, '清空志愿清单') }
}
