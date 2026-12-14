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

const OVERSEAS_CAMPUS_RE = /大学.{0,12}分校|学院.{0,12}分校|马来西亚/

const BRANCH_CAMPUS_LOCATIONS = {
  '深圳': { province: '广东', city: '深圳' },
  '威海': { province: '山东', city: '威海' },
  '珠海校区': { province: '广东', city: '珠海' },
  '苏州校区': { province: '江苏', city: '苏州' },
  '北京': { province: '北京', city: '北京' },
  '武汉': { province: '湖北', city: '武汉' },
  '华东': { province: '山东', city: '青岛' },
  '东莞': { province: '广东', city: '东莞' },
  '马来西亚分校': { province: '马来西亚', city: '雪兰莪' }
}

function isCleanCampusLabel(text) {
  if (!text) return false
  const s = String(text).trim()
  if (!s || s.length > 14) return false
  if (/[，,；;。、（）()]|住宿费|学费|全英文|培养/.test(s)) return false
  if (OVERSEAS_CAMPUS_RE.test(s) && s !== '马来西亚分校') return false
  return true
}

/**
 * 提取独立招生分校/异地校区标识（如哈工大深圳/威海、山大威海、北师大珠海校区、中地大北京/武汉等）。
 * 仅此类独立分校会拆分院校推荐卡与详情页；校内普通办学点不会拆分院校。
 */
export function extractBranchCampus(row) {
  if (!row) return ''
  if (row.branch_campus && isCleanCampusLabel(row.branch_campus)) {
    return String(row.branch_campus).trim()
  }

  const rawSchool = String(row.raw_school || '').replace(/（/g, '(').replace(/）/g, ')').trim()
  const parenMatch = rawSchool.match(/\(([^()]+)\)/)
  if (parenMatch) {
    const inner = parenMatch[1].trim()
    if (!/中外合作|联合培养|协同培养|地方专项|少数民族|高收费|艺术|体育/.test(inner)) {
      if (rawSchool.includes('克拉玛依校区')) return ''
      return inner
    }
  }

  const rawMajor = String(row.major || '')
  if (rawSchool === '北京师范大学' && /珠海校区/.test(rawMajor)) return '珠海校区'
  if (rawSchool === '厦门大学' && /马来西亚/.test(rawMajor)) return '马来西亚分校'

  return ''
}

/**
 * 提取干净的办学校区名称（兼容「办学地点：XX校区」及 2022 无前缀括号后缀「（XX校区）」）。
 * 截断至「校区/分校」，排除住宿费、培养说明与海外合作分校干扰。
 */
export function extractCampus(row) {
  if (!row) return ''
  const branch = extractBranchCampus(row)
  if (branch) return branch

  if (row.campus && isCleanCampusLabel(row.campus)) {
    return String(row.campus).trim()
  }

  const rawMajor = String(row.major || '')
  const locMatch = rawMajor.match(/办学地点[：:]\s*([^\s；;，,。、（）()]*?(?:校区|分校))/)
  if (locMatch && !OVERSEAS_CAMPUS_RE.test(locMatch[1])) {
    const cleaned = locMatch[1].replace(/^第一[、,至二三四\d]*学年/, '').trim()
    if (cleaned && cleaned.length <= 14 && /(?:校区|分校)$/.test(cleaned)) {
      return cleaned
    }
  }

  const parens = [...rawMajor.matchAll(/[（(]([^（）()]+)[）)]/g)]
  for (let i = parens.length - 1; i >= 0; i -= 1) {
    const inner = parens[i][1].trim()
    if (OVERSEAS_CAMPUS_RE.test(inner)) continue
    if (/^[\u4e00-\u9fa5A-Za-z0-9·]{1,12}(?:校区|分校)$/.test(inner)) {
      return inner
    }
    const sub = inner.match(/(?:^|[；;，,。、]|学年)([\u4e00-\u9fa5A-Za-z0-9·]{1,10}(?:校区|分校))/)
    if (sub && !OVERSEAS_CAMPUS_RE.test(sub[1])) {
      return sub[1]
    }
  }

  return ''
}

export function normalizeGroupCode(rawGroup) {
  const s = String(rawGroup || '')
    .replace(/[（()）\s]/g, '')
    .replace(/专业组$|组$/g, '')
    .trim()
  return s || '未标注专业组'
}

export function formatSchoolWithCampus(school, branchCampus) {
  if (!branchCampus) return school
  if (String(school || '').includes(branchCampus)) return school
  return `${school}（${branchCampus}）`
}

function attachHistoricalSample(item, year, row) {
  item.ranks[year] = Number(row.min_rank)
  if (row.min_score) item.scores[year] = Number(row.min_score)
  if (row.plan_count) item.planCounts[year] = Number(row.plan_count)
  if (row.tuition && String(row.tuition).trim()) {
    item.tuitions[year] = String(row.tuition).trim()
  }
  if (row.requirement && String(row.requirement).trim()) {
    item.requirementsByYear[year] = String(row.requirement).trim()
  }
}

export function adaptAdmissions(rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return []

  // 第一阶段：按「跨年专业族」归桶（不把仅 2021 存在的 admission_type、跨年易变的专业组号、校内办学点打断历史曲线）
  // 同时记录各科类最新专业级年份，用于拦截过时旧选科/已停招记录进入推荐。
  const families = new Map()
  const latestMajorYearBySubject = {}

  for (const row of rawRows) {
    if (!row || !row.year || !row.subject || !row.school || !row.min_rank) continue
    if (row.subject !== 'physics' && row.subject !== 'history') continue

    const year = Number(row.year)
    const minRank = Number(row.min_rank)
    if (!Number.isFinite(year) || year <= 0 || !Number.isFinite(minRank) || minRank <= 0) continue

    const rawMajorText = String(row.major || '').trim()
    const isGroupPlaceholder = /^专业组\d*$/.test(rawMajorText)
    if (!isGroupPlaceholder) {
      if (!latestMajorYearBySubject[row.subject] || year > latestMajorYearBySubject[row.subject]) {
        latestMajorYearBySubject[row.subject] = year
      }
    }

    const specialProgram = detectSpecialProgram(row.major, row.admission_type)
    const simplified = simplifyMajor(row.major || '')
    const branchCampus = extractBranchCampus(row)
    const displaySchool = row.display_school || formatSchoolWithCampus(row.school, branchCampus)
    const batch = String(row.batch || '').trim()
    const round = String(row.round || '').trim()
    const majorFamilyKey = String(row.major_code || '').trim() || simplified || '未标注专业'

    const seriesKey = [
      row.subject,
      batch,
      round,
      displaySchool,
      majorFamilyKey,
      specialProgram
    ].join('::')

    if (!families.has(seriesKey)) {
      families.set(seriesKey, {
        seriesKey,
        subject: row.subject,
        batch,
        round,
        school: row.school,
        displaySchool,
        branchCampus,
        simplified,
        majorFamilyKey,
        specialProgram,
        byYear: new Map()
      })
    }

    const family = families.get(seriesKey)
    if (!family.byYear.has(year)) family.byYear.set(year, [])
    family.byYear.get(year).push(row)
  }

  // 第二阶段：以每个专业族的最新年份记录为资格锚点（最新专业组、最新选科要求、最新校区与城市），
  // 保留同一年内的不同专业组与不同培养方向，并向前回溯拼接 2021–2024 完整历史位次曲线。
  const results = []

  for (const family of families.values()) {
    const yearsDesc = [...family.byYear.keys()].sort((a, b) => b - a)
    if (yearsDesc.length === 0) continue

    const anchorYear = yearsDesc[0]
    const activeTargetYear = latestMajorYearBySubject[family.subject] || anchorYear
    const isCurrentActive = anchorYear >= activeTargetYear

    const anchorRows = family.byYear.get(anchorYear)
    const byGroup = new Map()
    for (const r of anchorRows) {
      const gc = normalizeGroupCode(r.major_group)
      if (!byGroup.has(gc)) byGroup.set(gc, [])
      byGroup.get(gc).push(r)
    }

    const multiGroupAtAnchor = byGroup.size > 1

    for (const [groupCode, groupRows] of byGroup.entries()) {
      const sortedRows = groupRows.slice().sort((a, b) => Number(a.min_rank) - Number(b.min_rank))
      const uniqueTracks = []
      for (const r of sortedRows) {
        const dup = uniqueTracks.some(
          (t) => Number(t.min_rank) === Number(r.min_rank) && String(t.requirement || '') === String(r.requirement || '')
        )
        if (!dup) uniqueTracks.push(r)
      }

      const multiTrack = uniqueTracks.length > 1

      uniqueTracks.forEach((anchor, trackIdx) => {
        let majorLabel = family.simplified || '未标注专业'
        if (family.specialProgram && !majorLabel.includes(family.specialProgram.slice(0, 2))) {
          majorLabel += '（' + family.specialProgram + '）'
        }

        const baseId = [
          family.subject,
          family.batch,
          family.round,
          family.displaySchool,
          groupCode,
          family.majorFamilyKey,
          family.specialProgram
        ].join('::')
        const id = multiTrack ? `${baseId}::#${trackIdx + 1}` : baseId

        const branchLoc = family.branchCampus ? BRANCH_CAMPUS_LOCATIONS[family.branchCampus] : null
        const campus = extractCampus(anchor)
        const planType = String(anchor.admission_type || '').trim()

        const item = {
          id,
          seriesKey: family.seriesKey,
          subject: family.subject,
          school: family.school,
          displaySchool: family.displaySchool,
          branchCampus: family.branchCampus,
          campus,
          rawSchool: anchor.raw_school || family.displaySchool,
          batch: family.batch,
          round: family.round,
          admissionType: planType,
          group: anchor.major_group || groupCode,
          groupCode,
          majorCode: String(anchor.major_code || '').trim(),
          major: majorLabel,
          specialProgram: family.specialProgram,
          direction: anchor.direction || '其他',
          province: (branchLoc && branchLoc.province) || anchor.province || '',
          city: (branchLoc && branchLoc.city) || anchor.city || '待补充',
          type: anchor.school_type || '待补充',
          coop: family.specialProgram === '中外合作' || String(anchor.school_type || '').includes('中外') || planType.includes('中外'),
          is985: Boolean(anchor.is_985),
          is211: Boolean(anchor.is_211),
          isDoubleFirstClass: Boolean(anchor.is_double_first_class),
          requirement: String(anchor.requirement || '').trim(),
          latestYear: anchorYear,
          isCurrentActive,
          requirementsByYear: {},
          ranks: {},
          scores: {},
          planCounts: {},
          tuitions: {},
          tuition: '',
          conflicts: [],
          hasConflict: false,
          note: '来自离线录取数据。按最新年份选科与专业组锚定，并自动关联历年同专业排位。'
        }

        attachHistoricalSample(item, anchorYear, anchor)

        // 向前回溯拼接历史年份（优先同专业组；若最新年仅单一专业组，跨年组号调整时自动衔接）
        for (const prevYear of yearsDesc.slice(1)) {
          const prevRows = family.byYear.get(prevYear)
          if (!prevRows || prevRows.length === 0) continue

          const sameGroup = prevRows.filter((r) => normalizeGroupCode(r.major_group) === groupCode)
          let chosen = null

          if (sameGroup.length === 1) {
            chosen = sameGroup[0]
          } else if (sameGroup.length > 1) {
            const ordered = sameGroup.slice().sort((a, b) => Number(a.min_rank) - Number(b.min_rank))
            chosen = ordered[Math.min(trackIdx, ordered.length - 1)]
          } else if (!multiGroupAtAnchor) {
            const ordered = prevRows.slice().sort((a, b) => Number(a.min_rank) - Number(b.min_rank))
            chosen = ordered[Math.min(trackIdx, ordered.length - 1)]
          }

          if (chosen) {
            attachHistoricalSample(item, prevYear, chosen)
            if (item.type === '待补充' && chosen.school_type) item.type = chosen.school_type
          }
        }

        const tYears = Object.keys(item.tuitions).map(Number).filter(Boolean).sort((a, b) => b - a)
        if (tYears.length > 0) item.tuition = item.tuitions[tYears[0]]

        results.push(item)
      })
    }
  }

  return results.filter((item) => Object.keys(item.ranks).length > 0)
}
