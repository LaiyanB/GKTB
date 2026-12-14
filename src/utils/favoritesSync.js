/**
 * 收藏夹安全加载与增量同步工具：
 * 1. 按用户 ID 隔离 localStorage，避免多账号串数据与首次挂载覆盖旧缓存；
 * 2. 区分「云端查询失败」与「云端确认为空」，加载失败时绝不覆盖云端数据；
 * 3. 采用「先查现存 → 先增/改 → 成功后按 ID 精准删除」的增量同步，杜绝全量删表后插入失败导致整表丢失。
 */

export const LEGACY_FAVORITES_STORAGE_KEY = 'favorites'

export function favoritesStorageKey(uid) {
  return uid ? `favorites:${uid}` : LEGACY_FAVORITES_STORAGE_KEY
}

export function favoriteSyncRowKey(item) {
  return `${String(item?.school || '')}::${String(item?.major || '')}`
}

export function readStoredFavorites(storage, uid) {
  if (!storage) return { items: [], source: null }

  const candidates = uid
    ? [
        { key: favoritesStorageKey(uid), source: 'user' },
        { key: LEGACY_FAVORITES_STORAGE_KEY, source: 'legacy' }
      ]
    : [{ key: LEGACY_FAVORITES_STORAGE_KEY, source: 'legacy' }]

  for (const candidate of candidates) {
    try {
      const raw = storage.getItem(candidate.key)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length > 0) {
        return { items: parsed, source: candidate.source }
      }
    } catch (_) {
      // 忽略损坏的本地缓存，不主动清空其他来源
    }
  }

  return { items: [], source: null }
}

export function writeStoredFavorites(storage, uid, items) {
  if (!storage || !uid || !Array.isArray(items)) return
  try {
    storage.setItem(favoritesStorageKey(uid), JSON.stringify(items))
  } catch (_) {
    // 忽略配额或隐私模式异常
  }
}

/**
 * 计算服务端现有行与本地期望收藏的增量变更：
 * - toInsert: 服务端不存在的新增收藏
 * - toUpdate: 同键但 level / note 发生变化的收藏（按服务端 row.id 更新）
 * - toDeleteIds: 仅在本地移除的旧服务端行 ID
 */
export function diffFavoriteRows(existingServerRows, desiredItems, uid) {
  const serverByKey = new Map()
  const duplicateServerIds = []

  for (const row of existingServerRows || []) {
    const key = favoriteSyncRowKey(row)
    if (!serverByKey.has(key)) {
      serverByKey.set(key, row)
    } else if (row.id != null) {
      duplicateServerIds.push(row.id)
    }
  }

  const desiredByKey = new Map()
  for (const item of desiredItems || []) {
    if (!item || !item.school) continue
    const key = favoriteSyncRowKey(item)
    if (!desiredByKey.has(key)) {
      desiredByKey.set(key, {
        user_id: uid,
        school: item.school,
        major: item.major || null,
        level: item.level || null,
        note: item.note || null
      })
    }
  }

  const toInsert = []
  const toUpdate = []
  const toDeleteIds = [...duplicateServerIds]

  for (const [key, desired] of desiredByKey.entries()) {
    const existing = serverByKey.get(key)
    if (!existing) {
      toInsert.push(desired)
    } else if (
      (existing.level || null) !== desired.level ||
      (existing.note || null) !== desired.note
    ) {
      if (existing.id != null) {
        toUpdate.push({
          id: existing.id,
          patch: { level: desired.level, note: desired.note }
        })
      }
    }
  }

  for (const [key, existing] of serverByKey.entries()) {
    if (!desiredByKey.has(key) && existing.id != null) {
      toDeleteIds.push(existing.id)
    }
  }

  return { toInsert, toUpdate, toDeleteIds }
}

/**
 * 安全增量同步到 Supabase favorites 表：
 * - 先查询现有行；查询失败直接中止，不改动数据库；
 * - 先执行 insert / update；任意一步失败立即中止，绝不执行 delete；
 * - 仅在新增与更新全部成功后，才按 row.id 精准删除被移除的记录。
 */
export async function syncFavoritesIncrementally(supabaseClient, uid, desiredItems) {
  if (!supabaseClient || !uid) return { ok: false, error: new Error('Missing supabase client or user id') }

  const existingRes = await supabaseClient
    .from('favorites')
    .select('id, school, major, level, note')
    .eq('user_id', uid)

  if (existingRes.error) {
    return { ok: false, stage: 'select', error: existingRes.error }
  }

  const { toInsert, toUpdate, toDeleteIds } = diffFavoriteRows(existingRes.data || [], desiredItems, uid)

  if (toInsert.length > 0) {
    const insertRes = await supabaseClient.from('favorites').insert(toInsert)
    if (insertRes.error) {
      return { ok: false, stage: 'insert', error: insertRes.error }
    }
  }

  for (const item of toUpdate) {
    const updateRes = await supabaseClient
      .from('favorites')
      .update(item.patch)
      .eq('id', item.id)
      .eq('user_id', uid)
    if (updateRes.error) {
      return { ok: false, stage: 'update', error: updateRes.error }
    }
  }

  if (toDeleteIds.length > 0) {
    const deleteRes = await supabaseClient
      .from('favorites')
      .delete()
      .eq('user_id', uid)
      .in('id', toDeleteIds)
    if (deleteRes.error) {
      return { ok: false, stage: 'delete', error: deleteRes.error }
    }
  }

  return {
    ok: true,
    inserted: toInsert.length,
    updated: toUpdate.length,
    deleted: toDeleteIds.length
  }
}
