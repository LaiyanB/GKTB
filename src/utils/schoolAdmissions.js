import { adaptAdmissions, normalizeGroupCode } from './adaptAdmissions.js'
import { resolveAdmissionUnit } from './admissionUnits.js'
import { latestMajorYear, loadAdmissionPages } from './admissionsPool.js'

export async function loadSchoolAdmissions(client, school, subject, signal) {
  const base = school.base_school || school.school
  const rows = await loadAdmissionPages(client, signal, { school: base, subject, batch: '本科批' })
  const unitRows = rows.filter(row =>
    row.school === base && row.subject === subject && row.batch === '本科批' &&
    resolveAdmissionUnit(row).display_school === school.school
  )

  // 单校可能只有往年记录，不能用该校最后一次招生年份判断是否仍在招生。
  const majors = adaptAdmissions(unitRows, { includeDetails: true, currentYear: latestMajorYear(subject) })
  const years = new Set(majors.flatMap(m => Object.keys(m.ranks)))
  if (Object.keys(school.subjects?.[subject] || {}).some(year => !years.has(year))) {
    throw new Error('专业记录与院校索引不一致')
  }

  // 组级投档表可能重复导入。保留不同口径的记录，绝不把组计划分摊到专业。
  const groups = new Map()
  for (const row of unitRows) {
    if (row.record_level !== 'group' && !/^(院校)?专业组/.test(String(row.major).replace(/\s/g, ''))) continue
    if (!row.major_group || !row.year) continue
    const group = {
      year: row.year, code: normalizeGroupCode(row.major_group), requirement: row.requirement,
      score: row.min_score, rank: row.min_rank, plan: row.plan_count, tuition: row.tuition,
      type: row.admission_type, round: row.round
    }
    groups.set(JSON.stringify(group), group)
  }
  const groupLines = [...groups.values()].sort((a, b) => b.year - a.year || a.code.localeCompare(b.code))
  majors.sort((a, b) => b.latestYear - a.latestYear || a.groupCode.localeCompare(b.groupCode) ||
    a.ranks[a.latestYear] - b.ranks[b.latestYear])
  return { majors, groupLines }
}
