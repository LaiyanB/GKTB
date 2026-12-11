import { useCallback, useEffect, useMemo, useState } from 'react'

/**
 * 一分一段表 hook — 加载 score-segments.json 并提供按科类做「分数 ↔ 排位」换算的功能。
 * 均使用各科类最新年份的一分一段表。
 */
export function useScoreSegments() {
  const [segments, setSegments] = useState([])
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    let alive = true

    async function load() {
      try {
        const res = await fetch('/data/score-segments.json')
        if (!res.ok) throw new Error('score-segments not found: ' + res.status)
        const payload = await res.json()
        const list = Array.isArray(payload.records) ? payload.records : []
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

  // 预处理：每个科类取最新年份，按分数从高到低排序（累计人数随之递增）
  const tables = useMemo(function () {
    var bySubject = {}
    segments.forEach(function (r) {
      if (!bySubject[r.subject]) bySubject[r.subject] = []
      bySubject[r.subject].push(r)
    })
    var result = {}
    Object.keys(bySubject).forEach(function (subject) {
      var list = bySubject[subject]
      var latestYear = 0
      for (var i = 0; i < list.length; i++) {
        if (list[i].year > latestYear) latestYear = list[i].year
      }
      result[subject] = list
        .filter(function (r) { return r.year === latestYear })
        .sort(function (a, b) { return b.score - a.score })
    })
    return result
  }, [segments])

  /**
   * 根据科类和分数查找最新年份的累计排位。
   * @param {string} subject - 'physics' | 'history'
   * @param {string|number} score
   * @returns {number|null}
   */
  const lookupRank = useCallback(function (subject, score) {
    var yearRecords = tables[subject]
    if (!yearRecords || !yearRecords.length || !score) return null

    const numericScore = Number(score)
    if (isNaN(numericScore)) return null

    if (numericScore >= yearRecords[0].score) return yearRecords[0].cumulative
    for (var i = 0; i < yearRecords.length; i++) {
      if (yearRecords[i].score <= numericScore) return yearRecords[i].cumulative
    }
    return yearRecords[yearRecords.length - 1].cumulative
  }, [tables])

  /**
   * 根据科类和排位反查最新年份的等效分数（累计人数首次达到该排位的分数）。
   * 用于把「院校预测位次」与「考生位次」放到同一分数尺度上比较。
   * @param {string} subject - 'physics' | 'history'
   * @param {number} rank
   * @returns {number|null}
   */
  const lookupScore = useCallback(function (subject, rank) {
    var yearRecords = tables[subject]
    var numericRank = Number(rank)
    if (!yearRecords || !yearRecords.length || !(numericRank > 0)) return null

    // 二分查找第一个 cumulative >= rank 的记录
    var lo = 0
    var hi = yearRecords.length - 1
    if (numericRank > yearRecords[hi].cumulative) return yearRecords[hi].score
    while (lo < hi) {
      var mid = (lo + hi) >> 1
      if (yearRecords[mid].cumulative >= numericRank) hi = mid
      else lo = mid + 1
    }
    return yearRecords[lo].score
  }, [tables])

  return { lookupRank, lookupScore, status }
}
