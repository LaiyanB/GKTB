import { isUndergraduateMajor } from './admissionsPool.js'

// 清洗专业名：去掉括号中的课程代码、办学地点、招生类型、住宿费、
// 专业含列表、外语要求、学费、分校信息等冗余内容
// 保留有意义的后缀如 （八年制）（师范）（创新班）
export function simplifyMajor(raw) {
  if (!raw) return ''
  var s = String(raw)

  // 修复常见格式缺陷
  s = s.replace(/专业办学地点/g, '专业；办学地点')
  s = s.replace(/专业住宿费/g, '专业；住宿费')

  // 判断括号内容是否为行政信息的辅助函数
  function isBureaucratic(parenContent) {
    return /含.{0,20}专业|住宿费|办学地点|外语语种|学费|不招|特征要求|成绩要求|备注：|全英文|辅修|ACCA|分流|培养.*人才|授课|马来西亚|林吉特|协同培养|联合培养|中外合作/.test(parenContent)
  }

  // 迭代剥离含行政信息的括号（最多6轮，处理嵌套）
  var changed = true
  for (var round = 0; round < 6 && changed; round++) {
    changed = false
    // 匹配最内层括号
    s = s.replace(/（([^（）]*)）/g, function (match, content) {
      if (isBureaucratic(content)) {
        changed = true
        return ''
      }
      return match
    })
  }

  // 处理无括号或残留的行内关键词
  s = s.replace(/[（(]非定向[）)]/g, '')
  s = s.replace(/[（(]定向[）)]/g, '')
  s = s.replace(/[（(]地方专项[）)]/g, '')

  // 课程代码类：（090301.动物科学+090701.草业科学）
  s = s.replace(/（\d{3,6}\.[^）]+(?:[+＋][^）]*)?）/g, '')
  // 金额类
  s = s.replace(/（\d+[元美][^）]{0,30}）/g, '')
  // 残余含校区/分校/学院的括号
  s = s.replace(/（[^）]*(?:分校|校区|学院)[^）]*）/g, '')
  // 残余含住宿费/学费的括号
  s = s.replace(/（[^）]*(?:住宿费|学费)[^）]*）/g, '')

  // 收尾
  s = s.replace(/（）/g, '')
  s = s.replace(/\(\)/g, '')
  s = s.replace(/[；;]+/g, '；')
  s = s.replace(/^[；;]+|[；;]+$/g, '')
  s = s.replace(/\s+/g, '')
  s = s.replace(/[（(]\s*[）)]/g, '')

  return s.trim()
}

/**
 * 识别有报考资格限制或特殊收费的招生项目（基于原始专业名）。
 * 这些项目的录取位次通常明显低于普通类，不能代表普通考生的录取难度。
 * @returns {string} 项目标签；普通类返回空字符串
 */
export function detectSpecialProgram(raw, admissionType = '') {
  const s = `${raw || ''} ${admissionType || ''}`
  if (/中外合作|合作办学/.test(s)) return '中外合作'
  if (/预科/.test(s)) return '预科'
  if (/专项/.test(s)) return '专项计划'
  if (/民族班|招生特征少数民族|只招.{0,30}少数民族/.test(s)) return '少数民族'
  if (/(^|[^非])定向/.test(s)) return '定向'
  if (/边防|港澳台|华侨/.test(s)) return '特殊类型'
  return ''
}

import { resolveAdmissionUnit } from './admissionUnits.js'
export { extractCampus, extractBranchCampus, formatSchoolWithCampus } from './admissionUnits.js'

export function normalizeGroupCode(rawGroup) {
  const s = String(rawGroup || '')
    .replace(/[（()）\s]/g, '')
    .replace(/专业组$|组$/g, '')
    .trim()
  return s || '未标注专业组'
}

// 从原始专业名提取培养方向。简化后的展示名、组号、位次均不足以识别方向。
// 保留课程、双学位、试点班等标记，将不同年份夹带的费用、地点、选科说明剥离。
function trackName(row) {
  const raw = String(row.major || '').replace(/\s/g, '').replaceAll('(', '（').replaceAll(')', '）')
  const [base, ...notes] = raw.split(/[（）]/)
  const labels = new Set()
  for (const note of notes) {
    const part = note.split(/[；;]|[，,](?=住宿|学费|含|第|办学|不招|外语|成绩|特征|具体培养|请查看|专业课)/)[0]
    if (!part || /^(非定向|定向|中外合作办学|[四五六\d]年)$/.test(part)) continue
    if (/^(含|学费|住宿|外语|成绩|不招|办学|特征|备注|因用人单位|培养地点|只招|只录取|[0-9]{4,}\.)/.test(part)) continue
    if (/^(?:[^，,]+)?(?:校区|分校)$/.test(part)) continue
    const name = part.replace(/双学士：/g, '双学士')
      .replace(/^培养(.+双学士学位)复合型人才$/, '$1').replace(/^培养(.+)人才$/, '$1')
      .replace(/[“”"\s]/g, '').replace(/^中外合作办学，/, '')
    if (name) labels.add(name)
  }
  return (base || simplifyMajor(raw)) + [...labels].map(s => '（' + s + '）').join('')
}

function groupBy(rows, keyFor) {
  const groups = new Map()
  for (const row of rows) {
    const key = keyFor(row)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return groups
}

// 仅串联各年方向唯一、校区不冲突的候选。只要某年出现
// 多个候选，该年逐条保留为独立记录，绝不复用到另一方向或按排位猜测。
function* splitTracks(samples) {
  const campuses = new Set(samples.map(r => r.campus).filter(Boolean))
  const multiple = new Set(samples.map(r => r.year)).size !== samples.length
  const byCampus = groupBy(samples, r => campuses.size > 1 || multiple ? r.campus : '')
  for (const rows of byCampus.values()) {
    const singletons = []
    for (const sameYear of groupBy(rows, r => Number(r.year)).values()) {
      if (sameYear.length === 1) singletons.push(sameYear[0])
      else for (const row of sameYear) yield [row]
    }
    if (singletons.length) yield singletons.sort((a, b) => b.year - a.year)
  }
}

function attachHistoricalSample(item, year, row) {
  item.ranks[year] = Number(row.min_rank)
  if (row.min_score) item.scores[year] = Number(row.min_score)
  if (row.plan_count != null && row.plan_count !== '') item.planCounts[year] = Number(row.plan_count)
  if (item.detailsByYear) {
    item.detailsByYear[year] = { group: normalizeGroupCode(row.major_group), description: row.major }
  }
  if (row.tuition && String(row.tuition).trim()) {
    item.tuitions[year] = String(row.tuition).trim()
  }
  if (row.requirement && String(row.requirement).trim()) {
    item.requirementsByYear[year] = String(row.requirement).trim()
  }
}

export function adaptAdmissions(rawRows, { includeDetails = false, currentYear } = {}) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return []

  // 第一阶段：按「跨年专业族」归桶（不把仅 2021 存在的 admission_type、跨年易变的专业组号、校内办学点打断历史曲线）
  // 同时记录各科类最新专业级年份，用于拦截过时旧选科/已停招记录进入推荐。
  const families = new Map()
  // 按各年真实组号汇总，避免专业换组后把原组的排位带入新组。
  const ranksByGroup = new Map()
  // 按「科类 + 批次」分别记录最新专业级年份：本科提前批只有 2021/2022 数据，
  // 不能拿本科批的 2024 年去判它「过期」而整批过滤掉。
  const latestMajorYearBySubjectBatch = {}

  for (const row of rawRows) {
    if (!isUndergraduateMajor(row)) continue

    const year = Number(row.year)
    const latestKey = row.subject + '::' + row.batch
    latestMajorYearBySubjectBatch[latestKey] = Math.max(latestMajorYearBySubjectBatch[latestKey] || 0, year)

    const specialProgram = detectSpecialProgram(row.major, row.admission_type)
    const unit = resolveAdmissionUnit(row)
    const groupKey = [row.subject, row.batch, row.round || '', unit.display_school, normalizeGroupCode(row.major_group)].join('::')
    if (!ranksByGroup.has(groupKey)) ranksByGroup.set(groupKey, {})
    const groupRanks = ranksByGroup.get(groupKey)
    groupRanks[year] = Math.max(groupRanks[year] || 0, Number(row.min_rank))
    const name = trackName(row)
    const key = [
      row.subject, row.batch, row.round || '', unit.display_school,
      row.major_code || '', name, specialProgram, row.direction || ''
    ].join('::')
    if (!families.has(key)) families.set(key, new Map())
    const signature = JSON.stringify([
      year, row.major_group, row.major, unit.campus, row.requirement, row.admission_type,
      row.min_score, row.min_rank, row.plan_count, row.tuition, row.direction
    ])
    families.get(key).set(signature, { ...row, ...unit, name, specialProgram, groupRanks })
  }

  const results = []
  for (const [seriesKey, samples] of families) {
    for (const track of splitTracks([...samples.values()])) {
      const anchor = track[0]
      const { subject, school, name, specialProgram } = anchor
      const latestYear = Number(anchor.year)
      const groupCode = normalizeGroupCode(anchor.major_group)
      const admissionType = String(anchor.admission_type || '').trim()
      const major = specialProgram && !name.includes(specialProgram.slice(0, 2))
        ? name + '（' + specialProgram + '）' : name
      const item = {
        id: [seriesKey, groupCode, latestYear, anchor.id ?? results.length].join('::'),
        seriesKey,
        subject,
        school,
        displaySchool: anchor.display_school,
        branchCampus: anchor.branch_campus,
        campus: anchor.campus,
        rawSchool: anchor.raw_school || anchor.display_school,
        batch: anchor.batch,
        round: anchor.round || '',
        admissionType,
        group: anchor.major_group || groupCode,
        groupCode,
        groupRanks: anchor.groupRanks,
        majorCode: String(anchor.major_code || '').trim(),
        major,
        specialProgram,
        direction: anchor.direction || '其他',
        province: anchor.province || '',
        city: anchor.city || '待补充',
        type: track.find(r => r.school_type)?.school_type || '待补充',
        coop: specialProgram === '中外合作' || String(anchor.school_type || '').includes('中外') || admissionType.includes('中外'),
        is985: Boolean(anchor.is_985),
        is211: Boolean(anchor.is_211),
        isDoubleFirstClass: Boolean(anchor.is_double_first_class),
        requirement: String(anchor.requirement || '').trim(),
        latestYear,
        isCurrentActive: latestYear === (currentYear ?? latestMajorYearBySubjectBatch[subject + '::' + anchor.batch]),
        requirementsByYear: {},
        ranks: {},
        scores: {},
        planCounts: {},
        tuitions: {},
        tuition: '',
        tuitionYear: null,
        conflicts: [],
        hasConflict: false,
        note: '按同一招生单位和培养方向关联历年排位，选科与专业组以最新记录为准。'
      }
      if (includeDetails) item.detailsByYear = {}
      for (const row of track) {
        attachHistoricalSample(item, Number(row.year), row)
        if (!item.tuition && item.tuitions[row.year]) {
          item.tuition = item.tuitions[row.year]
          item.tuitionYear = Number(row.year)
        }
      }
      results.push(item)
    }
  }
  return results
}
