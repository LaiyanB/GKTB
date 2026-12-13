import fs from 'fs'
import path from 'path'

const root = process.cwd()
const defaultMuluPath =
  process.argv[2] ||
  path.join(
    'C:',
    'Users',
    'Administrator',
    '.gemini',
    'antigravity',
    'brain',
    '781b4ad3-8a0a-4b91-893b-66dd13db0489',
    'scratch',
    'mulu_physics_2021_2024_majors.csv'
  )

const admissionsPath = path.join(root, 'data', 'normalized', 'admissions.json')
const sqlOutPath = path.join(root, 'scripts', 'backfill-mulu-plan-tuition.sql')
const reportOutPath = path.join(root, 'data', 'normalized', 'mulu-backfill-report.json')

if (!fs.existsSync(defaultMuluPath)) {
  console.error('Missing mulu CSV:', defaultMuluPath)
  process.exit(1)
}
if (!fs.existsSync(admissionsPath)) {
  console.error('Missing admissions.json:', admissionsPath)
  process.exit(1)
}

function parseCSV(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += c
      }
    } else {
      if (c === '"') {
        inQuotes = true
      } else if (c === ',') {
        row.push(field)
        field = ''
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++
        row.push(field)
        field = ''
        if (row.length > 1 || row[0] !== '') rows.push(row)
        row = []
      } else {
        field += c
      }
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

function normSchool(s) {
  return String(s || '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\s+/g, '')
    .replace(/\(.*?校区\)/g, '')
    .replace(/\(.*?学院\)/g, '')
    .replace(/\(.*?中外合作.*?\)/g, '')
    .replace(/\(.*?联合培养.*?\)/g, '')
    .replace(/\(.*?协同培养.*?\)/g, '')
    .replace(/\(.*?地方专项.*?\)/g, '')
    .replace(/\(.*?少数民族.*?\)/g, '')
    .replace(/\(.*?\)/g, '')
    .trim()
}

function normGroup(g) {
  const m = String(g || '').match(/(\d{3})/)
  return m ? m[1] : ''
}

function normText(s) {
  return String(s || '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\s+/g, '')
    .trim()
}

function baseMajor(s) {
  return normText(s)
    .replace(/\(.*$/, '')
    .replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '')
    .trim()
}

function isCoop(s) {
  return /中外合作|联合培养|合作办学|国际班|全英语|中澳|中美|中英|中法|中德|中俄|中新|中韩/.test(String(s || ''))
}

function cleanTuition(t) {
  if (!t) return ''
  let s = String(t)
    .replace(/—\d+—/g, '')
    .replace(/-\d+-/g, '')
    .replace(/普通类[^元年]*?(?=年|$)/g, '')
    .replace(/学地点[:：][^\d]*/g, '')
    .replace(/[:：]住宿费.*$/g, '')
    .replace(/^[：:\s]+/, '')
    .replace(/／/g, '/')
    .replace(/\s+/g, '')
    .trim()
  if (s.includes('元/学年')) {
    const m = s.match(/(\d[\d.~～—-]*元\/学年)/)
    if (m) s = m[1]
  } else if (s.includes('港元/学年')) {
    const m = s.match(/(\d[\d.~～—-]*港元\/学年)/)
    if (m) s = m[1]
  } else if (s.includes('林吉特/学年')) {
    const m = s.match(/(\d[\d.~～—-]*林吉特\/学年)/)
    if (m) s = m[1]
  } else if (s === '免费' || s.startsWith('免费')) {
    s = '免费'
  } else if (s === '待定' || s.startsWith('待定')) {
    s = '待定'
  }
  if (s.length > 30 || s.length < 2) return ''
  if (!/^(\d[\d.~～—-]*(?:元|港元|林吉特|美元|英镑)\/(?:学年|年)|免费|待定|按学分)/.test(s)) return ''
  return s
}

const QUALIFIERS = ['师范', '卓越', '创新', '实验班', '拔尖', '基地', '中外合作', '联合培养', '协同培养', '定向', '广州', '珠海', '深圳', '番禺', '汕尾', '佛山', '东莞', '南海', '石牌', '大学城', '粤海', '丽湖', '五山', '国际校区', '腾班', '荣誉班', '全英语', '注册会计师', '英才班', '强基', '特色班']

function extractFirstSubtag(s) {
  const m = normText(s).match(/\(([^()；;]{2,14})/)
  return m ? m[1] : ''
}

function qualifierScore(admMajor, muluItem) {
  const a = normText(admMajor)
  const b = normText(muluItem.major_name + ' ' + muluItem.campus + ' ' + muluItem.notes)
  let score = 0
  for (const q of QUALIFIERS) {
    const inA = a.includes(q)
    const inB = b.includes(q)
    if (inA && inB) score += 3
    else if (inA !== inB && (q === '中外合作' || q === '师范' || q === '联合培养' || q === '协同培养')) score -= 4
  }
  const subA = extractFirstSubtag(admMajor)
  const subB = extractFirstSubtag(muluItem.major_name)
  if (subA && subB && (subA === subB || subA.includes(subB) || subB.includes(subA))) score += 6
  if (normText(muluItem.major_name) === a) score += 10
  else if (a.startsWith(normText(muluItem.major_name))) score += 5
  return score
}

// 1. Load mulu CSV
const csvRows = parseCSV(fs.readFileSync(defaultMuluPath, 'utf8').replace(/^\uFEFF/, ''))
const header = csvRows[0]
const muluRecords = csvRows.slice(1).map((r) => Object.fromEntries(header.map((k, i) => [k, r[i] ?? ''])))

// Index mulu by:
//  - exactKey: year|normSchool|group3
//  - schoolYearKey: year|normSchool (fallback when group code wasn't formatted cleanly)
//  - schoolBaseTuition: normSchool|baseMajor|coopFlag -> Map(tuition -> count)
const byYSG = new Map()
const bySchoolBaseTuition = new Map()

for (const m of muluRecords) {
  const yr = Number(m.year)
  const sch = normSchool(m.school)
  const grp = normGroup(m.major_group)
  const base = baseMajor(m.major_name)
  if (!yr || !sch || !base) continue

  const plan = m.plan_count && /^\d+$/.test(String(m.plan_count).trim()) ? Number(m.plan_count) : null
  const tuition = cleanTuition(m.tuition)
  const entry = {
    year: yr,
    school: sch,
    group: grp,
    major_name: m.major_name,
    base,
    plan,
    tuition,
    campus: m.campus || '',
    notes: m.notes || '',
    coop: isCoop(m.major_name + m.notes),
  }

  if (grp) {
    const k = `${yr}|${sch}|${grp}`
    if (!byYSG.has(k)) byYSG.set(k, [])
    byYSG.get(k).push(entry)
  }

  if (tuition) {
    const tk = `${sch}|${base}|${entry.coop ? 1 : 0}`
    if (!bySchoolBaseTuition.has(tk)) bySchoolBaseTuition.set(tk, new Map())
    const cntMap = bySchoolBaseTuition.get(tk)
    cntMap.set(tuition, (cntMap.get(tuition) || 0) + 1)
  }
}

// 2. Load admissions.json and backfill
const admissionsObj = JSON.parse(fs.readFileSync(admissionsPath, 'utf8'))
const records = admissionsObj.records

const stats = {
  total_records: records.length,
  physics_records: 0,
  history_records: 0,
  plan_filled_exact: 0,
  tuition_filled_exact: 0,
  tuition_filled_cross_fallback: 0,
  by_year: {},
}

const sqlUpdates = new Map() // dedup key -> {year, subject, school, major_group, major, plan_count, tuition}

for (const rec of records) {
  const yr = Number(rec.year)
  const sub = rec.subject
  if (!stats.by_year[yr]) {
    stats.by_year[yr] = { total: 0, physics: 0, plan_filled: 0, tuition_filled_exact: 0, tuition_filled_fallback: 0 }
  }
  stats.by_year[yr].total++
  if (sub === 'physics') {
    stats.physics_records++
    stats.by_year[yr].physics++
  } else if (sub === 'history') {
    stats.history_records++
  }

  const sch = normSchool(rec.school)
  const grp = normGroup(rec.major_group)
  const base = baseMajor(rec.major)
  const coop = isCoop(rec.major) || String(rec.school_type || '').includes('中外') || String(rec.admission_type || '').includes('中外')

  let newPlan = null
  let newTuition = ''

  // Tier 1: Exact year + physics + school + major_group + major match (for BOTH plan_count & tuition)
  if (sub === 'physics' && sch && grp && base) {
    const cands = byYSG.get(`${yr}|${sch}|${grp}`)
    if (cands) {
      const baseHits = cands.filter((c) => c.base === base || c.base.startsWith(base) || base.startsWith(c.base))
      if (baseHits.length > 0) {
        // Rank candidates by qualifier score (exact name / campus / coop / 师范 match)
        baseHits.sort((a, b) => qualifierScore(rec.major, b) - qualifierScore(rec.major, a))
        const best = baseHits[0]
        if (rec.plan_count == null && best.plan != null && best.plan > 0) {
          // If multiple identical-base hits exist with identical qualifier score, only pick plan if unambiguous (1 hit or best strictly wins)
          const unambiguous = baseHits.length === 1 || qualifierScore(rec.major, baseHits[0]) > qualifierScore(rec.major, baseHits[1])
          if (unambiguous) {
            newPlan = best.plan
          }
        }
        if ((!rec.tuition || !String(rec.tuition).trim()) && best.tuition) {
          newTuition = best.tuition
          stats.tuition_filled_exact++
          stats.by_year[yr].tuition_filled_exact++
        }
      }
    }
  }

  // Tier 2: Tuition-only conservative fallback (same school + same base major + same coop flag, unanimous single tuition)
  if (!newTuition && (!rec.tuition || !String(rec.tuition).trim()) && sch && base) {
    const cntMap = bySchoolBaseTuition.get(`${sch}|${base}|${coop ? 1 : 0}`)
    if (cntMap && cntMap.size === 1) {
      const [onlyTuition] = cntMap.keys()
      newTuition = onlyTuition
      stats.tuition_filled_cross_fallback++
      stats.by_year[yr].tuition_filled_fallback++
    }
  }

  let changed = false
  if (newPlan != null && rec.plan_count == null) {
    rec.plan_count = newPlan
    stats.plan_filled_exact++
    stats.by_year[yr].plan_filled++
    changed = true
  }
  if (newTuition && (!rec.tuition || !String(rec.tuition).trim())) {
    rec.tuition = newTuition
    changed = true
  }

  if (changed) {
    const sk = `${rec.year}|${rec.subject}|${rec.school}|${rec.major_group}|${rec.major}`
    sqlUpdates.set(sk, {
      year: rec.year,
      subject: rec.subject,
      school: rec.school,
      major_group: rec.major_group,
      major: rec.major,
      plan_count: rec.plan_count,
      tuition: rec.tuition || '',
    })
  }
}

// 3. Save updated admissions.json & report
admissionsObj.generated_at = new Date().toISOString()
fs.writeFileSync(admissionsPath, JSON.stringify(admissionsObj, null, 2), 'utf8')
fs.writeFileSync(reportOutPath, JSON.stringify(stats, null, 2), 'utf8')

// 4. Generate batched PostgreSQL UPDATE SQL for Supabase `schools` table
function sqlStr(v) {
  return "'" + String(v ?? '').replace(/'/g, "''") + "'"
}

const allUpdates = [...sqlUpdates.values()]
const sqlLines = [
  '-- 2021-2024 广东省招生专业目录（物理版）增量回填 plan_count 与 tuition',
  `-- 生成时间: ${new Date().toISOString()}`,
  `-- 待更新记录数: ${allUpdates.length} 条（安全幂等：仅回填当前为空的 plan_count / tuition，不覆盖已有值）`,
  '',
  'BEGIN;',
  '',
]

const BATCH_SIZE = 500
for (let i = 0; i < allUpdates.length; i += BATCH_SIZE) {
  const chunk = allUpdates.slice(i, i + BATCH_SIZE)
  sqlLines.push(`-- Batch ${Math.floor(i / BATCH_SIZE) + 1} (${chunk.length} rows)`)
  sqlLines.push('UPDATE schools AS s')
  sqlLines.push('SET')
  sqlLines.push('  plan_count = COALESCE(s.plan_count, v.plan_count),')
  sqlLines.push("  tuition = CASE WHEN COALESCE(s.tuition, '') = '' THEN v.tuition ELSE s.tuition END")
  sqlLines.push('FROM (VALUES')
  chunk.forEach((u, idx) => {
    const planLit = u.plan_count != null ? `${u.plan_count}::integer` : 'NULL::integer'
    const comma = idx < chunk.length - 1 ? ',' : ''
    sqlLines.push(
      `  (${u.year}::integer, ${sqlStr(u.subject)}, ${sqlStr(u.school)}, ${sqlStr(u.major_group)}, ${sqlStr(u.major)}, ${planLit}, ${sqlStr(u.tuition)})${comma}`
    )
  })
  sqlLines.push(') AS v(year, subject, school, major_group, major, plan_count, tuition)')
  sqlLines.push('WHERE s.year = v.year')
  sqlLines.push('  AND s.subject = v.subject')
  sqlLines.push('  AND s.school = v.school')
  sqlLines.push('  AND s.major_group = v.major_group')
  sqlLines.push('  AND s.major = v.major;')
  sqlLines.push('')
}

sqlLines.push('COMMIT;')
fs.writeFileSync(sqlOutPath, sqlLines.join('\n'), 'utf8')

console.log('=== Backfill Complete ===')
console.log(JSON.stringify(stats, null, 2))
console.log(`Generated SQL: ${sqlOutPath} (${allUpdates.length} rows, ${Math.ceil(allUpdates.length / BATCH_SIZE)} batches)`)
