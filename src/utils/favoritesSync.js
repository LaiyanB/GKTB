/**
 * 收藏夹唯一身份与安全增量同步工具：
 * 1. 区分院校关注（school）、专业组志愿（group）和旧专业收藏（major）；
 * 2. 采用双层专业收藏身份：
 *    - stableMajorKey（跨年稳定业务身份，不含易变 groupCode）
 *    - favoriteKey（当年完整唯一键，包含独立分校 displaySchool、科类、组号/完整记录 ID，解决哈工大本部与深圳同名专业互相取消及同校多专业组碰撞）
 * 3. 按用户 ID 隔离 localStorage，兼容旧版无 favorite_key/metadata 的历史收藏；
 * 4. 增量同步自动探测 Supabase 是否已执行 migrate-favorites-key.sql：
 *    - 已迁移：写入 favorite_key + metadata JSONB，精准按 favorite_key 增量比对；
 *    - 未迁移：自动降级为既有 5 列写入（school 存 displaySchool 避免分校冲突），保证线上零中断。
 */

export const LEGACY_FAVORITES_STORAGE_KEY = 'favorites'

// 未确认数量时不返回 0，避免把仍在读取或读取失败的收藏展示为空清单。
export function getFavoritesSummary(status, favorites) {
  if (status === 'loading') return { count: null, message: '收藏加载中…' }
  if (status === 'error') return { count: null, message: '收藏加载失败' }
  return { count: favorites.length, message: null }
}

export function favoritesStorageKey(uid) {
  return uid ? `favorites:${uid}` : LEGACY_FAVORITES_STORAGE_KEY
}

function cleanStr(val) {
  return String(val ?? '').trim()
}

function normalizeGroupForKey(rawGroup) {
  return cleanStr(rawGroup)
    .replace(/[（()）\s]/g, '')
    .replace(/专业组$|组$/g, '')
}

export function getFavoriteDisplaySchool(item) {
  if (!item) return ''
  const meta = item.metadata && typeof item.metadata === 'object' ? item.metadata : null
  const ds = cleanStr(item.displaySchool || item.display_school || meta?.displaySchool)
  if (ds) return ds
  const school = cleanStr(item.school)
  const branch = cleanStr(item.branchCampus || item.branch_campus || meta?.branchCampus)
  if (branch && school && !school.includes(branch)) {
    return `${school}（${branch}）`
  }
  return school
}

export function getFavoriteKind(item) {
  if (!item) return 'major'
  const meta = item.metadata && typeof item.metadata === 'object' ? item.metadata : null
  const explicit = item.kind || meta?.kind
  if (explicit === 'group') return 'group'
  if (explicit === 'school' || explicit === 'major') return explicit
  const existingKey = cleanStr(item.favoriteKey || item.favorite_key)
  if (existingKey.startsWith('group::')) return 'group'
  if (existingKey.startsWith('school::')) return 'school'
  if (existingKey.startsWith('major::') || existingKey.startsWith('legacy::')) return 'major'
  // 院校搜索条目不含 major 字段，而专业条目均有非空 major
  return cleanStr(item.major) ? 'major' : 'school'
}

/**
 * 第一层：稳定专业收藏身份（不含跨年易变的 groupCode，便于来年重匹配）
 */
export function buildStableMajorKey(item) {
  const meta = item?.metadata && typeof item.metadata === 'object' ? item.metadata : null
  const displaySchool = getFavoriteDisplaySchool(item)
  const subject = cleanStr(item?.subject || meta?.subject)
  const batch = cleanStr(item?.batch || meta?.batch)
  const round = cleanStr(item?.round || meta?.round)
  const major = cleanStr(item?.major)
  const specialProgram = cleanStr(item?.specialProgram || meta?.specialProgram)
  return ['major', subject, batch, round, displaySchool, major, specialProgram].join('::')
}

/**
 * 完整唯一收藏键（区分院校/专业、独立分校、科类、专业组与方向）
 */
export function buildFavoriteKey(item) {
  if (!item) return ''
  const preset = cleanStr(item.favoriteKey || item.favorite_key)
  if (preset) return preset

  const kind = getFavoriteKind(item)
  const displaySchool = getFavoriteDisplaySchool(item)
  if (kind === 'school') {
    return `school::${displaySchool}`
  }

  const meta = item.metadata && typeof item.metadata === 'object' ? item.metadata : null
  const recordId = cleanStr(item.recordId || meta?.recordId || (typeof item.id === 'string' && item.id.includes('::') ? item.id : ''))
  if (kind === 'group') {
    return ['group', item.targetYear ?? meta?.targetYear, item.subject || meta?.subject,
      item.batch || meta?.batch, item.round || meta?.round, displaySchool,
      normalizeGroupForKey(item.groupCode || item.group || meta?.groupCode)].join('::')
  }
  if (recordId) {
    return `major::${recordId}`
  }

  const major = cleanStr(item.major)
  const subject = cleanStr(item.subject || meta?.subject)
  const groupCode = normalizeGroupForKey(item.groupCode || item.group || meta?.groupCode || meta?.group)
  const specialProgram = cleanStr(item.specialProgram || meta?.specialProgram)

  if (subject || groupCode || specialProgram) {
    return ['major', subject, displaySchool, groupCode, major, specialProgram].join('::')
  }

  // 兼容旧版 5 列 Supabase / 旧 localStorage 仅存 (school, major) 的历史收藏
  return `legacy::${displaySchool}::${major}`
}

/**
 * 将来自推荐卡、院校搜索、localStorage 或 Supabase 的收藏记录统一规范化
 */
export function normalizeFavoriteEntry(raw, defaults = {}) {
  if (!raw || typeof raw !== 'object') return null
  // 未迁移的五列表用 major 保存组键，note 封装快照及原备注。
  if (!raw.metadata && raw.major?.startsWith?.('group::') && raw.note?.startsWith?.('group-v1:')) {
    try {
      const saved = JSON.parse(raw.note.slice('group-v1:'.length))
      if (saved.kind === 'group' && saved.favoriteKey === raw.major) raw = saved
    } catch { /* 保留损坏的旧记录供用户核对 */ }
  }
  const meta = raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : {}
  const kind = getFavoriteKind(raw)
  const displaySchool = getFavoriteDisplaySchool(raw)
  if (!displaySchool) return null

  const baseSchool = cleanStr(raw.baseSchool || raw.base_school || meta.baseSchool || raw.school) || displaySchool
  const branchCampus = cleanStr(raw.branchCampus || raw.branch_campus || meta.branchCampus)
  const campus = cleanStr(raw.campus || meta.campus)
  const subject = cleanStr(raw.subject || meta.subject)
  const batch = cleanStr(raw.batch || meta.batch)
  const round = cleanStr(raw.round || meta.round)
  const group = cleanStr(raw.group || meta.group)
  const groupCode = normalizeGroupForKey(raw.groupCode || meta.groupCode || group)
  const major = kind === 'school' ? '' : cleanStr(raw.major)
  const specialProgram = cleanStr(raw.specialProgram || meta.specialProgram)
  const recordId = cleanStr(
    raw.recordId || meta.recordId || (typeof raw.id === 'string' && raw.id.includes('::') ? raw.id : '')
  )

  const entry = {
    kind,
    favoriteKey: '',
    stableMajorKey: kind === 'major' ? buildStableMajorKey({
      ...raw,
      displaySchool,
      subject,
      batch,
      round,
      major,
      specialProgram
    }) : '',
    recordId,
    school: displaySchool,
    baseSchool,
    displaySchool,
    branchCampus,
    campus,
    subject,
    batch,
    round,
    group,
    groupCode,
    major,
    specialProgram,
    majors: raw.majors ?? meta.majors ?? [],
    requirement: cleanStr(raw.requirement || meta.requirement),
    tuition: cleanStr(raw.tuition || meta.tuition),
    city: cleanStr(raw.city || meta.city),
    province: cleanStr(raw.province || meta.province),
    level: raw.level ?? meta.level ?? null,
    note: raw.note ?? null,
    is985: Boolean(raw.is985 ?? raw.is_985 ?? meta.is985),
    is211: Boolean(raw.is211 ?? raw.is_211 ?? meta.is211),
    isDoubleFirstClass: Boolean(raw.isDoubleFirstClass ?? raw.is_double_first_class ?? meta.isDoubleFirstClass),
    admissionYear: raw.admissionYear ?? raw.latestYear ?? meta.admissionYear ?? null,
    targetYear: raw.targetYear ?? meta.targetYear ?? defaults.targetYear ?? null,
    dataYears: Array.isArray(raw.dataYears) ? raw.dataYears : (Array.isArray(meta.dataYears) ? meta.dataYears : null),
    ranks: raw.ranks && typeof raw.ranks === 'object' ? raw.ranks : (meta.ranks && typeof meta.ranks === 'object' ? meta.ranks : null),
    predictedRank: raw.predictedRank ?? meta.predictedRank ?? null
  }

  entry.favoriteKey = buildFavoriteKey({ ...raw, ...entry })
  return entry
}

export function normalizeFavoritesList(list, defaults = {}) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const raw of list) {
    const entry = normalizeFavoriteEntry(raw, defaults)
    if (!entry || !entry.favoriteKey || seen.has(entry.favoriteKey)) continue
    seen.add(entry.favoriteKey)
    out.push(entry)
  }
  return out
}

/**
 * 判断两条收藏是否指向同一对象：
 * - 优先精确匹配 favoriteKey；
 * - 仅当一侧为旧版 legacy 收藏且另一侧为同独立校名 + 同专业名的专业收藏时桥接匹配，绝不跨院校/专业类型误匹配。
 */
export function isSameFavorite(existing, target) {
  if (!existing || !target) return false
  const k1 = buildFavoriteKey(existing)
  const k2 = buildFavoriteKey(target)
  if (k1 && k2 && k1 === k2) return true

  const kind1 = getFavoriteKind(existing)
  const kind2 = getFavoriteKind(target)
  if (kind1 !== kind2 || kind1 !== 'major') return false

  if (k1.startsWith('legacy::') || k2.startsWith('legacy::')) {
    return (
      getFavoriteDisplaySchool(existing) === getFavoriteDisplaySchool(target) &&
      cleanStr(existing.major) === cleanStr(target.major)
    )
  }

  return false
}

export function favoriteSyncRowKey(item, useExtendedKey = false) {
  if (useExtendedKey) {
    return buildFavoriteKey(item)
  }
  const school = getFavoriteDisplaySchool(item)
  if (getFavoriteKind(item) === 'group') return `${school}::${buildFavoriteKey(item)}`
  const major = getFavoriteKind(item) === 'school' ? '' : cleanStr(item?.major)
  return `${school}::${major}`
}

export function buildFavoriteMetadata(entry) {
  return {
    kind: entry.kind,
    stableMajorKey: entry.stableMajorKey || '',
    recordId: entry.recordId || '',
    baseSchool: entry.baseSchool || entry.school,
    displaySchool: entry.displaySchool || entry.school,
    branchCampus: entry.branchCampus || '',
    campus: entry.campus || '',
    subject: entry.subject || '',
    batch: entry.batch || '',
    round: entry.round || '',
    group: entry.group || '',
    groupCode: entry.groupCode || '',
    majors: entry.majors,
    requirement: entry.requirement,
    tuition: entry.tuition,
    specialProgram: entry.specialProgram || '',
    city: entry.city || '',
    province: entry.province || '',
    is985: Boolean(entry.is985),
    is211: Boolean(entry.is211),
    isDoubleFirstClass: Boolean(entry.isDoubleFirstClass),
    admissionYear: entry.admissionYear ?? null,
    targetYear: entry.targetYear ?? null,
    dataYears: entry.dataYears || null,
    ranks: entry.ranks || null,
    predictedRank: entry.predictedRank ?? null
  }
}

// 账号缓存不回退到没有归属信息的旧版公共 favorites 键。
export function readStoredFavorites(storage, uid) {
  const empty = { items: [], pending: false }
  if (!uid) return empty
  try {
    const data = JSON.parse(storage.getItem(favoritesStorageKey(uid)))
    if (Array.isArray(data)) return { items: normalizeFavoritesList(data), pending: false }
    if (data?.version === 1 && Array.isArray(data.items)) {
      const items = normalizeFavoritesList(data.items)
      if (items.length === data.items.length) {
        const removed = Array.isArray(data.removed) ? data.removed : []
        return { items, pending: data.pending === true, removed }
      }
    }
  } catch {
    // 缓存不可用时仍可从云端加载。
  }
  return empty
}

export function writeStoredFavorites(storage, uid, items, removed = null) {
  if (!storage || !uid || !Array.isArray(items)) return false
  try {
    storage.setItem(favoritesStorageKey(uid), JSON.stringify({ version: 1, items, pending: removed !== null, removed }))
    return true
  } catch {
    return false
  }
}

// 在规范化丢弃 metadata 之前恢复顺序。旧表只认院校和专业，未排序的新行追加在末尾。
export function restoreFavorites(rows, cached, targetYear) {
  const hasPosition = rows.some(row => Number.isSafeInteger(row.metadata?.position) && row.metadata.position >= 0)
  const extended = rows.some(row => row.favorite_key)
  const order = new Map(cached.map((item, i) => [favoriteSyncRowKey(item, extended), i]))
  function position(row) {
    if (!hasPosition) return order.get(favoriteSyncRowKey(row, extended)) ?? Infinity
    const index = row.metadata?.position
    return Number.isSafeInteger(index) && index >= 0 ? index : Infinity
  }
  return normalizeFavoritesList([...rows].sort((a, b) => position(a) - position(b)), { targetYear })
}

// PostgreSQL JSONB 返回的对象键顺序可能与写入时不同。
function sameMetadata(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  return Array.isArray(a) === Array.isArray(b) &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(key => Object.hasOwn(b, key) && sameMetadata(a[key], b[key]))
}

function isMissingExtendedColumnError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`
  if (code === '42703' || code === 'PGRST204') return true
  return /favorite_key|metadata/.test(msg) && /column|schema|does not exist|Could not find/i.test(msg)
}

/**
 * 计算服务端现有行与本地期望收藏的增量变更：
 * - toInsert: 服务端不存在的新增收藏
 * - toUpdate: 同键但 level / note / favorite_key / metadata 发生变化的收藏（按服务端 row.id 更新）
 * - toDeleteIds: 仅在本地移除的旧服务端行 ID
 */
export function diffFavoriteRows(existingServerRows, desiredItems, uid, options = {}) {
  const useExtendedColumns = Boolean(options.useExtendedColumns)
  const serverByKey = new Map()
  const duplicateServerIds = []

  for (const row of existingServerRows || []) {
    const key = favoriteSyncRowKey(row, useExtendedColumns)
    if (!serverByKey.has(key)) {
      serverByKey.set(key, row)
    } else if (row.id != null) {
      duplicateServerIds.push(row.id)
    }
  }

  const desiredByKey = new Map()
  for (const rawItem of desiredItems || []) {
    const entry = normalizeFavoriteEntry(rawItem)
    if (!entry) continue
    const key = favoriteSyncRowKey(entry, useExtendedColumns)
    if (desiredByKey.has(key)) continue

    const baseRow = {
      user_id: uid,
      school: entry.displaySchool,
      major: entry.kind === 'school' ? null : (entry.major || null),
      level: entry.level || null,
      note: entry.note || null
    }
    if (useExtendedColumns) {
      baseRow.favorite_key = entry.favoriteKey
      baseRow.metadata = { ...buildFavoriteMetadata(entry), position: desiredByKey.size }
    } else if (entry.kind === 'group') {
      baseRow.major = entry.favoriteKey
      baseRow.note = `group-v1:${JSON.stringify({ ...entry, position: desiredByKey.size })}`
    }
    desiredByKey.set(key, baseRow)
  }

  const toInsert = []
  const toUpdate = []
  const toDeleteIds = [...duplicateServerIds]

  for (const [key, desired] of desiredByKey.entries()) {
    const existing = serverByKey.get(key)
    if (!existing) {
      toInsert.push(desired)
      continue
    }

    const baseChanged =
      (existing.school || '') !== desired.school ||
      (existing.major || null) !== desired.major ||
      (existing.level || null) !== desired.level ||
      (existing.note || null) !== desired.note

    const extChanged = useExtendedColumns && (
      (existing.favorite_key || null) !== desired.favorite_key ||
      !sameMetadata(existing.metadata, desired.metadata)
    )

    if ((baseChanged || extChanged) && existing.id != null) {
      const patch = {
        school: desired.school,
        major: desired.major,
        level: desired.level,
        note: desired.note
      }
      if (useExtendedColumns) {
        patch.favorite_key = desired.favorite_key
        patch.metadata = desired.metadata
      }
      toUpdate.push({ id: existing.id, patch })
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
 * - 自动探测是否已存在 favorite_key / metadata 列，未迁移时平滑降级到既有 5 列（school 存独立 displaySchool）；
 * - 先查询现有行；查询失败直接中止，不改动数据库；
 * - 先执行 insert / update；任意一步失败立即中止，绝不执行 delete；
 * - 仅在新增与更新全部成功后，才按 row.id 精准删除被移除的记录。
 */
export async function syncFavoritesIncrementally(supabaseClient, uid, desiredItems) {
  if (!supabaseClient || !uid) return { ok: false, error: new Error('Missing supabase client or user id') }

  let useExtendedColumns = true
  let existingRes = await supabaseClient
    .from('favorites')
    .select('id, school, major, level, note, favorite_key, metadata')
    .eq('user_id', uid)

  if (existingRes.error && isMissingExtendedColumnError(existingRes.error)) {
    useExtendedColumns = false
    existingRes = await supabaseClient
      .from('favorites')
      .select('id, school, major, level, note')
      .eq('user_id', uid)
  }

  if (existingRes.error) {
    return { ok: false, stage: 'select', error: existingRes.error }
  }

  const { toInsert, toUpdate, toDeleteIds } = diffFavoriteRows(
    existingRes.data || [],
    desiredItems,
    uid,
    { useExtendedColumns }
  )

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
    useExtendedColumns,
    inserted: toInsert.length,
    updated: toUpdate.length,
    deleted: toDeleteIds.length
  }
}
