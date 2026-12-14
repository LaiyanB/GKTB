import { matchesElectives } from './electives.js'
import {
  classifyRecord,
  DEFAULT_TARGET_YEAR,
  forecastRecord,
  pickSchoolRepresentative,
  sortTier
} from './predict.js'

export const DEFAULT_FILTERS = {
  province: '不限',
  city: '不限',
  major: '',
  publicOnly: false,
  noCoop: true,
  only985: false,
  only211: false,
  onlyDoubleFirstClass: false
}

export function normalizeFilters(raw = {}) {
  return {
    province: raw.province && raw.province !== '' ? raw.province : '不限',
    city: raw.city && raw.city !== '' ? raw.city : '不限',
    major: typeof raw.major === 'string' ? raw.major : '',
    publicOnly: Boolean(raw.publicOnly),
    noCoop: raw.noCoop === undefined ? true : Boolean(raw.noCoop),
    only985: Boolean(raw.only985),
    only211: Boolean(raw.only211),
    onlyDoubleFirstClass: Boolean(raw.onlyDoubleFirstClass)
  }
}

function serializeFilters(f) {
  return JSON.stringify([
    f.province,
    f.city,
    f.major.trim(),
    f.publicOnly,
    f.noCoop,
    f.only985,
    f.only211,
    f.onlyDoubleFirstClass
  ])
}

export function formatRegionText(province, city) {
  const hasProvince = Boolean(province && province !== '不限')
  const hasCity = Boolean(city && city !== '不限')
  if (hasProvince && hasCity) {
    return province === city ? province : `${province} · ${city}`
  }
  if (hasProvince) return province
  if (hasCity) return city
  return ''
}

/**
 * 预处理当前科类、排位与选科约束下的全量专业记录（完成预测与分档），
 * 使主页面计算与 0 结果救场试算复用同一套预测、分档与去重规则。
 */
export function prepareSubjectRecords({
  records,
  subject,
  rank,
  targetYear = DEFAULT_TARGET_YEAR,
  rankToScore,
  electives = []
}) {
  if (!Array.isArray(records) || records.length === 0 || !rank || typeof rankToScore !== 'function') {
    return []
  }

  return records
    .filter((item) => item && item.isCurrentActive !== false)
    .filter((item) => item.subject === subject)
    .filter((item) => matchesElectives(item.requirement, electives))
    .map((item) => {
      const forecast = forecastRecord(item, targetYear)
      const classified = classifyRecord(rank, forecast.predictedRank, rankToScore)
      return { ...item, ...forecast, ...classified }
    })
    .sort((a, b) => (a.predictedRank ?? Infinity) - (b.predictedRank ?? Infinity))
}

/**
 * 按当前筛选条件过滤已预处理记录，执行同校代表专业去重与冲/稳/保分档统计。
 */
export function evaluateRecommendations(preparedRecords, rawFilters = {}) {
  const filters = normalizeFilters(rawFilters)
  const majorQuery = filters.major.trim()

  const rows = preparedRecords
    .filter((item) => filters.province === '不限' || item.province === filters.province)
    .filter((item) => filters.city === '不限' || item.city === filters.city)
    .filter((item) => !majorQuery || (item.direction || '').includes(majorQuery) || (item.major || '').includes(majorQuery))
    .filter((item) => !filters.publicOnly || item.type === '公办')
    .filter((item) => !filters.noCoop || !item.coop)
    .filter((item) => !filters.only985 || item.is985)
    .filter((item) => !filters.only211 || item.is211)
    .filter((item) => !filters.onlyDoubleFirstClass || item.isDoubleFirstClass)

  const bySchool = new Map()
  for (const item of rows) {
    const schoolKey = item.displaySchool || item.school
    let list = bySchool.get(schoolKey)
    if (!list) {
      list = []
      bySchool.set(schoolKey, list)
    }
    list.push(item)
  }

  const deduped = []
  for (const list of bySchool.values()) {
    const representative = pickSchoolRepresentative(list)
    if (representative) deduped.push({ ...representative, matchedMajorCount: list.length })
  }
  deduped.sort((a, b) => (a.predictedRank ?? Infinity) - (b.predictedRank ?? Infinity))

  const grouped = {
    冲: sortTier(deduped.filter((item) => item.level === '冲'), '冲'),
    稳: sortTier(deduped.filter((item) => item.level === '稳'), '稳'),
    保: sortTier(deduped.filter((item) => item.level === '保'), '保')
  }

  const counts = {
    total: grouped.冲.length + grouped.稳.length + grouped.保.length,
    chong: grouped.冲.length,
    wen: grouped.稳.length,
    bao: grouped.保.length
  }

  return { rows, deduped, grouped, counts }
}

function buildSingleCandidates(current) {
  const candidates = []

  if (current.only985) {
    candidates.push({ key: 'only985', label: '取消「只看 985」', patch: { only985: false } })
  }
  if (current.only211) {
    candidates.push({ key: 'only211', label: '取消「只看 211」', patch: { only211: false } })
  }
  if (current.onlyDoubleFirstClass) {
    candidates.push({ key: 'onlyDoubleFirstClass', label: '取消「只看双一流」', patch: { onlyDoubleFirstClass: false } })
  }
  if (current.publicOnly) {
    candidates.push({ key: 'publicOnly', label: '取消「只看公办」', patch: { publicOnly: false } })
  }
  if (current.noCoop) {
    candidates.push({ key: 'noCoop', label: '取消「排除中外合作」', patch: { noCoop: false } })
  }
  if (current.major.trim()) {
    const kw = current.major.trim()
    candidates.push({ key: 'major', label: `取消专业「${kw}」`, patch: { major: '' } })
  }

  const hasProvince = current.province !== '不限'
  const hasCity = current.city !== '不限'

  if (hasProvince && hasCity) {
    if (current.province !== current.city) {
      candidates.push({
        key: 'city',
        label: `放宽至「${current.province}」全省`,
        patch: { city: '不限' }
      })
    }
    candidates.push({
      key: 'province',
      label: '取消地域限制（全国）',
      patch: { province: '不限', city: '不限' }
    })
  } else if (hasProvince) {
    candidates.push({
      key: 'province',
      label: `取消省份「${current.province}」`,
      patch: { province: '不限', city: '不限' }
    })
  } else if (hasCity) {
    candidates.push({
      key: 'city',
      label: `取消城市「${current.city}」`,
      patch: { city: '不限' }
    })
  }

  return candidates
}

function buildComboCandidates(current) {
  const candidates = []
  const regionText = formatRegionText(current.province, current.city)
  const majorTrimmed = current.major.trim()

  if (regionText) {
    candidates.push({
      key: 'keep_region',
      label: `保留「${regionText}」，清空其他筛选`,
      nextFilters: {
        ...DEFAULT_FILTERS,
        province: current.province,
        city: current.city
      }
    })
    if (current.noCoop) {
      candidates.push({
        key: 'keep_region_allow_coop',
        label: `保留「${regionText}」，放开其他筛选（含中外合作）`,
        nextFilters: {
          ...DEFAULT_FILTERS,
          province: current.province,
          city: current.city,
          noCoop: false
        },
        fallbackOnly: true
      })
    }
  }

  if (majorTrimmed) {
    candidates.push({
      key: 'keep_major',
      label: `保留专业「${majorTrimmed}」，清空其他筛选`,
      nextFilters: {
        ...DEFAULT_FILTERS,
        major: majorTrimmed
      }
    })
    if (current.noCoop) {
      candidates.push({
        key: 'keep_major_allow_coop',
        label: `保留专业「${majorTrimmed}」，放开其他筛选（含中外合作）`,
        nextFilters: {
          ...DEFAULT_FILTERS,
          major: majorTrimmed,
          noCoop: false
        },
        fallbackOnly: true
      })
    }
  }

  candidates.push({
    key: 'reset_all',
    label: '重置全部筛选',
    nextFilters: { ...DEFAULT_FILTERS }
  })

  candidates.push({
    key: 'reset_all_allow_coop',
    label: '放开全部筛选（含中外合作）',
    nextFilters: { ...DEFAULT_FILTERS, noCoop: false },
    fallbackOnly: true
  })

  return candidates
}

function evaluateCandidates(prepared, current, candidates) {
  const currentSig = serializeFilters(current)
  const seen = new Set([currentSig])
  const passing = []

  for (const cand of candidates) {
    const nextFilters = normalizeFilters(cand.nextFilters || { ...current, ...cand.patch })
    const sig = serializeFilters(nextFilters)
    if (seen.has(sig)) continue
    seen.add(sig)

    const { counts } = evaluateRecommendations(prepared, nextFilters)
    if (counts.total > 0) {
      passing.push({
        key: cand.key,
        label: cand.label,
        patch: cand.patch || nextFilters,
        nextFilters,
        restoredCount: counts.total,
        counts,
        fallbackOnly: Boolean(cand.fallbackOnly)
      })
    }
  }

  return passing
}

/**
 * 当推荐结果为 0 所时，基于真实数据与主页面完全一致的分档/去重逻辑试算救场方案。
 * 严格保证：绝不返回放宽后仍然为 0 所的选项。
 */
export function computeFilterRecovery({
  records,
  preparedRecords,
  subject,
  rank,
  targetYear = DEFAULT_TARGET_YEAR,
  rankToScore,
  electives = [],
  filters = {}
}) {
  const prepared = Array.isArray(preparedRecords)
    ? preparedRecords
    : prepareSubjectRecords({ records, subject, rank, targetYear, rankToScore, electives })

  const current = normalizeFilters(filters)
  if (!rank || typeof rankToScore !== 'function' || prepared.length === 0) {
    return { tier: 'none', currentCount: 0, suggestions: [] }
  }

  const currentEval = evaluateRecommendations(prepared, current)
  if (currentEval.counts.total > 0) {
    return { tier: 'none', currentCount: currentEval.counts.total, suggestions: [] }
  }

  // 第一层：单条件放宽（最多返回前 3 个，按 restoredCount 降序）
  const singleRaw = evaluateCandidates(prepared, current, buildSingleCandidates(current))
  const citySuggestion = singleRaw.find((item) => item.key === 'city')
  const singlePassing = singleRaw
    .filter((item) => !(item.key === 'province' && citySuggestion && item.restoredCount === citySuggestion.restoredCount))
    .sort((a, b) => b.restoredCount - a.restoredCount)
    .slice(0, 3)

  if (singlePassing.length > 0) {
    return {
      tier: 'single',
      currentCount: 0,
      suggestions: singlePassing.map(({ fallbackOnly, ...rest }) => rest)
    }
  }

  // 第二层：多条件组合兜底
  const comboAll = evaluateCandidates(prepared, current, buildComboCandidates(current))
  const primaryCombos = comboAll.filter((item) => !item.fallbackOnly)
  const selectedCombos = (primaryCombos.length > 0 ? primaryCombos : comboAll)
    .sort((a, b) => b.restoredCount - a.restoredCount)
    .slice(0, 3)

  if (selectedCombos.length > 0) {
    return {
      tier: 'combo',
      currentCount: 0,
      suggestions: selectedCombos.map(({ fallbackOnly, ...rest }) => rest)
    }
  }

  return { tier: 'none', currentCount: 0, suggestions: [] }
}
