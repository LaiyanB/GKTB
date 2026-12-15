import { buildFavoriteKey } from './favoritesSync.js'
import { classifyRecord, forecastRecord } from './predict.js'
import { matchesElectives } from './electives.js'

const joinValues = values => [...new Set(values.filter(Boolean))].join('、')

// 建索引时不使用推荐页的城市、专业或费用筛选，以免漏掉同组专业。
export function indexGroups(records, targetYear) {
  const groups = new Map()
  for (const record of records) {
    if (!record.isCurrentActive || !record.groupCode || record.groupCode === '未标注专业组') continue
    const key = buildFavoriteKey({ ...record, kind: 'group', targetYear })
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(record)
  }
  return groups
}

export function snapshotGroup(records, { targetYear, subject, electives, rank, rankToScoreFor }) {
  const first = records[0]
  const majors = records.map(r => ({
    name: r.major, code: r.majorCode, campus: r.campus, requirement: r.requirement,
    tuition: r.tuitions?.[r.latestYear] || ''
  }))
  const ranks = { ...first.groupRanks }
  const prediction = forecastRecord({ subject: first.subject, ranks }, targetYear)
  const eligible = first.subject === subject && records.every(r => matchesElectives(r.requirement, electives))
  const level = eligible ? classifyRecord(rank, prediction.predictedRank, rankToScoreFor(subject)).level : null
  return {
    kind: 'group', targetYear, admissionYear: first.latestYear,
    school: first.school, displaySchool: first.displaySchool, subject: first.subject,
    is985: first.is985, is211: first.is211, isDoubleFirstClass: first.isDoubleFirstClass,
    province: first.province, branchCampus: first.branchCampus,
    batch: first.batch, round: first.round, groupCode: first.groupCode, group: first.groupCode,
    city: joinValues(records.map(r => r.city)), majors,
    major: joinValues(majors.map(m => m.campus ? `[${m.campus}]${m.name}` : m.name)),
    requirement: joinValues(majors.map(m => m.requirement)),
    tuition: joinValues(majors.map(m => m.tuition)),
    ranks, dataYears: prediction.dataYears, predictedRank: prediction.predictedRank, level
  }
}
