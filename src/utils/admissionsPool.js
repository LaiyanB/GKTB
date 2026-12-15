// 与审核过的 admissions.json 同步更新。按科类、年份分别核对，防止总数相同但年份缺失。
// 仅统计通过下方规则的记录。
const expectedCounts = {
  physics: { 2021: 10713, 2022: 11400, 2023: 12286, 2024: 13215 },
  history: { 2021: 4542, 2022: 4698, 2023: 5015, 2024: 4884 }
}

export function isUndergraduateMajor(row) {
  if (row?.batch !== '本科批' || !['physics', 'history'].includes(row.subject)) return false
  if (row.record_level != null && row.record_level !== 'major') return false
  const major = String(row.major || '').replace(/\s/g, '')
  // 投档表有带换行、非数字组号的「专业组育 211」，不能只匹配纯数字。
  if (!major || /^(?:院校)?专业组|^未标注专业|^[（(]?\d+[）)]?$/.test(major)) return false
  const first = row.subject === 'physics' ? '物理' : '历史'
  return Boolean(String(row.school || '').trim() && String(row.major_group || '').trim()) &&
    Number.isSafeInteger(Number(row.year)) && Number(row.year) > 0 &&
    Number.isSafeInteger(Number(row.min_rank)) && Number(row.min_rank) > 0 &&
    String(row.requirement || '').startsWith('首选' + first) && /[，,]再选\S+$/.test(row.requirement)
}

export function validateCoverage(rows) {
  const remaining = {
    physics: { ...expectedCounts.physics },
    history: { ...expectedCounts.history }
  }
  const ids = new Set()
  for (const { id, subject, year } of rows) {
    if (!Number.isSafeInteger(id) || ids.has(id)) throw new Error('录取记录编号缺失或重复')
    ids.add(id)
    if (!remaining[subject][year]) throw new Error('本科专业数据超出已核验的年份或数量，请核对数据版本')
    remaining[subject][year]--
  }
  for (const [subject, counts] of Object.entries(remaining)) {
    for (const [year, missing] of Object.entries(counts)) {
      if (missing) throw new Error(`本科专业数据不完整：${subject} ${year} 缺少 ${missing} 条`)
    }
  }
}
