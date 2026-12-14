import { useCallback, useEffect, useMemo, useState } from 'react'

function normalizeSegmentRecord(r) {
  if (!r || !r.year || !r.subject) return null
  const scoreMin = Number(r.score_min != null ? r.score_min : r.score)
  const scoreMax = Number(r.score_max != null ? r.score_max : r.score)
  const cumulative = Number(r.cumulative)
  if (!Number.isFinite(scoreMin) || !Number.isFinite(scoreMax) || !Number.isFinite(cumulative)) return null
  if (scoreMin < 0 || scoreMax > 750 || scoreMin > scoreMax || cumulative < 0) return null
  return {
    ...r,
    year: Number(r.year),
    tier: r.tier || 'undergraduate',
    score: scoreMin,
    score_min: scoreMin,
    score_max: scoreMax,
    score_label: r.score_label || (scoreMin === scoreMax ? String(scoreMin) : `${scoreMin}-${scoreMax}`),
    cumulative
  }
}

function isMonotonicByCumulative(sortedDesc) {
  for (let i = 1; i < sortedDesc.length; i += 1) {
    if (sortedDesc[i].cumulative < sortedDesc[i - 1].cumulative) return false
  }
  return true
}

/**
 * 一分一段表 hook — 加载 score-segments.json，严格按「目标年度 + 科类 + 本专科口径」匹配。
 * 若目标年度缺少精确匹配的表，则停止自动换算，保留用户手动填写的官方位次。
 *
 * @param {number} [targetYear=2026]
 * @param {'undergraduate'|'junior_college'} [tier='undergraduate']
 */
export function useScoreSegments(targetYear = 2026, tier = 'undergraduate') {
  const [segments, setSegments] = useState([])
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    let alive = true

    async function load() {
      try {
        const res = await fetch('/data/score-segments.json')
        if (!res.ok) throw new Error('score-segments not found: ' + res.status)
        const payload = await res.json()
        const rawList = Array.isArray(payload.records) ? payload.records : []
        const list = rawList.map(normalizeSegmentRecord).filter(Boolean)
        if (alive) {
          setSegments(list)
          setStatus(list.length > 0 ? 'ready' : 'empty')
        }
      } catch (err) {
        if (alive) {
          setStatus('fallback')
        }
      }
    }

    load()
    return () => { alive = false }
  }, [])

  // 按「year::subject::tier」建立精确索引，并校验单调性
  const { exactTables, availableYears } = useMemo(() => {
    const grouped = {}
    const yearsSet = new Set()

    segments.forEach((r) => {
      yearsSet.add(r.year)
      const key = `${r.year}::${r.subject}::${r.tier}`
      if (!grouped[key]) grouped[key] = []
      grouped[key].push(r)
    })

    const validated = {}
    Object.keys(grouped).forEach((key) => {
      const sorted = grouped[key]
        .slice()
        .sort((a, b) => b.score_max - a.score_max || b.score_min - a.score_min)
      if (isMonotonicByCumulative(sorted)) {
        validated[key] = sorted
      }
    })

    return {
      exactTables: validated,
      availableYears: [...yearsSet].sort((a, b) => a - b)
    }
  }, [segments])

  const getTable = useCallback((subject, year = targetYear, tableTier = tier) => {
    if (!subject || !year) return null
    return exactTables[`${Number(year)}::${subject}::${tableTier}`] || null
  }, [exactTables, targetYear, tier])

  const hasExactTable = useCallback((subject, year = targetYear, tableTier = tier) => {
    return Boolean(getTable(subject, year, tableTier))
  }, [getTable, targetYear, tier])

  /**
   * 仅当存在精确匹配的 (targetYear, subject, tier) 分段表时才做分数 → 排位换算。
   * 支持合并分段区间（score_min <= score <= score_max）。
   */
  const lookupRank = useCallback((subject, score, year = targetYear, tableTier = tier) => {
    const yearRecords = getTable(subject, year, tableTier)
    if (!yearRecords || !yearRecords.length || score === '' || score == null) return null

    const numericScore = Number(score)
    if (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > 750) return null

    // 区间精确命中
    for (let i = 0; i < yearRecords.length; i += 1) {
      const seg = yearRecords[i]
      if (numericScore >= seg.score_min && numericScore <= seg.score_max) {
        return seg.cumulative
      }
    }

    // 高于最高段或低于最低段时按边界处理
    if (numericScore > yearRecords[0].score_max) return yearRecords[0].cumulative
    for (let i = 0; i < yearRecords.length; i += 1) {
      if (yearRecords[i].score_min <= numericScore) return yearRecords[i].cumulative
    }
    return yearRecords[yearRecords.length - 1].cumulative
  }, [getTable, targetYear, tier])

  /**
   * 仅当存在精确匹配的 (targetYear, subject, tier) 分段表时才做排位 → 等效分反查。
   */
  const lookupScore = useCallback((subject, rank, year = targetYear, tableTier = tier) => {
    const yearRecords = getTable(subject, year, tableTier)
    const numericRank = Number(rank)
    if (!yearRecords || !yearRecords.length || !(numericRank > 0)) return null

    let lo = 0
    let hi = yearRecords.length - 1
    if (numericRank > yearRecords[hi].cumulative) return yearRecords[hi].score_min
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (yearRecords[mid].cumulative >= numericRank) hi = mid
      else lo = mid + 1
    }
    return yearRecords[lo].score_min
  }, [getTable, targetYear, tier])

  return {
    lookupRank,
    lookupScore,
    hasExactTable,
    availableYears,
    targetYear,
    tier,
    status
  }
}
