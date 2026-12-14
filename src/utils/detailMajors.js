import { formatElectiveRequirement } from './electives.js'

/**
 * 院校详情页专业排序：
 * 1. 先按科类分组（物理类在前，历史类在后）；
 * 2. 同一科类下，将「当前在招且符合选科（isCurrentActive && electivesMatched）」排在前面，
 *    其余（「选科不符」或「仅历史」）排在后面；
 * 3. 同组内按 predictedRank 从小到大排序（无预测排位排末尾）。
 */
export function sortDetailMajors(majors) {
  return (majors || []).slice().sort(function (a, b) {
    if (a.subject !== b.subject) return a.subject === 'physics' ? -1 : 1
    var aEligible = a.isCurrentActive && a.electivesMatched !== false ? 0 : 1
    var bEligible = b.isCurrentActive && b.electivesMatched !== false ? 0 : 1
    if (aEligible !== bEligible) return aEligible - bEligible
    return (a.predictedRank ?? Infinity) - (b.predictedRank ?? Infinity)
  })
}

/**
 * 院校详情页「只看符合我选科的专业」过滤逻辑
 */
export function filterDetailMajors(majors, onlyEligible) {
  var list = Array.isArray(majors) ? majors : []
  if (!onlyEligible) return list
  return list.filter(function (m) {
    return Boolean(m.isCurrentActive) && m.electivesMatched !== false
  })
}

/**
 * 计算院校详情页单条专业的展示状态、置灰标记及收藏可用性：
 * 优先级：仅历史 > 科类不符 > 选科不符 > 正常分档 / 未分档
 */
export function resolveMajorRowStatus(major, options = {}) {
  var userSubject = options.userSubject
  var hasUserRank = options.hasUserRank
  var reqText = formatElectiveRequirement(major.requirement)
  var requirementLabel = reqText === '再选不限' ? '再选不限' : '要求：' + reqText
  var subjectMatched = typeof major.subjectMatched === 'boolean'
    ? major.subjectMatched
    : (!userSubject || major.subject === userSubject)
  var electivesMatched = typeof major.electivesMatched === 'boolean'
    ? major.electivesMatched
    : true

  if (!major.isCurrentActive) {
    return {
      kind: 'historical',
      label: '仅历史',
      reason: '',
      muted: true,
      canFavorite: false,
      disabledReason: '仅历史记录，当前未确认招生，无法加入志愿',
      reqText,
      requirementLabel
    }
  }

  if (!subjectMatched) {
    return {
      kind: 'subject-mismatch',
      label: '科类不符',
      reason: '',
      muted: true,
      canFavorite: false,
      disabledReason: '科类不符，无法加入志愿',
      reqText,
      requirementLabel
    }
  }

  if (!electivesMatched) {
    return {
      kind: 'elective-mismatch',
      label: '选科不符',
      reason: '需：' + reqText,
      muted: true,
      canFavorite: false,
      disabledReason: '选科不符（需' + reqText + '），无法加入志愿',
      reqText,
      requirementLabel
    }
  }

  if (major.level) {
    return {
      kind: 'level',
      label: major.level,
      reason: '',
      muted: false,
      canFavorite: true,
      disabledReason: '',
      reqText,
      requirementLabel
    }
  }

  return {
    kind: 'unranked',
    label: hasUserRank === false ? '填排位后分档' : '未分档',
    reason: '',
    muted: false,
    canFavorite: true,
    disabledReason: '',
    reqText,
    requirementLabel
  }
}
