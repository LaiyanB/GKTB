import { gzipSync } from 'node:zlib'
import { isUndergraduateMajor, validateCoverage } from '../src/utils/admissionsPool.js'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'

const SUBJECTS = ['physics', 'history']

function latestMapEntry(map) {
  if (!map) return null
  const years = Object.keys(map)
    .filter(y => map[y] != null && String(map[y]).trim() !== '')
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => b - a)
  return years.length ? [years[0], map[years[0]]] : null
}

function flattenYearNumbers(map) {
  const out = []
  for (const [year, value] of Object.entries(map || {})) {
    const y = Number(year)
    if (Number.isFinite(y) && value != null) out.push(y, value)
  }
  return out
}

export function encodeSubjectSnapshot(subject, records) {
  const dictMap = new Map()
  const dict = []
  const intern = value => {
    const str = String(value || '')
    let index = dictMap.get(str)
    if (index === undefined) {
      index = dict.length
      dictMap.set(str, index)
      dict.push(str)
    }
    return index
  }

  const groupRanksMap = new Map()
  const groupRanks = []
  const internGroupRanks = ranks => {
    const flat = flattenYearNumbers(ranks)
    const key = flat.join(',')
    let index = groupRanksMap.get(key)
    if (index === undefined) {
      index = groupRanks.length
      groupRanksMap.set(key, index)
      groupRanks.push(flat)
    }
    return index
  }

  const rows = records.map(r => {
    const flags =
      (r.coop ? 1 : 0) |
      (r.is985 ? 2 : 0) |
      (r.is211 ? 4 : 0) |
      (r.isDoubleFirstClass ? 8 : 0)

    const latestPlan = latestMapEntry(r.planCounts)
    const latestTuition = latestMapEntry(r.tuitions)
    const tuitionPair = latestTuition
      ? [latestTuition[0], intern(latestTuition[1])]
      : (r.tuition ? [r.tuitionYear || r.latestYear || null, intern(r.tuition)] : null)

    return [
      intern(r.school),
      r.displaySchool && r.displaySchool !== r.school ? intern(r.displaySchool) : -1,
      r.branchCampus ? intern(r.branchCampus) : -1,
      r.campus ? intern(r.campus) : -1,
      intern(r.batch),
      r.round ? intern(r.round) : -1,
      intern(r.groupCode),
      r.group && r.group !== r.groupCode ? intern(r.group) : -1,
      internGroupRanks(r.groupRanks),
      r.majorCode ? intern(r.majorCode) : -1,
      intern(r.major),
      r.specialProgram ? intern(r.specialProgram) : -1,
      intern(r.direction),
      intern(r.province),
      intern(r.city),
      intern(r.type),
      flags,
      intern(r.requirement),
      r.latestYear,
      flattenYearNumbers(r.ranks),
      latestPlan,
      tuitionPair
    ]
  })

  return gzipSync(
    JSON.stringify({ version: 2, subject, total: rows.length, dict, groupRanks, rows }),
    { level: 9 }
  )
}

// 在发布前拒绝缺年、缺科类或重复导入，浏览器只接收已关联的跨年专业记录。
export function prepareAdmissions(rows) {
  const majors = rows.filter(isUndergraduateMajor)
  validateCoverage(majors)
  const records = adaptAdmissions(majors)
  return gzipSync(JSON.stringify({ version: 1, total: records.length, records }))
}

// 按科类拆分并压缩当前有效招生记录：先对全库做完整性校验，再生成紧凑快照。
export function prepareSubjectSnapshots(rows) {
  const majors = rows.filter(isUndergraduateMajor)
  validateCoverage(majors)
  const activeRecords = adaptAdmissions(majors).filter(r => r.isCurrentActive !== false)
  const snapshots = {}
  for (const subject of SUBJECTS) {
    snapshots[subject] = encodeSubjectSnapshot(
      subject,
      activeRecords.filter(r => r.subject === subject)
    )
  }
  return snapshots
}
