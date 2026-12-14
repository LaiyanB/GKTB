import { candidateCounts } from '../data.js'

export const DEFAULT_TARGET_YEAR = 2026

export function formatNumber(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—'
  return Number(value).toLocaleString('zh-CN')
}

export function formatPercent(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—'
  return `${(Number(value) * 100).toFixed(2)}%`
}

/**
 * 排位趋势方向
 * 正值（排位数变大）= 竞争减弱 ↑；负值（排位数变小）= 竞争加剧 ↓
 */
export function computeTrend(yearRanks, dataYears) {
  var years = (dataYears && dataYears.length >= 2)
    ? dataYears.slice().sort(function (a, b) { return b - a })
    : Object.keys(yearRanks || {}).map(Number).filter(Boolean).sort(function (a, b) { return b - a })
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

function normalizeWeights(weights, length) {
  const selected = weights.slice(0, length)
  const total = selected.reduce((sum, item) => sum + item, 0)
  return selected.map((item) => item / total)
}

/**
 * 以目标年为参数预测位次：
 * - 仅使用严格早于 targetYear 的有效历史年份（最多取最近 4 年）
 * - 缺少有效历史样本时返回 predictedRank: null（无预测），不再返回 999999 伪造位次
 *
 * @param {object} record
 * @param {number} [targetYear=DEFAULT_TARGET_YEAR]
 */
export function forecastRecord(record, targetYear = DEFAULT_TARGET_YEAR) {
  const baselineWeights = [0.78, 0.14, 0.06, 0.02]
  const trendWeights = [0.8, 0.15, 0.05]
  const target = Number(targetYear) || DEFAULT_TARGET_YEAR

  const availableYears = Object.keys(record?.isCurrentActive === false ? {} : record?.ranks || {})
    .map(Number)
    .filter((year) => Number.isFinite(year) && year < target && Number(record.ranks[year]) > 0)
    .sort((a, b) => b - a)
    .slice(0, 4)

  if (availableYears.length === 0) {
    return {
      targetYear: target,
      hasPrediction: false,
      predictionLabel: '无预测',
      predictedRate: null,
      predictedRank: null,
      latestRate: null,
      rateChange: 0,
      dataYears: []
    }
  }

  const ranks = availableYears.map((year) => Number(record.ranks[year]))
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
    return count ? Number(record.ranks[year]) / count : 0
  }
  const targetCount = candidateCounts[record.subject]?.[target]
  const predictedRate = targetCount ? predictedRank / targetCount : null
  const latestRate = rateForYear(availableYears[0])
  const rateChange = availableYears.length > 1
    ? rateForYear(availableYears[0]) - rateForYear(availableYears[1])
    : 0

  return {
    targetYear: target,
    hasPrediction: true,
    predictionLabel: formatNumber(predictedRank),
    predictedRate,
    predictedRank,
    latestRate,
    rateChange,
    dataYears: availableYears
  }
}

/**
 * 冲稳保分档阈值（主规则，按等效分数差）。
 * scoreDiff = 院校预测位次对应的等效分 - 考生位次对应的等效分
 */
export const SCORE_TIER_THRESHOLDS = {
  reachMax: 15,  // 冲 上限：院校线比考生高 15 分以上即为「险」
  stableMax: 3,  // 稳 / 冲 分界
  safeMin: -8,   // 稳 / 保 分界
  floorMin: -30  // 保 下限：院校线比考生低 30 分以上即为「垫」
}

/**
 * 兜底规则（无目标年一分一段表时），按位次相对差。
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
 * @param {number|null} predictedRank 院校（专业）预测位次；缺历史时为 null，不分档
 * @param {(rank: number) => number|null} [rankToScore] 位次 → 等效分换算函数
 */
export function classifyRecord(userRank, predictedRank, rankToScore) {
  const rank = Number(userRank || 0)
  const pred = predictedRank == null ? NaN : Number(predictedRank)
  if (!(rank > 0) || !Number.isFinite(pred) || !(pred > 0) || pred >= 999999) {
    return { level: null, risk: '无预测', diffRate: null, scoreDiff: null, probability: null }
  }

  const minP = 0.05, maxP = 0.95
  const diffRate = (rank - pred) / Math.max(pred, 1)

  const userScore = typeof rankToScore === 'function' ? rankToScore(rank) : null
  const schoolScore = typeof rankToScore === 'function' ? rankToScore(pred) : null

  if (userScore != null && schoolScore != null) {
    const scoreDiff = schoolScore - userScore
    const prob = minP + (maxP - minP) / (1 + Math.exp(scoreDiff / 4))
    return { ...levelOf(scoreDiff, SCORE_TIER_THRESHOLDS), diffRate, scoreDiff, probability: Math.round(prob * 100) }
  }

  const prob = minP + (maxP - minP) / (1 + Math.exp(3 * diffRate))
  return { ...levelOf(diffRate, TIER_THRESHOLDS), diffRate, scoreDiff: null, probability: Math.round(prob * 100) }
}

/**
 * 同一院校（同校区）有多个专业（组）时，挑选一个代表记录用于院校级别的冲稳保判断。
 * 仅从存在有效预测位次的记录中挑选；若全部无预测则返回 null。
 */
export function pickSchoolRepresentative(items) {
  if (!Array.isArray(items) || items.length === 0) return null

  const valid = items.filter((item) => item.isCurrentActive !== false && item.predictedRank != null && item.predictedRank > 0 && item.predictedRank < 999999)
  if (valid.length === 0) return null

  let pool = valid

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
  if (level === '冲') return copy.sort((a, b) => (b.predictedRank || 0) - (a.predictedRank || 0))
  return copy.sort((a, b) => (a.predictedRank || Infinity) - (b.predictedRank || Infinity))
}

export function trendLabel(rateChange) {
  if (rateChange < -0.002) return '明显升温'
  if (rateChange < 0) return '小幅升温'
  if (rateChange > 0.002) return '明显降温'
  if (rateChange > 0) return '小幅降温'
  return '基本稳定'
}

export function forecastSchool(subjectData, subject, targetYear = DEFAULT_TARGET_YEAR) {
  const target = Number(targetYear) || DEFAULT_TARGET_YEAR
  const years = Object.keys(subjectData || {})
    .map(Number)
    .filter((y) => Number.isFinite(y) && y < target && subjectData[String(y)] && Number(subjectData[String(y)].min_rank) > 0)
    .sort((a, b) => a - b)
    .slice(-4)

  if (years.length === 0) return null

  const ranks = {}
  years.forEach((y) => { ranks[y] = Number(subjectData[String(y)].min_rank) })

  const record = { subject, ranks }
  const forecast = forecastRecord(record, target)
  if (!forecast.hasPrediction || forecast.predictedRank == null) return null

  const predictedRank = forecast.predictedRank
  const residuals = years.map((y) => ranks[y] - predictedRank)

  return {
    targetYear: target,
    years,
    ranks: years.map((y) => ranks[y]),
    predictedRank,
    predictedLabel: formatNumber(predictedRank),
    dataYears: forecast.dataYears,
    residuals,
    latestRate: forecast.latestRate,
    predictedRate: forecast.predictedRate,
    rateChange: forecast.rateChange
  }
}
