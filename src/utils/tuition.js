// 学费解析 / 展示 / 预算筛选工具。
// 数据来源：2021–2024 年《广东省普通高校招生专业目录（物理版）》
// （由 scripts/backfill-mulu.mjs 按 年份 + 院校 + 专业组 + 专业 回填，单位：元/学年）。

export const TUITION_SOURCE = '广东省普通高校招生专业目录（物理版）'

function unknownTuition(text) {
  return { known: false, free: false, min: null, max: null, unit: null, text: text || '' }
}

export function parseTuition(raw) {
  var text = String(raw == null ? '' : raw).replace(/\s+/g, '').trim()
  if (!text) return unknownTuition('')
  if (/^免费/.test(text)) {
    return { known: true, free: true, min: 0, max: 0, unit: '元/学年', text: '免费' }
  }
  if (/^(待定|待核实|未知|暂无|未公布|见招生章程|按学分)/.test(text)) {
    return unknownTuition(text)
  }

  // 兼容“5900.元/学年”这类数字后多一个点的写法
  var normalized = text.replace(/(\d)\.(?=(元|港元|林吉特|美元|英镑))/, '$1')
  var match = normalized.match(/^(\d+(?:\.\d+)?)(?:[~～—\-–至](\d+(?:\.\d+)?))?(元|港元|林吉特|美元|英镑)\/(学年|年)$/)
  if (!match) return unknownTuition(text)
  var a = Number(match[1])
  var b = match[2] == null ? a : Number(match[2])
  if (!isFinite(a) || !isFinite(b)) return unknownTuition(text)
  return {
    known: true,
    free: false,
    min: Math.min(a, b),
    max: Math.max(a, b),
    unit: match[3] + '/学年',
    text: text
  }
}

export function formatTuitionRange(parsed) {
  if (!parsed || !parsed.known) return '待核实'
  if (parsed.free) return '免费'
  return parsed.min === parsed.max
    ? `${parsed.min} ${parsed.unit}`
    : `${parsed.min}–${parsed.max} ${parsed.unit}`
}

// 取该条目最新一年的学费（优先按 tuitions 年表，其次 item.tuition 兜底）。
// 返回的 year 为学费对应的年度，source 为数据来源，unit 为展示单位。
export function resolveTuition(item) {
  var map = (item && item.tuitions) || {}
  var years = Object.keys(map)
    .filter(function (y) { return String(map[y] == null ? '' : map[y]).trim() !== '' })
    .map(Number)
    .filter(Number.isFinite)
    .sort(function (a, b) { return b - a })
  var raw = years.length ? map[years[0]] : ((item && item.tuition) || '')
  var year = years.length ? years[0] : ((item && (item.tuitionYear || item.latestYear)) || null)
  var parsed = parseTuition(raw)
  return {
    known: parsed.known,
    free: parsed.free,
    min: parsed.min,
    max: parsed.max,
    unit: parsed.unit || '元/学年',
    text: parsed.text,
    year: year,
    source: TUITION_SOURCE,
    label: formatTuitionRange(parsed)
  }
}

export function normalizeTuitionCap(cap) {
  if (cap == null) return null
  var text = String(cap).trim()
  if (!text) return null
  var n = Number(text)
  if (!isFinite(n) || n <= 0) return null
  return n
}

// 设了上限时：只有“学费已知且上限内”的条目算预算内；学费未知绝不当 0 元放行。
export function isTuitionWithinCap(item, cap) {
  var limit = normalizeTuitionCap(cap)
  if (limit == null) return true
  var t = resolveTuition(item)
  return t.known && t.max <= limit
}

// 设了上限时：学费未知的条目——单独归入「待核实」，不算预算内。
export function isTuitionPending(item, cap) {
  return normalizeTuitionCap(cap) != null && !resolveTuition(item).known
}

// 专业组层面汇总：有学费的取最小—最大值为区间，未知的单独计数。
export function summarizeTuition(items) {
  var list = Array.isArray(items) ? items : []
  var min = null
  var max = null
  var knownCount = 0
  var unknownCount = 0
  var year = null
  list.forEach(function (item) {
    var t = resolveTuition(item)
    if (!t.known) {
      unknownCount += 1
      return
    }
    knownCount += 1
    if (t.min != null) min = min == null ? t.min : Math.min(min, t.min)
    if (t.max != null) max = max == null ? t.max : Math.max(max, t.max)
    if (t.year != null && (year == null || t.year > year)) year = t.year
  })
  if (knownCount === 0) {
    return { known: false, min: null, max: null, unit: null, year: null, source: TUITION_SOURCE, knownCount: 0, unknownCount: unknownCount, totalCount: list.length, label: '待核实' }
  }
  return {
    known: true,
    min: min,
    max: max,
    unit: '元/学年',
    year: year,
    source: TUITION_SOURCE,
    knownCount: knownCount,
    unknownCount: unknownCount,
    totalCount: list.length,
    label: min === max ? `${min} 元/学年` : `${min}–${max} 元/学年`
  }
}
