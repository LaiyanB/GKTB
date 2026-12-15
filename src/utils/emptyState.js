import { subjectLabels } from '../data.js'
import { formatNumber } from './predict.js'

export const DEFAULT_FILTERS = Object.freeze({
  city: '不限',
  major: '',
  publicOnly: false,
  noCoop: true,
  only985: false,
  only211: false,
  onlyDoubleFirstClass: false
})

/**
 * 提取用户已启用的偏好筛选标签（不包含 01 考生信息中的首选科类/再选科目/分位）。
 */
export function getActiveFilterLabels(filters = {}) {
  const items = []
  const city = filters.city ?? DEFAULT_FILTERS.city
  const major = String(filters.major ?? '').trim()

  if (city && city !== DEFAULT_FILTERS.city) items.push(`城市：${city}`)
  if (major) items.push(`专业关键词：${major}`)
  if (filters.publicOnly) items.push('只看公办院校')
  if (filters.noCoop === false) items.push('含中外合作')
  if (filters.only985) items.push('只看 985')
  if (filters.only211) items.push('只看 211')
  if (filters.onlyDoubleFirstClass) items.push('只看双一流')
  return items
}

export function hasActivePreferenceFilters(filters = {}) {
  return getActiveFilterLabels(filters).length > 0
}

function isOutOfRangeScore(score, reference) {
  const raw = String(score ?? '').trim()
  if (raw === '') return { invalid: false, merged: false }
  if (!/^\d+$/.test(raw)) return { invalid: true, merged: false }
  const num = Number(raw)
  if (!Number.isSafeInteger(num) || num < 0 || num > 750) {
    return { invalid: true, merged: false }
  }
  if (reference?.exact && typeof reference.officialRank === 'function' && !reference.officialRank(raw)) {
    const top = reference.top
    const isMerged = Boolean(top && top.min !== top.max && num >= top.min && num <= top.max)
    return { invalid: true, merged: isMerged }
  }
  return { invalid: false, merged: false }
}

/**
 * 统一判定推荐面板与分档预览的空状态分型：
 * - null: 已有匹配结果
 * - loading: 录取数据或分段表加载中
 * - system_error: 系统故障 / 数据加载失败 / 数据为空
 * - input_out_of_range: 输入排位或分数超出有效范围（含顶部合并段无法自动换算）
 * - input_required: 尚未填写有效全省排位
 * - no_matches: 数据正常且排位有效，但筛选或分档区间无匹配院校
 */
export function getRecommendationEmptyState({
  offlineStatus,
  offlineError = '',
  segStatus,
  reference = {},
  subject = 'physics',
  score = '',
  rank = null,
  rankInput = '',
  totalMatches = 0,
  filteredRowCount = 0,
  filters = {},
  electives = []
}) {
  const subjectLabel = subjectLabels[subject] || '当前科类'
  const activeFilters = getActiveFilterLabels(filters)
  const hasFilters = activeFilters.length > 0
  const maxRankText = reference?.maxRank ? formatNumber(reference.maxRank) : '—'

  // 1. 加载中（明确区分于故障与 0 匹配）
  if (offlineStatus === 'loading' || segStatus === 'loading') {
    const loadingTarget = offlineStatus === 'loading' && segStatus === 'loading'
      ? '录取数据与一分一段参考表'
      : offlineStatus === 'loading'
        ? '真实录取数据'
        : '一分一段参考表'
    return {
      type: 'loading',
      badge: '加载中',
      countLabel: '数据加载中…',
      stageKicker: '数据加载中，暂未生成分档',
      title: `正在加载${loadingTarget}…`,
      description: '真实数据加载完成后会自动计算「冲 · 稳 · 保」分档结果，请稍候。',
      guidance: '数据就绪前不会以示例数据填充，也不代表当前筛选无结果。',
      activeFilters,
      hasActiveFilters: hasFilters
    }
  }

  // 2. 系统故障 / 数据异常（区别于筛选无结果与输入超限）
  if (
    offlineStatus === 'fallback' ||
    offlineStatus === 'empty' ||
    segStatus === 'fallback' ||
    !reference?.year
  ) {
    let title = '录取数据加载失败，暂无法生成分档'
    let detail = offlineError || '网络或数据服务异常'

    if (offlineStatus === 'fallback') {
      title = '真实录取数据加载失败，已暂停推荐'
      detail = offlineError || '网络波动或数据服务响应异常'
    } else if (offlineStatus === 'empty') {
      title = '录取数据库暂无可用记录，已暂停推荐'
      detail = '当前未读取到有效本科录取记录（系统不会回退示例数据）'
    } else if (segStatus === 'fallback' || !reference?.year) {
      title = '一分一段参考表加载失败，暂无法分档'
      detail = '缺少有效的一分一段换算表，已暂停自动换算与冲稳保分档'
    }

    return {
      type: 'system_error',
      badge: '系统故障',
      countLabel: '数据加载异常',
      stageKicker: '系统数据异常，已暂停分档',
      title,
      description: `异常原因：${detail}。这是系统数据异常，并非您的筛选条件无匹配院校。`,
      guidance: '请点击下方「重新加载数据」重试；若急需查校，可先前往院校搜索查看离线院校概览。',
      activeFilters,
      hasActiveFilters: hasFilters
    }
  }

  // 3. 输入超限 / 输入无效
  const rankInputStr = String(rankInput ?? '').trim()
  const scoreStr = String(score ?? '').trim()

  if (rank == null && rankInputStr !== '') {
    return {
      type: 'input_out_of_range',
      badge: '输入超限',
      countLabel: '输入超出范围',
      stageKicker: '输入超限，无法计算分档',
      title: '全省排位超出有效范围，暂无法分档',
      description: `当前填写的排位「${rankInputStr}」无效或超出 ${reference.year} 年${subjectLabel}参考表范围（1 至 ${maxRankText} 名），系统不做自动截断，因此暂未生成推荐。`,
      guidance: `请在左侧「01 考生信息」核对并输入 1 至 ${maxRankText} 之间的整数全省排位（注意区分物理类与历史类排位上限）。`,
      activeFilters,
      hasActiveFilters: hasFilters
    }
  }

  if (rank == null && scoreStr !== '') {
    const scoreCheck = isOutOfRangeScore(scoreStr, reference)
    if (scoreCheck.invalid) {
      if (scoreCheck.merged) {
        const top = reference.top
        return {
          type: 'input_out_of_range',
          badge: '输入超限',
          countLabel: '需手填官方排位',
          stageKicker: '分数位于合并段，请手填排位',
          title: '分数位于高分合并段，无法自动换算排位',
          description: `您输入的 ${scoreStr} 分位于 ${top.min}–${top.max} 分合并段，无法仅凭分数推断精确排位，系统暂不自动分档。`,
          guidance: `请在左侧「01 考生信息」的「全省排位」框中手填 1 至 ${maxRankText} 的官方排位。`,
          activeFilters,
          hasActiveFilters: hasFilters
        }
      }
      return {
        type: 'input_out_of_range',
        badge: '输入超限',
        countLabel: '输入超出范围',
        stageKicker: '输入超限，无法计算分档',
        title: '高考分数超出有效范围，暂无法分档',
        description: `您输入的分数「${scoreStr}」超出有效范围（0–750 分${reference.exact ? `及 ${reference.year} 年分段表区间` : ''}），暂无法参与换算与分档。`,
        guidance: `请核对高考分数，或直接在左侧「01 考生信息」手填 1 至 ${maxRankText} 的整数全省排位。`,
        activeFilters,
        hasActiveFilters: hasFilters
      }
    }
  }

  // 4. 尚未填写排位（正常引导，区别于输入超限和系统故障）
  if (rank == null) {
    const hasScoreWaitingManual = scoreStr !== '' && !reference.exact
    return {
      type: 'input_required',
      badge: '待填排位',
      countLabel: '待填写排位',
      stageKicker: '填写有效排位后生成分档预览',
      title: hasScoreWaitingManual ? '请补充官方全省排位以生成分档' : '请先填写全省排位以生成分档',
      description: hasScoreWaitingManual
        ? `已输入 ${scoreStr} 分，但 ${reference.targetYear} 年${subjectLabel}一分一段表尚未公布，暂不支持按分数自动换算排位。`
        : `录取数据已就绪，请先在左侧「01 考生信息」填写您的官方全省排位（1 至 ${maxRankText} 名），即可实时生成冲稳保清单。`,
      guidance: `当前分档参考 ${reference.year} 年${subjectLabel}一分一段表计算等效分差。`,
      activeFilters,
      hasActiveFilters: hasFilters
    }
  }

  // 5. 已有匹配结果
  if (totalMatches > 0) return null

  // 6. 筛选无结果 / 分档无匹配（数据正常且排位有效）
  const majorKeyword = String(filters.major ?? '').trim()
  if (hasFilters) {
    const reasonDetail = filteredRowCount > 0
      ? `共有 ${filteredRowCount} 条专业记录满足当前筛选，但预测位次均偏离您的排位（第 ${formatNumber(rank)} 名，落入「险」或「垫」区间），未进入冲稳保清单。`
      : `录取数据与排位均正常，但在 ${subjectLabel}本科录取池中，没有专业同时满足您当前的筛选条件。`

    const guidance = majorKeyword
      ? `建议清空生僻专业关键词「${majorKeyword}」，或点击「重置全部筛选」一键恢复默认筛选（保留您的科类、选科与排位）。`
      : '建议放宽目标城市、院校层次（985/211/双一流）或公办限制，或点击「重置全部筛选」一键恢复默认筛选（保留您的科类、选科与排位）。'

    return {
      type: 'no_matches',
      badge: '筛选无结果',
      countLabel: '0 所匹配院校',
      stageKicker: '当前筛选条件下无匹配院校',
      title: '当前筛选条件下无匹配院校',
      description: reasonDetail,
      guidance,
      activeFilters,
      hasActiveFilters: true,
      hasMajorKeyword: Boolean(majorKeyword),
      majorKeyword,
      canRelaxCoop: false
    }
  }

  const electiveNote = electives.length > 0 ? `（当前再选：${electives.join(' + ')}）` : ''
  const canRelaxCoop = filters.noCoop !== false
  return {
    type: 'no_matches',
    badge: '分档无匹配',
    countLabel: '0 所匹配院校',
    stageKicker: '当前排位暂无冲稳保匹配院校',
    title: '当前排位在「冲 · 稳 · 保」区间暂无匹配院校',
    description: `录取数据已正常加载，但在当前排位（第 ${formatNumber(rank)} 名）与选科条件${electiveNote}下，候选院校的预测位次均落入「险」或「垫」区间，未命中冲稳保清单。`,
    guidance: canRelaxCoop
      ? '可核对全省排位是否填写准确，或尝试取消勾选「排除中外合作」，也可以直接使用院校搜索查看历年录取位次。'
      : '可核对全省排位与再选科目是否填写准确，或直接使用院校搜索查看历年录取位次。',
    activeFilters,
    hasActiveFilters: false,
    hasMajorKeyword: false,
    majorKeyword: '',
    canRelaxCoop
  }
}
