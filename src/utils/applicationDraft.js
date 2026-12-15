import { initialCandidate } from './scoreReference.js'
import { ELECTIVE_OPTIONS } from './electives.js'
import {
  favoriteSyncRowKey, isSameFavorite, readStoredFavorites, restoreFavorites,
  syncFavoritesIncrementally, writeStoredFavorites
} from './favoritesSync.js'

function readCandidate(storage, key) {
  try {
    const data = JSON.parse(storage.getItem(key))
    if (data?.version !== 1) return null
    const { subject, score, manualRank, electives } = data
    if (!['physics', 'history'].includes(subject) || typeof score !== 'string' ||
        !(manualRank === null || typeof manualRank === 'string') ||
        !Array.isArray(electives) || electives.length > 2 || new Set(electives).size !== electives.length ||
        !electives.every(item => ELECTIVE_OPTIONS.includes(item))) return null
    return { subject, score, manualRank, electives }
  } catch {
    return null
  }
}

export function canExportDraft({ status }) {
  return status === 'saved' || status === 'local'
}

export function emptyDraft() {
  return {
    candidate: { ...initialCandidate, electives: [] }, candidateStatus: 'empty',
    favorites: [], status: 'guest'
  }
}

// 每次切换账号创建独立实例。仅当前实例、最新快照能更新保存状态。
export function createApplicationDraft({ client, storage, uid, targetYear, guest, onChange }) {
  const key = `candidate:${uid}:${targetYear}`
  const saved = uid && readCandidate(storage, key)
  const cached = readStoredFavorites(storage, uid)
  const removed = new Set(cached.removed)
  let state = emptyDraft()
  let active = true
  let queue = Promise.resolve()
  if (uid) {
    state.status = 'loading'
    state.favorites = cached.items
    if (saved) {
      state.candidate = saved
      state.candidateStatus = 'saved'
    }
  }

  function publish(patch) {
    if (!active) return
    state = { ...state, ...patch }
    onChange(state)
  }

  function setCandidate(candidate) {
    let candidateStatus = 'unsaved'
    if (uid && active) {
      try {
        storage.setItem(key, JSON.stringify({ version: 1, ...candidate }))
        candidateStatus = 'saved'
      } catch {
        // 隐私模式或配额不足时保留当前编辑，提示用户。
      }
    }
    publish({ candidate, candidateStatus })
  }

  function save(favorites) {
    if (!active) return
    if (!uid) return publish({ favorites, status: 'guest' })
    // 仅记录用户明确移除的条目。中断后续传时，保留其他设备后来新增的收藏。
    for (const old of state.favorites) {
      if (!favorites.some(item => isSameFavorite(item, old))) {
        removed.add(favoriteSyncRowKey(old, true))
        removed.add(favoriteSyncRowKey(old, false))
      }
    }
    const pendingSaved = writeStoredFavorites(storage, uid, favorites, [...removed])
    publish({ favorites, status: 'saving' })
    queue = queue.then(async () => {
      if (!active || state.favorites !== favorites) return
      const result = await syncFavoritesIncrementally(client, uid, favorites)
      if (!active || state.favorites !== favorites) return
      if (!result.ok) {
        publish({ status: 'failed' })
        return
      }
      const local = writeStoredFavorites(storage, uid, favorites)
      if (!local && pendingSaved) {
        // 缓存仍标记为待同步，避免误报已保存。
        publish({ status: 'failed' })
        return
      }
      removed.clear()
      // 旧表无法保存排序，必须至少已写入当前账号的本机缓存。
      publish({ status: result.useExtendedColumns ? 'saved' : local ? 'local' : 'failed' })
    }).catch(() => {
      if (state.favorites === favorites) publish({ status: 'failed' })
    })
    return queue
  }

  async function load() {
    publish({ status: uid ? 'loading' : 'guest' })
    if (!uid) return
    try {
      const { data, error } = await client.from('favorites').select('*').eq('user_id', uid)
      if (!active) return
      if (error || !Array.isArray(data)) {
        publish({ status: 'offline' })
        return
      }
      // 刷新可能中断上一次增量写入，包括清空清单。只有读取成功后才允许续传。
      const server = restoreFavorites(data, cached.items, targetYear)
      const extended = data.some(row => row.favorite_key)
      const items = cached.pending ? [...cached.items] : server
      if (cached.pending) {
        for (const row of server) {
          if (!removed.has(favoriteSyncRowKey(row, extended)) && !items.some(item => isSameFavorite(item, row))) {
            items.push(row)
          }
        }
      }
      const additions = (guest?.favorites || []).filter(g => !items.some(item => isSameFavorite(item, g)))
      if (cached.pending || additions.length) return save([...items, ...additions])
      const local = writeStoredFavorites(storage, uid, items)
      const ordered = data.every(row => Number.isSafeInteger(row.metadata?.position) && row.metadata.position >= 0)
      publish({ favorites: items, status: ordered ? 'saved' : local ? 'local' : 'failed' })
    } catch {
      publish({ status: 'offline' })
    }
  }

  if (!saved && guest?.candidateStatus === 'unsaved') setCandidate(guest.candidate)

  return {
    load,
    setCandidate,
    setFavorites(update) {
      if (state.status === 'loading' || state.status === 'offline') return
      return save(typeof update === 'function' ? update(state.favorites) : update)
    },
    retry() {
      if (state.status === 'offline') return load()
      if (state.status === 'failed') return save(state.favorites)
    },
    dispose() { active = false }
  }
}
