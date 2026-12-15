// 学历层次 / 录取批次筛选
// 学历层次由批次推导：本科批、本科提前批 → 本科；专科批 → 专科。

export const ADMISSION_LEVEL_ALL = '不限'
export const ADMISSION_BATCH_ALL = '不限'

export const ADMISSION_LEVELS = ['不限', '本科', '专科']
export const ADMISSION_BATCHES = ['不限', '本科批', '本科提前批', '专科批']

export function levelOfBatch(batch) {
  const text = String(batch || '').trim()
  if (!text) return ''
  if (text.includes('专科')) return '专科'
  if (text.includes('本科')) return '本科'
  return ''
}

export function matchesAdmissionLevel(item, level) {
  if (!level || level === ADMISSION_LEVEL_ALL) return true
  return levelOfBatch(item?.batch) === level
}

export function matchesAdmissionBatch(item, batch) {
  if (!batch || batch === ADMISSION_BATCH_ALL) return true
  return String(item?.batch || '').trim() === batch
}

export function countAdmissionLevels(records) {
  const counts = { 本科: 0, 专科: 0 }
  for (const item of records || []) {
    const level = levelOfBatch(item?.batch)
    if (level) counts[level] = (counts[level] || 0) + 1
  }
  return counts
}

export function countAdmissionBatches(records) {
  const counts = {}
  for (const item of records || []) {
    const batch = String(item?.batch || '').trim()
    if (batch) counts[batch] = (counts[batch] || 0) + 1
  }
  return counts
}

export const JUNIOR_COLLEGE_MISSING_MESSAGE =
  '当前库中尚未导入专科批次录取数据，暂时无法显示专科院校。请切换回「本科」或「不限」查看本科推荐。'

export function missingAdmissionDataMessage({ level = ADMISSION_LEVEL_ALL, batch = ADMISSION_BATCH_ALL, levelCounts = {}, batchCounts = {} } = {}) {
  if (level === '专科' && !levelCounts['专科']) return JUNIOR_COLLEGE_MISSING_MESSAGE
  if (batch && batch !== ADMISSION_BATCH_ALL && !batchCounts[batch]) {
    return `当前库中尚未导入「${batch}」录取数据，暂时无法显示该批次院校。`
  }
  return ''
}
