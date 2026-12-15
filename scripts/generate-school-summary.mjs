import fs from 'fs'
import path from 'path'
import { BRANCH_CAMPUS_LOCATIONS, CAMPUS_CITY_RULES, resolveAdmissionUnit } from '../src/utils/admissionUnits.js'

const root = process.cwd()

function topCount(counts) {
  let best = ''
  let bestCount = 0
  for (const [value, count] of Object.entries(counts || {})) {
    if (value && count > bestCount) {
      best = value
      bestCount = count
    }
  }
  return best
}

function tuitionAmounts(values) {
  const amounts = []
  for (const value of values) {
    const text = String(value || '').trim()
    if (!text || text === '待定' || text === '免费' || text === '按学分') continue
    for (const m of text.matchAll(/\d+(?:\.\d+)?/g)) amounts.push(Number(m[0]))
  }
  return amounts
}

function formatTuitionRange(amounts) {
  if (amounts.length === 0) return ''
  const min = Math.min(...amounts)
  const max = Math.max(...amounts)
  return min === max ? `${min}元/学年` : `${min}–${max}元/学年`
}

function summarizeRequirements(requirementSets) {
  const out = {}
  for (const subject of ['physics', 'history']) {
    const list = [...(requirementSets?.[subject] || [])].sort((a, b) => a.localeCompare(b, 'zh-CN'))
    if (list.length > 0) out[subject] = list
  }
  return out
}

// 存在专业级异地校区映射的学校，学校汇总沿用学校级主校所在地（universities.json），
// 避免被某个异地校区专业行的省市影响。
const campusRuleSchools = new Set(
  CAMPUS_CITY_RULES.flatMap(rule => (Array.isArray(rule.school) ? rule.school : [rule.school]))
)
const admissionsPath = path.join(root, 'data', 'normalized', 'admissions.json')
const universitiesPath = path.join(root, 'data', 'normalized', 'universities.json')
const outDir = path.join(root, 'data', 'normalized')
const publicDir = path.join(root, 'public', 'data')

fs.mkdirSync(outDir, { recursive: true })
fs.mkdirSync(publicDir, { recursive: true })

if (!fs.existsSync(admissionsPath)) {
  console.error('Missing admissions.json. Run npm run map:data first.')
  process.exit(1)
}

const admissions = JSON.parse(fs.readFileSync(admissionsPath, 'utf-8'))
const universities = JSON.parse(fs.readFileSync(universitiesPath, 'utf-8'))

// 数据流水线重跑 map:data 会丢掉 tuition 字段（原始 xlsx 无学费列），
// 因此用已提交的学费区间快照兜底，保证重跑后卡片上的学费区间仍可展示。
const tuitionRangesPath = path.join(outDir, 'school-tuition-ranges.json')
const tuitionRanges = new Map()
if (fs.existsSync(tuitionRangesPath)) {
  const snapshot = JSON.parse(fs.readFileSync(tuitionRangesPath, 'utf-8'))
  for (const row of snapshot.records || []) {
    if (row && row.school) tuitionRanges.set(row.school, row)
  }
}

// Build a lookup: school → province, city, tags
const uniMap = new Map()
for (const u of universities.records) {
  uniMap.set(u.school, {
    province: u.province || '',
    city: u.city || '',
    is_985: u.is_985 ?? false,
    is_211: u.is_211 ?? false,
    is_double_first_class: u.is_double_first_class ?? false
  })
}

// Aggregate by independent display_school (preserving branch campuses like 哈工大深圳/威海) → subject → year
// For each display_school+subject+year, pick the lowest score and its corresponding rank
const schoolMap = new Map() // displaySchool -> { school, base_school, branch_campus, province, city, is_*, subjects: { subject: { year: { min_score, min_rank } } } }

for (const row of admissions.records) {
  if (row.batch !== '本科批' || !row.major || /^(院校)?专业组/.test(row.major.trim())) continue
  if (row.record_level && row.record_level !== 'major') continue
  if (!row.requirement?.startsWith(row.subject === 'physics' ? '首选物理' : '首选历史')) continue
  const rec = { ...row, ...resolveAdmissionUnit(row) }
  if (!rec.school) continue
  if (!rec.subject || (rec.subject !== 'physics' && rec.subject !== 'history')) continue
  if (!rec.year) continue

  const schoolKey = rec.display_school || rec.school

  let entry = schoolMap.get(schoolKey)
  if (!entry) {
    const meta = uniMap.get(schoolKey) || uniMap.get(rec.school) || { province: '', city: '', is_985: false, is_211: false, is_double_first_class: false }
    const branchLocation = BRANCH_CAMPUS_LOCATIONS[rec.branch_campus]
    // 普通高校的异地校区只在专业级记录中生效，学校汇总保留主校所在地：
    // 有异地校区规则的学校优先取学校级索引，其余学校保持原有首行取值逻辑。
    const useMetaLocation = campusRuleSchools.has(rec.school) || Boolean(rec.branch_campus)
    entry = {
      school: schoolKey,
      base_school: rec.school,
      branch_campus: rec.branch_campus || '',
      province: branchLocation?.province || (useMetaLocation ? meta.province : row.province) || rec.province,
      city: branchLocation?.city || (useMetaLocation ? meta.city : row.city) || rec.city,
      is_985: meta.is_985,
      is_211: meta.is_211,
      is_double_first_class: meta.is_double_first_class,
      subjects: {},
      schoolTypeCounts: {},
      tuitionValues: new Set(),
      requirementSets: { physics: new Set(), history: new Set() }
    }
    schoolMap.set(schoolKey, entry)
  }

  if (rec.school_type && String(rec.school_type).trim()) {
    const type = String(rec.school_type).trim()
    entry.schoolTypeCounts[type] = (entry.schoolTypeCounts[type] || 0) + 1
  }
  if (rec.tuition && String(rec.tuition).trim()) entry.tuitionValues.add(String(rec.tuition).trim())
  if (rec.requirement && String(rec.requirement).trim()) entry.requirementSets[rec.subject].add(String(rec.requirement).trim())

  // Init subject group
  if (!entry.subjects[rec.subject]) {
    entry.subjects[rec.subject] = {}
  }

  const yearKey = String(rec.year)
  const existing = entry.subjects[rec.subject][yearKey]

  const score = rec.min_score
  const rank = rec.min_rank

  if (!existing) {
    entry.subjects[rec.subject][yearKey] = { min_score: score, min_rank: rank }
  } else {
    // Update to lower score if new score is smaller (and valid)
    if (score != null && (existing.min_score == null || score < existing.min_score)) {
      existing.min_score = score
      existing.min_rank = rank
    }
  }
}

// Sort schools alphabetically by Chinese
const sortedSchools = [...schoolMap.values()].sort((a, b) => a.school.localeCompare(b.school, 'zh-CN'))

// Remove unused subjects (empty after agg)
for (const s of sortedSchools) {
  s.school_type = topCount(s.schoolTypeCounts)
  s.batch = '本科批'
  s.data_year = Math.max(0, ...Object.values(s.subjects || {}).flatMap((byYear) => Object.keys(byYear).map(Number)))
  const amounts = tuitionAmounts(s.tuitionValues)
  if (amounts.length > 0) {
    s.tuition_min = Math.min(...amounts)
    s.tuition_max = Math.max(...amounts)
    s.tuition_range = formatTuitionRange(amounts)
  } else {
    const snap = tuitionRanges.get(s.school)
    if (snap && snap.tuition_range) {
      s.tuition_min = snap.tuition_min
      s.tuition_max = snap.tuition_max
      s.tuition_range = snap.tuition_range
    }
  }
  s.requirements = summarizeRequirements(s.requirementSets)
  delete s.schoolTypeCounts
  delete s.tuitionValues
  delete s.requirementSets

  for (const subj of Object.keys(s.subjects)) {
    const years = Object.keys(s.subjects[subj])
    // Remove years where both min_score and min_rank are null
    for (const y of years) {
      if (s.subjects[subj][y].min_score == null && s.subjects[subj][y].min_rank == null) {
        delete s.subjects[subj][y]
      }
    }
    // Remove subject if all years are empty
    if (Object.keys(s.subjects[subj]).length === 0) {
      delete s.subjects[subj]
    }
  }
  // Remove subjects field entirely if empty
  if (Object.keys(s.subjects).length === 0) {
    delete s.subjects
  }
}

for (const s of sortedSchools) {
  if (!s.school_type) delete s.school_type
  if (!s.tuition_range) {
    delete s.tuition_min
    delete s.tuition_max
    delete s.tuition_range
  }
  if (Object.keys(s.requirements).length === 0) delete s.requirements
  if (!s.data_year) delete s.data_year
}

const output = {
  generated_at: new Date().toISOString(),
  total: sortedSchools.length,
  records: sortedSchools
}

const outPath = path.join(outDir, 'school-summary.json')
const publicPath = path.join(publicDir, 'school-summary.json')

fs.writeFileSync(outPath, JSON.stringify(output, null, 2), 'utf-8')
fs.writeFileSync(publicPath, JSON.stringify(output), 'utf-8')

// Quick stats
let phy2024 = 0, his2024 = 0, hasAny2024 = 0
for (const s of sortedSchools) {
  const phy = s.subjects?.physics?.['2024']
  const his = s.subjects?.history?.['2024']
  if (phy) phy2024++
  if (his) his2024++
  if (phy || his) hasAny2024++
}

console.log(`school-summary.json generated.`)
console.log(`Total schools: ${sortedSchools.length}`)
console.log(`Schools with physics 2024: ${phy2024}`)
console.log(`Schools with history 2024: ${his2024}`)
console.log(`Schools with any 2024 data: ${hasAny2024}`)
