// 与审核过的 admissions.json 同步更新。按科类、年份分别核对，防止总数相同但年份缺失。
// 仅统计通过下方规则的记录。本科层次包含「本科批」与「本科提前批」两个批次（专科批不在本池内）。
const expectedCounts = {
  physics: { 2021: 10716, 2022: 12234, 2023: 12286, 2024: 13215 },
  history: { 2021: 4546, 2022: 5103, 2023: 5015, 2024: 4884 }
}

export const UNDERGRADUATE_BATCHES = ['本科批', '本科提前批']

export function isUndergraduateMajor(row) {
  if (!UNDERGRADUATE_BATCHES.includes(row?.batch) || !['physics', 'history'].includes(row.subject)) return false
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
const PAGE_SIZE = 1000

export function latestMajorYear(subject) {
  return Math.max(...Object.keys(expectedCounts[subject]))
}

export async function loadAdmissionPages(client, signal, filters = {}) {
  const rows = []
  let total
  let offset = 0
  let lastId = -Infinity
  do {
    const query = client.from('schools').select('*', { count: 'exact' })
    for (const [column, value] of Object.entries(filters)) query.eq(column, value)
    const { data, count, error } = await query
      .order('id', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1)
      .abortSignal(signal)
    if (error) throw error
    if (!Number.isSafeInteger(count) || count < 0 || (total !== undefined && count !== total)) {
      throw new Error('无法确认录取记录总数或加载期间总数发生变化')
    }
    total = count
    if (!Array.isArray(data) || data.length !== Math.min(PAGE_SIZE, total - offset)) {
      throw new Error('录取数据分页被截断，请检查服务端行数上限')
    }
    for (const row of data) {
      const id = Number(row?.id)
      if (row?.id == null || !Number.isSafeInteger(id) || id <= lastId) {
        throw new Error('录取记录编号缺失、重复或乱序')
      }
      lastId = id
      rows.push(row)
    }
    offset += data.length
  } while (offset < total)

  return rows
}

export async function loadAdmissions(client, signal) {
  const rows = await loadAdmissionPages(client, signal)
  const majors = rows.filter(isUndergraduateMajor)
  if (rows.length > 0) validateCoverage(majors)
  return majors
}
