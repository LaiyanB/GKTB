import { normalizeTuitionCap } from './tuition.js'

// 顶部「已生效筛选」标签：所有生效中的筛选都列成可以一键取消的标签。
// 默认不预勾「排除中外合作」等筛选，避免用户在不知情下被静默过滤。
export const DEFAULT_FILTERS = Object.freeze({
  city: '不限',
  major: '',
  publicOnly: false,
  noCoop: false,
  only985: false,
  only211: false,
  onlyDoubleFirstClass: false,
  admissionLevel: '本科',
  admissionBatch: '本科批',
  tuitionCap: ''
})

export function buildActiveFilterChips(filters = DEFAULT_FILTERS) {
  const f = { ...DEFAULT_FILTERS, ...filters }
  const chips = []
  if (f.city && f.city !== DEFAULT_FILTERS.city) chips.push({ key: 'city', label: `城市：${f.city}` })
  if (f.major && String(f.major).trim()) chips.push({ key: 'major', label: `专业：${String(f.major).trim()}` })
  if (f.publicOnly) chips.push({ key: 'publicOnly', label: '只看公办院校' })
  if (f.noCoop) chips.push({ key: 'noCoop', label: '已排除中外合作' })
  if (f.only985) chips.push({ key: 'only985', label: '只看 985 工程' })
  if (f.only211) chips.push({ key: 'only211', label: '只看 211 工程' })
  if (f.onlyDoubleFirstClass) chips.push({ key: 'onlyDoubleFirstClass', label: '只看双一流' })
  if (f.admissionLevel !== DEFAULT_FILTERS.admissionLevel) {
    chips.push({ key: 'admissionLevel', label: `学历层次：${f.admissionLevel}` })
  }
  if (f.admissionBatch !== DEFAULT_FILTERS.admissionBatch) {
    chips.push({ key: 'admissionBatch', label: `录取批次：${f.admissionBatch}` })
  }
  const tuitionCap = normalizeTuitionCap(f.tuitionCap)
  if (tuitionCap != null) chips.push({ key: 'tuitionCap', label: `每学年学费上限：${tuitionCap} 元` })
  return chips
}

export function getActiveFilterLabels(filters = DEFAULT_FILTERS) {
  return buildActiveFilterChips(filters).map((chip) => chip.label)
}

export function clearActiveFilter(filters = DEFAULT_FILTERS, key) {
  const f = { ...DEFAULT_FILTERS, ...filters }
  if (!Object.prototype.hasOwnProperty.call(f, key)) return f
  return { ...f, [key]: DEFAULT_FILTERS[key] }
}
