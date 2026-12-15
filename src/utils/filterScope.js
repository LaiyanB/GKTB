// 「快捷筛选」的偏好条件与考生的硬资格是两层状态：
// 首选科类、再选科目、分数、位次属于硬资格，重置筛选时不得改动；
// 清空考生信息是另一个独立入口，回到初始未填写状态。
import { initialCandidate } from './scoreReference.js'

export const PREFERENCE_FILTER_DEFAULTS = Object.freeze({
  city: '不限',
  major: '',
  publicOnly: false,
  noCoop: true,
  only985: false,
  only211: false,
  onlyDoubleFirstClass: false
})

// 只重置偏好筛选：返回新对象，不改动 subject / electives / score / manualRank。
export function resetPreferenceFilters(state) {
  return { ...state, ...PREFERENCE_FILTER_DEFAULTS }
}

// 清空考生信息：首选科类回到默认、再选科目/分数/位次清空。
export function clearCandidateInfo(state) {
  return { ...state, ...initialCandidate, electives: [] }
}
