/**
 * 院校快速检索 combobox 的纯键盘状态模型。
 * 与 DOM 无关，便于在 node:test 中做键盘回归。
 */

export const SCHOOL_SEARCH_LISTBOX_ID = 'school-search-listbox'

export function schoolSearchOptionId(index) {
  return 'school-search-option-' + index
}

/**
 * 计算方向键后的活动候选下标（循环移动）。
 * currentIndex 为 -1 表示当前没有活动候选。
 */
export function moveSchoolSearchActiveIndex(currentIndex, count, delta) {
  if (!count || count <= 0) return -1
  if (currentIndex < 0 || currentIndex >= count) {
    return delta >= 0 ? 0 : count - 1
  }
  return (currentIndex + delta + count) % count
}

/**
 * 把 combobox 输入框上的按键映射为状态动作：
 * - ArrowDown / ArrowUp：移动活动候选（未展开时先展开并定位到首/末项）
 * - Enter：打开当前活动候选（没有活动项时取第一条）
 * - Escape：收起候选列表
 * - Home / End：跳到第一/最后一条候选
 *
 * 返回 { type: 'none' | 'move' | 'select' | 'close', index? }
 */
export function resolveSchoolSearchKeyAction(key, state) {
  var optionCount = state && Number.isFinite(state.optionCount) ? state.optionCount : 0
  var activeIndex = state && Number.isFinite(state.activeIndex) ? state.activeIndex : -1
  var expanded = Boolean(state && state.expanded)

  if (key === 'ArrowDown') {
    if (optionCount <= 0) return { type: 'none' }
    if (!expanded) return { type: 'move', index: 0 }
    return { type: 'move', index: moveSchoolSearchActiveIndex(activeIndex, optionCount, 1) }
  }
  if (key === 'ArrowUp') {
    if (optionCount <= 0) return { type: 'none' }
    if (!expanded) return { type: 'move', index: optionCount - 1 }
    return { type: 'move', index: moveSchoolSearchActiveIndex(activeIndex, optionCount, -1) }
  }
  if (key === 'Enter') {
    if (!expanded || optionCount <= 0) return { type: 'none' }
    var target = activeIndex >= 0 && activeIndex < optionCount ? activeIndex : 0
    return { type: 'select', index: target }
  }
  if (key === 'Escape') {
    if (!expanded) return { type: 'none' }
    return { type: 'close' }
  }
  if (key === 'Home' && expanded && optionCount > 0) return { type: 'move', index: 0 }
  if (key === 'End' && expanded && optionCount > 0) return { type: 'move', index: optionCount - 1 }
  return { type: 'none' }
}
