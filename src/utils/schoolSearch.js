// 院校搜索：支持校名（含全半角/空格/括号等价写法）与院校所在省/市（含官方行政后缀别名）召回。
// 搜索不依赖 UI，便于单元测试直接验证；不同分校/校区保持独立展示，不因兼容格式合并。

const MUNICIPALITIES = new Set(['北京', '上海', '天津', '重庆'])

const PROVINCE_OFFICIAL_ALIASES = {
  内蒙古: ['内蒙古自治区'],
  广西: ['广西壮族自治区'],
  西藏: ['西藏自治区'],
  宁夏: ['宁夏回族自治区'],
  新疆: ['新疆维吾尔自治区'],
  香港: ['香港特别行政区'],
  澳门: ['澳门特别行政区']
}

const CITY_SUFFIX_RE = /(?:市|地区|盟|自治州|县|区)$/

/**
 * 归一化搜索文本：
 * - NFKC 统一全半角字符与全角空格/括号（如「（深圳）」→「(深圳)」）；
 * - 统一常见中文括号【】〔〕［］为半角 ()；
 * - 折叠空白字符并转小写。
 */
export function normalizeSchoolQuery(query) {
  return String(query == null ? '' : query)
    .normalize('NFKC')
    .replace(/[【〔［「『]/g, '(')
    .replace(/[】〕］」』]/g, ')')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function compactSearchKey(text) {
  return normalizeSchoolQuery(text).replace(/[\s()·\-—_]/g, '')
}

function buildCityAliases(rawCity) {
  const city = normalizeSchoolQuery(rawCity)
  if (!city) return []
  const aliases = new Set([city])
  if (!CITY_SUFFIX_RE.test(city)) {
    aliases.add(`${city}市`)
  } else {
    const stripped = city.replace(/(?:市|地区|盟)$/, '')
    if (stripped && stripped.length >= 2) aliases.add(stripped)
  }
  return [...aliases]
}

function buildProvinceAliases(rawProvince) {
  const province = normalizeSchoolQuery(rawProvince)
  if (!province) return []
  const aliases = new Set([province])
  if (MUNICIPALITIES.has(province)) {
    aliases.add(`${province}市`)
  } else if (PROVINCE_OFFICIAL_ALIASES[province]) {
    for (const alias of PROVINCE_OFFICIAL_ALIASES[province]) aliases.add(alias)
  } else if (!/[省市]$/.test(province) && province !== '马来西亚') {
    aliases.add(`${province}省`)
  }
  return [...aliases]
}

function nameMatchRank(school, query, compactQuery) {
  const name = normalizeSchoolQuery(school.school || '')
  const compactName = compactSearchKey(school.school || '')
  const base = normalizeSchoolQuery(school.base_school || '')
  const compactBase = compactSearchKey(school.base_school || '')

  if (name === query || (compactQuery && compactName === compactQuery)) return 0
  if (name.startsWith(query) || (compactQuery && compactName.startsWith(compactQuery))) return 1
  if (name.includes(query) || (compactQuery && compactName.includes(compactQuery))) return 2
  if (base && (base.includes(query) || (compactQuery && compactBase.includes(compactQuery)))) return 2
  return -1
}

function placeMatchRank(school, query, compactQuery) {
  const cityAliases = buildCityAliases(school.city)
  for (const alias of cityAliases) {
    if (alias === query || (compactQuery && alias === compactQuery)) return 0
  }
  for (const alias of cityAliases) {
    if (alias.includes(query) || (compactQuery && alias.includes(compactQuery))) return 1
  }

  const provinceAliases = buildProvinceAliases(school.province)
  for (const alias of provinceAliases) {
    if (alias === query || (compactQuery && alias === compactQuery)) return 2
  }
  for (const alias of provinceAliases) {
    if (alias.includes(query) || (compactQuery && alias.includes(compactQuery))) return 2
  }
  return -1
}

/**
 * 按院校名或院校所在地搜索院校。
 * 返回 [{ school, matchType: 'name' | 'city' }]，院校名命中排在所在地命中之前。
 * 不设条数上限：输入「湛江」「湛江市」「广州」「广州市」等城市名时须召回该市全部本地院校。
 */
export function searchSchools(schools, query) {
  const q = normalizeSchoolQuery(query)
  const compactQ = compactSearchKey(query)
  if (!q || !compactQ) return []

  const matches = []
  for (const school of Array.isArray(schools) ? schools : []) {
    if (!school || !school.school) continue
    const nameRank = nameMatchRank(school, q, compactQ)
    if (nameRank >= 0) {
      matches.push({ school, matchType: 'name', rank: nameRank })
      continue
    }
    const placeRank = placeMatchRank(school, q, compactQ)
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
