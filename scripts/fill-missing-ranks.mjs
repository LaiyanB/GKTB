/**
 * fill-missing-ranks.mjs
 * 按「年份 + 科类 + 本科层次 + 分数区间 [score_min, score_max]」动态查询一分一段表，
 * 回填 admissions.json 中 min_rank 为 null 的记录（支持顶部合并分段如 695-750 / 700-750）。
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export function normalizeSegment(seg) {
  if (!seg || !seg.year || !seg.subject) return null
  const scoreMin = Number(seg.score_min != null ? seg.score_min : seg.score)
  const scoreMax = Number(seg.score_max != null ? seg.score_max : seg.score)
  const cumulative = Number(seg.cumulative)
  if (!Number.isFinite(scoreMin) || !Number.isFinite(scoreMax) || !Number.isFinite(cumulative)) return null
  if (scoreMin < 0 || scoreMax > 750 || scoreMin > scoreMax || cumulative < 0) return null
  return {
    year: Number(seg.year),
    subject: String(seg.subject),
    tier: String(seg.tier || 'undergraduate'),
    score_min: scoreMin,
    score_max: scoreMax,
    score_label: seg.score_label || (scoreMin === scoreMax ? String(scoreMin) : `${scoreMin}-${scoreMax}`),
    cumulative
  }
}

/**
 * 按「year::subject::tier」建立按 score_max 降序排列的区间索引。
 */
export function buildSegmentIndex(rawSegments) {
  const buckets = new Map()
  for (const raw of rawSegments || []) {
    const seg = normalizeSegment(raw)
    if (!seg) continue
    const key = `${seg.year}::${seg.subject}::${seg.tier}`
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(seg)
  }
  for (const list of buckets.values()) {
    list.sort((a, b) => b.score_max - a.score_max || b.score_min - a.score_min)
  }
  return buckets
}

/**
 * 在指定 (year, subject, tier) 分段表中按分数区间二分查找命中分段。
 */
export function lookupSegmentByScore(index, year, subject, score, tier = 'undergraduate') {
  const numericScore = Number(score)
  if (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > 750) return null

  const list = index.get(`${Number(year)}::${subject}::${tier}`)
  if (!list || list.length === 0) return null

  // 按 score_max 降序，二分查找第一个 score_min <= numericScore 的区间
  let lo = 0
  let hi = list.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const seg = list[mid]
    if (numericScore >= seg.score_min && numericScore <= seg.score_max) {
      return seg
    }
    if (numericScore > seg.score_max) {
      hi = mid - 1
    } else {
      lo = mid + 1
    }
  }

  return null
}

export function backfillMissingRanks(admissionsRecords, segmentsRecords, tier = 'undergraduate') {
  const index = buildSegmentIndex(segmentsRecords)
  let filled = 0
  let exact = 0
  let mergedRange = 0

  for (const rec of admissionsRecords || []) {
    if (rec.min_score == null || rec.min_rank != null) continue
    const seg = lookupSegmentByScore(index, rec.year, rec.subject, rec.min_score, tier)
    if (!seg) continue

    const isMerged = seg.score_min !== seg.score_max
    rec.min_rank = seg.cumulative
    rec.rank_source = 'score_segments'
    rec.rank_is_estimated = isMerged
    rec.rank_segment_min = seg.score_min
    rec.rank_segment_max = seg.score_max

    filled += 1
    if (isMerged) mergedRange += 1
    else exact += 1
  }

  const stillMissing = (admissionsRecords || []).filter((r) => r.min_score != null && r.min_rank == null)
  const stillMissingByYear = {}
  stillMissing.forEach((r) => {
    stillMissingByYear[r.year] = (stillMissingByYear[r.year] || 0) + 1
  })

  return { filled, exact, mergedRange, stillMissing: stillMissing.length, stillMissingByYear }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  const root = process.cwd()
  const admissionsPath = path.join(root, 'data', 'normalized', 'admissions.json')
  const segmentsPath = path.join(root, 'data', 'normalized', 'score-segments.json')

  const admissions = JSON.parse(fs.readFileSync(admissionsPath, 'utf-8'))
  const segments = JSON.parse(fs.readFileSync(segmentsPath, 'utf-8'))

  const stats = backfillMissingRanks(admissions.records, segments.records, 'undergraduate')

  console.log(`Filled ${stats.filled} missing ranks (${stats.exact} exact, ${stats.mergedRange} merged-range)`)
  console.log(`Still missing: ${stats.stillMissing} (by year: ${JSON.stringify(stats.stillMissingByYear)})`)

  fs.writeFileSync(admissionsPath, JSON.stringify(admissions, null, 2), 'utf-8')
  console.log(`Written: ${admissionsPath}`)
}
