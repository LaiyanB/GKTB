import { candidateCounts } from '../data'

export function formatNumber(value) {
  return Number(value || 0).toLocaleString('zh-CN')
}

export function formatPercent(value) {
  return `${(Number(value || 0) * 100).toFixed(2)}%`
}

/**
 * 排位趋势方向
 * 正值（排位数变大）= 竞争减弱 ↑；负值（排位数变小）= 竞争加剧 ↓
 */
export function computeTrend(yearRanks, dataYears) {
  var years = (dataYears && dataYears.length >= 2)
    ? dataYears.slice().sort(function (a, b) { return b - a })
    : Object.keys(yearRanks).map(Number).sort(function (a, b) { return b - a })
  if (years.length < 2) return { direction: 'flat', diff: 0, label: '数据不足' }

  var latest = Number(yearRanks[years[0]])
  var prev = Number(yearRanks[years[1]])
  if (!latest || !prev) return { direction: 'flat', diff: 0, label: '→ 基本稳定' }
  var diff = latest - prev
  var pct = diff / prev

  if (pct > 0.02) return { direction: 'up', diff: Math.abs(diff), label: '↑ 排位上升 ' + formatNumber(Math.abs(diff)) }
  if (pct < -0.02) return { direction: 'down', diff: Math.abs(diff), label: '↓ 排位下降 ' + formatNumber(Math.abs(diff)) }
  return { direction: 'flat', diff: 0, label: '→ 基本稳定' }
}

function rankRate(rank, subject, year) {
  const count = candidateCounts[subject]?.[year]
  return count ? rank / count : 0
}

function normalizeWeights(weights, length) {
  const selected = weights.slice(0, length)
  const total = selected.reduce((sum, item) => sum + item, 0)
  return selected.map((item) => item / total)
}

export function forecastRecord(record) {
  const baselineWeights = [0.78, 0.14, 0.06, 0.02]
  const trendWeights = [0.8, 0.15, 0.05]
  const availableYears = [2024, 2023, 2022, 2021].filter((year) => Number(record.ranks?.[year]) > 0)

  if (availableYears.length === 0) {
    return {
      predictedRate: 0,
      predictedRank: 999999,
      latestRate: 0,
      rateChange: 0,
      dataYears: []
    }
  }

  const ranks = availableYears.map((year) => record.ranks[year])
  const weights = normalizeWeights(baselineWeights, ranks.length)
  const baseline = ranks.reduce((sum, current, index) => sum + current * weights[index], 0)

  let trend = 0
  const trendPairs = Math.min(ranks.length - 1, trendWeights.length)
  for (let index = 0; index < trendPairs; index += 1) {
    trend += (ranks[index] - ranks[index + 1]) * trendWeights[index]
  }

  const predictedRank = Math.max(1, Math.round(baseline + trend * 0.2))

  const rateForYear = (year) => {
    const count = candidateCounts[record.subject]?.[year]
    return count ? record.ranks[year] / count : 0
  }
  const predictedRate = candidateCounts[record.subject]?.[2025]
    ? predictedRank / candidateCounts[record.subject][2025]
    : 0
  const latestRate = rateForYear(availableYears[0])
  const rateChange = availableYears.length > 1
    ? rateForYear(availableYears[0]) - rateForYear(availableYears[1])
    : 0

  return {
    predictedRate,
    predictedRank,
    latestRate,
    rateChange,
    dataYears: availableYears
  }
}

/**
 * 冲稳保分档阈值（主规则，按等效分数差）。
 * scoreDiff = 院校预测位次对应的等效分 - 考生位次对应的等效分（均用最新一分一段表换算）
 *   正值：院校线高于考生（更难）；负值：院校线低于考生（更稳）。
 *
 * 之所以按分数差而不是位次比例分档：位次比例在不同分数段代表的分差差异极大，
 * 例如位次 ×2 在 670 分段只差约 8 分，在 500 分段却差约 80 分。
 *
 * 以物理类 580 分（2024 位次 37,892）为例：
 *   险：院校等效分 > 595，几乎不可能录取（如北大约 689 分），不进入推荐
 *   冲：院校等效分 584 ~ 595（录取概率约 7% ~ 29%）
 *   稳：院校等效分 572 ~ 583
 *   保：院校等效分 550 ~ 571
 *   垫：院校等效分 < 550，分数浪费严重，不进入推荐
 */
export const SCORE_TIER_THRESHOLDS = {
  reachMax: 15,  // 冲 上限：院校线比考生高 15 分以上即为「险」
  stableMax: 3,  // 稳 / 冲 分界
  safeMin: -8,   // 稳 / 保 分界
  floorMin: -30  // 保 下限：院校线比考生低 30 分以上即为「垫」
}

/**
 * 兜底规则（一分一段表不可用时），按位次相对差。
 * diffRate = (考生位次 - 院校预测位次) / 院校预测位次
 */
export const TIER_THRESHOLDS = {
  reachMax: 0.6,   // 冲 上限：超过即为「险」
  stableMax: 0.25, // 稳 / 冲 分界
  safeMin: -0.25,  // 稳 / 保 分界
  floorMin: -0.5   // 保 下限：低于即为「垫」（院校预测位次超过考生位次 2 倍）
}

/** 进入冲稳保推荐清单的档位 */
export const RECOMMENDED_LEVELS = ['冲', '稳', '保']

function levelOf(diff, t) {
  if (diff < t.floorMin) return { level: '垫', risk: '极低' }
  if (diff <= t.safeMin) return { level: '保', risk: '较低' }
  if (diff <= t.stableMax) return { level: '稳', risk: '中等' }
  if (diff <= t.reachMax) return { level: '冲', risk: '偏高' }
  return { level: '险', risk: '极高' }
}

/**
 * @param {number|string} userRank 考生位次
 * @param {number} predictedRank 院校（专业）预测位次
 * @param {(rank: number) => number|null} [rankToScore] 位次 → 等效分换算函数；
 *   提供时按分数差分档，否则退回位次相对差分档
 */
export function classifyRecord(userRank, predictedRank, rankToScore) {
  const rank = Number(userRank || 0)
  if (!(rank > 0) || !(predictedRank > 0)) {
    return { level: null, risk: '—', diffRate: 0, scoreDiff: null, probability: 0 }
  }

  const minP = 0.05, maxP = 0.95
  const diffRate = (rank - predictedRank) / Math.max(predictedRank, 1)

  const userScore = typeof rankToScore === 'function' ? rankToScore(rank) : null
  const schoolScore = typeof rankToScore === 'function' ? rankToScore(predictedRank) : null

  if (userScore != null && schoolScore != null) {
    const scoreDiff = schoolScore - userScore
    const prob = minP + (maxP - minP) / (1 + Math.exp(scoreDiff / 4))
    return { ...levelOf(scoreDiff, SCORE_TIER_THRESHOLDS), diffRate, scoreDiff, probability: Math.round(prob * 100) }
  }

  const prob = minP + (maxP - minP) / (1 + Math.exp(3 * diffRate))
  return { ...levelOf(diffRate, TIER_THRESHOLDS), diffRate, scoreDiff: null, probability: Math.round(prob * 100) }
}

/**
 * 同一院校有多个专业（组）时，挑选一个代表记录用于院校级别的冲稳保判断。
 *
 * 规则：
 * 1. 优先普通类专业，排除预科、专项计划、少数民族、定向、中外合作等有报考资格限制或特殊收费的项目；
 * 2. 优先有最近年份数据的专业，避免已停招的旧专业干扰；
 * 3. 取其中预测位次最大（最容易录取）的专业 —— 代表「这所学校至少能进哪个专业」。
 *
 * 注意：直接使用该专业自身的历年位次，不跨专业拼接不同年份的数据。
 */
export function pickSchoolRepresentative(items) {
  if (!Array.isArray(items) || items.length === 0) return null

  const valid = items.filter((item) => item.predictedRank > 0 && item.predictedRank < 999999)
  let pool = valid.length ? valid : items

  const ordinary = pool.filter((item) => !item.specialProgram)
  if (ordinary.length) pool = ordinary

  const latestYearOf = (item) => (item.dataYears && item.dataYears[0]) || 0
  const latestYear = Math.max(...pool.map(latestYearOf))
  const recent = pool.filter((item) => latestYearOf(item) === latestYear)
  if (recent.length) pool = recent

  return pool.reduce((best, item) => (item.predictedRank > best.predictedRank ? item : best))
}

/**
 * 档位内排序：
 * - 冲：按录取概率从高到低（预测位次从大到小），最接近考生的冲刺校排最前；
 * - 稳 / 保：按预测位次从小到大，同档内院校层次更高的排前。
 */
export function sortTier(items, level) {
  const copy = items.slice()
  if (level === '冲') return copy.sort((a, b) => b.predictedRank - a.predictedRank)
  return copy.sort((a, b) => a.predictedRank - b.predictedRank)
}

export function trendLabel(rateChange) {
  if (rateChange < -0.002) return '明显升温'
  if (rateChange < 0) return '小幅升温'
  if (rateChange > 0.002) return '明显降温'
  if (rateChange > 0) return '小幅降温'
  return '基本稳定'
}

export function forecastSchool(subjectData, subject) {
  const years = ['2024','2023','2022','2021']
    .filter(y => subjectData[y] && Number(subjectData[y].min_rank) > 0)
    .map(Number)
    .sort((a,b) => a - b)

  if (years.length === 0) return null

  const ranks = {}
  years.forEach(y => { ranks[y] = subjectData[String(y)].min_rank })

  const record = { subject, ranks }

  const forecast = forecastRecord(record)
  const predictedRank = forecast.predictedRank

  const residuals = years.map(y => ranks[y] - predictedRank)

  return {
    years,
    ranks: years.map(y => ranks[y]),
    predictedRank,
    predictedLabel: formatNumber(predictedRank),
    dataYears: forecast.dataYears,
    residuals,
    latestRate: forecast.latestRate,
    predictedRate: forecast.predictedRate,
    rateChange: forecast.rateChange,
  }
}
