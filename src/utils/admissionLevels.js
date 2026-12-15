// 学历层次 / 录取批次筛选的纯函数。
// 录取数据只有 batch（如「本科批」「本科提前批」「专科批」），学历层次由批次名推导：
// 含「专科」→ 专科，含「本科」→ 本科。

export const EDUCATION_LEVEL_OPTIONS = ['不限', '本科', '专科']

export const BATCH_OPTIONS = ['不限', '本科批', '本科提前批', '专科批', '提前批本科', '提前批专科']

export function educationLevelOfBatch(batch) {
  const text = String(batch || '')
  if (text.includes('专科')) return '专科'
  if (text.includes('本科')) return '本科'
  return ''
}

export function matchesEducationLevel(record, educationLevel) {
  if (!educationLevel || educationLevel === '不限') return true
  return educationLevelOfBatch(record?.batch) === educationLevel
}

export function matchesBatch(record, batch) {
  if (!batch || batch === '不限') return true
  return String(record?.batch || '').trim() === batch
}

// 汇总当前数据池实际覆盖的批次与学历层次，用来给出「尚未导入」的明确提示。
export function summarizeAdmissionCoverage(records) {
  const batches = new Set()
  const levels = new Set()
  for (const record of records || []) {
    const batch = String(record?.batch || '').trim()
    if (!batch) continue
    batches.add(batch)
    const level = educationLevelOfBatch(batch)
    if (level) levels.add(level)
  }
  return {
    batches: [...batches].sort(),
    levels: EDUCATION_LEVEL_OPTIONS.filter((level) => levels.has(level))
  }
}

// 选中的层级/批次在当前数据中没有任何记录时，明确说明是「尚未导入」而不是静默返回空。
export function missingFilterNotice({ educationLevel = '不限', batch = '不限', coverage } = {}) {
  const levels = coverage?.levels || []
  const batches = coverage?.batches || []
  const notes = []
  if (educationLevel !== '不限' && !levels.includes(educationLevel)) {
    notes.push(`当前数据库尚未导入${educationLevel}层次录取数据（已导入层次：${levels.join('、') || '无'}），暂时无法筛选${educationLevel}保底。`)
  }
  if (batch !== '不限' && !batches.includes(batch)) {
    notes.push(`当前数据库尚未导入${batch}批次录取数据（已导入批次：${batches.join('、') || '无'}），暂时无法生成该批次推荐。`)
  }
  return notes.join('；')
}

export function formatAdmissionLevel(item) {
  const level = educationLevelOfBatch(item?.batch)
  const batch = String(item?.batch || '').trim()
  if (level && batch) return `${level} · ${batch}`
  return batch || level || '层次未标注'
}
