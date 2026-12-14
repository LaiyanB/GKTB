// officialRank 只认目标年单分段。equivalentScore 只供分档，两端必须使用同一张表。
function integer(value) {
  return ['string', 'number'].includes(typeof value) && /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)) ? Number(value) : null
}

function validTable(rows) {
  rows.sort((a, b) => b.max - a.max)
  return rows.every(({ min, max, cumulative, count }, i) => {
    const prev = rows[i - 1]
    const before = prev?.cumulative ?? 0
    return min != null && max != null && min <= max && max <= 750 &&
      cumulative != null && cumulative >= before &&
      (!prev || max === prev.min - 1) &&
      (count == null || cumulative - before === integer(count))
  }) && rows.at(-1)?.cumulative > 0
}

export function scoreReference(records, subject, targetYear, tier = 'undergraduate') {
  const tables = new Map()
  for (const row of records) {
    const year = integer(row?.year)
    if (!year || year > targetYear || row.subject !== subject || row.tier !== tier) continue
    if (!tables.has(year)) tables.set(year, [])
    tables.get(year).push({
      min: integer(row.score_min ?? row.score), max: integer(row.score_max ?? row.score),
      cumulative: integer(row.cumulative), count: row.count == null ? null : Number(row.count)
    })
  }
  const year = [...tables.keys()].sort((a, b) => b - a).find(y => validTable(tables.get(y)))
  const table = tables.get(year) || []
  const exact = year != null && year === Number(targetYear)
  const maxRank = table.at(-1)?.cumulative ?? 0

  function officialRank(value) {
    const score = integer(value)
    if (!exact || score == null) return null
    const segment = table.find(s => s.min === score && s.max === score)
    return segment?.count === 0 ? null : segment?.cumulative || null
  }

  function equivalentScore(value) {
    const rank = integer(value)
    if (!rank || rank > maxRank) return null
    let lo = 0
    let hi = table.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (table[mid].cumulative >= rank) hi = mid
      else lo = mid + 1
    }
    return table[lo].min
  }

  return { year, targetYear, exact, maxRank, top: table[0], officialRank, equivalentScore }
}

// null 允许自动换算，空字符串表示主动清空。科类变化时同步丢弃旧科类手填值。
export const initialCandidate = { subject: 'physics', score: '', manualRank: null }

export function editCandidate(state, patch, canConvert) {
  if (patch.subject === state.subject && patch.subject != null) return state
  const reset = patch.subject != null || (patch.score != null && canConvert)
  return { ...state, manualRank: reset ? null : state.manualRank, ...patch }
}

export function candidateResult({ score, manualRank }, ref, status) {
  const { top, year, targetYear, exact, maxRank } = ref
  const automatic = ref.officialRank(score)
  const input = manualRank ?? String(automatic ?? '')
  const rank = ref.equivalentScore(input) == null ? null : Number(input)
  const merged = top && top.min !== top.max
  const messages = []
  if (status === 'loading') messages.push('正在加载一分一段表。')
  else if (!year) messages.push('暂无可用的一分一段表，已暂停换算和分档。')
  else {
    if (!exact) messages.push('暂无 ' + targetYear + ' 年分段表，请手填官方位次。')
    else if (score !== '' && !automatic) {
      messages.push(merged && Number(score) >= top.min && Number(score) <= top.max
        ? '分数位于合并段，无法推断精确位次，请手填官方位次。'
        : '分数超出表内有效范围，请核对或手填官方位次。')
    } else messages.push('按 ' + year + ' 年分段表换算，可手填覆盖。')

    if (input !== '' && rank == null) messages.push('请输入 1 至 ' + maxRank + ' 的整数位次，超出参考表范围不分档。')
    messages.push('冲稳保按 ' + year + ' 年' + (exact ? '' : '历史') + '分段表计算等效分差。')
    if (merged) messages.push('前 ' + top.cumulative + ' 名属于 ' + top.min + '–' + top.max + ' 分合并段，分档统一按下限估算。')
  }
  return { input, rank, hint: messages.join('') }
}
