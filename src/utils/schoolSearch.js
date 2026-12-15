// 院校搜索：除院校名外，也按院校所在省/市召回（如「湛江」应召回湛江全部院校）。
// 搜索不依赖 UI，便于单元测试直接验证。

export function normalizeSchoolQuery(query) {
  return String(query == null ? '' : query).trim().toLowerCase()
}

function nameMatchRank(school, query) {
  const name = String(school.school || '').toLowerCase()
  const base = String(school.base_school || '').toLowerCase()
  if (name === query) return 0
  if (name.startsWith(query)) return 1
  if (name.includes(query)) return 2
  if (base && base.includes(query)) return 2
  return -1
}

function placeMatchRank(school, query) {
  const city = String(school.city || '').toLowerCase()
  const province = String(school.province || '').toLowerCase()
  if (city === query) return 0
  if (city.includes(query)) return 1
  if (province.includes(query)) return 2
  return -1
}

/**
 * 按院校名或院校所在地搜索院校。
 * 返回 [{ school, matchType: 'name' | 'city' }]，院校名命中排在所在地命中之前。
 * 不设条数上限：输入「湛江」「广州」等城市名时须召回该市全部本地院校。
 */
export function searchSchools(schools, query) {
  const q = normalizeSchoolQuery(query)
  if (!q) return []

  const matches = []
  for (const school of Array.isArray(schools) ? schools : []) {
    if (!school || !school.school) continue
    const nameRank = nameMatchRank(school, q)
    if (nameRank >= 0) {
      matches.push({ school, matchType: 'name', rank: nameRank })
      continue
    }
    const placeRank = placeMatchRank(school, q)
    if (placeRank >= 0) {
      matches.push({ school, matchType: 'city', rank: placeRank })
    }
  }

  matches.sort((a, b) => {
    if (a.matchType !== b.matchType) return a.matchType === 'name' ? -1 : 1
    if (a.rank !== b.rank) return a.rank - b.rank
    return String(a.school.school).localeCompare(String(b.school.school), 'zh-CN')
  })

  return matches.map(function (item) {
    return { school: item.school, matchType: item.matchType }
  })
}

function uniqueRequirements(list) {
  const seen = new Set()
  const out = []
  for (const value of Array.isArray(list) ? list : []) {
    const text = String(value || '').replace(/\s+/g, '').trim()
    if (text && !seen.has(text)) {
      seen.add(text)
      out.push(text)
    }
  }
  return out
}

/**
 * 把院校的选科要求数组压缩成卡片上可读的一行（物理/历史各取第一项代表，其余标数量）。
 */
export function summarizeRequirements(requirements) {
  if (!requirements) return ''
  const parts = []
  for (const subject of ['physics', 'history']) {
    const list = uniqueRequirements(requirements[subject])
    if (list.length === 0) continue
    const label = subject === 'physics' ? '物理' : '历史'
    const head = list[0]
    parts.push(list.length > 1 ? `${label}：${head} 等 ${list.length} 种` : `${label}：${head}`)
  }
  return parts.join('；')
}
