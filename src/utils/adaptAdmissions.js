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
export function detectSpecialProgram(raw) {
  const s = String(raw || '')
  if (/中外合作|合作办学/.test(s)) return '中外合作'
  if (/预科/.test(s)) return '预科'
  if (/专项/.test(s)) return '专项计划'
  if (/民族班|招生特征少数民族|只招.{0,30}少数民族/.test(s)) return '少数民族'
  if (/(^|[^非])定向/.test(s)) return '定向'
  if (/边防|港澳台|华侨/.test(s)) return '特殊类型'
  return ''
}

/**
 * 提取校区/分校标识，避免不同校区（如哈工大本部、深圳、威海）被合并成一条记录。
 */
export function extractCampus(row) {
  if (!row) return ''
  if (row.campus && String(row.campus).trim()) return String(row.campus).trim()

  const rawSchool = String(row.raw_school || '').replace(/（/g, '(').replace(/）/g, ')').trim()
  const parenMatch = rawSchool.match(/\(([^()]+)\)/)
  if (parenMatch) {
    const inner = parenMatch[1].trim()
    if (!/中外合作|联合培养|协同培养|地方专项|少数民族|高收费|艺术|体育/.test(inner)) {
      return inner
    }
  }

  const rawMajor = String(row.major || '')
  const locMatch = rawMajor.match(/办学地点[：:]\s*([^；;）)]+)/)
  if (locMatch && /校区|分校/.test(locMatch[1])) {
    return locMatch[1].trim()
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

export function formatSchoolWithCampus(school, campus) {
  if (!campus) return school
  if (String(school || '').includes(campus)) return school
  return `${school}（${campus}）`
}

export function adaptAdmissions(rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return []

  const groups = new Map()

  for (const row of rawRows) {
    if (!row || !row.year || !row.subject || !row.school || !row.min_rank) continue
    if (row.subject !== 'physics' && row.subject !== 'history') continue

    const year = Number(row.year)
    if (!Number.isFinite(year) || year <= 0) continue

    const specialProgram = detectSpecialProgram(row.major)
    const simplified = simplifyMajor(row.major || '')
    const campus = extractCampus(row)
    const groupCode = normalizeGroupCode(row.major_group)
    const batch = String(row.batch || '').trim()
    const round = String(row.round || '').trim()
    const planType = String(row.admission_type || '').trim()
    const majorKey = String(row.major_code || '').trim() || simplified

    // 以「科类 + 批次 + 轮次 + 计划类型 + 院校 + 校区 + 专业组 + 专业代码/名 + 特殊类型」唯一标识
    // 防止不同校区、不同专业组、不同批次被错误合并覆盖
    const key = [
      row.subject,
      batch,
      round,
      planType,
      row.school,
      campus,
      groupCode,
      majorKey,
      specialProgram
    ].join('::')

    if (!groups.has(key)) {
      let majorLabel = simplified || '未标注专业'
      if (specialProgram && !majorLabel.includes(specialProgram.slice(0, 2))) {
        majorLabel += '（' + specialProgram + '）'
      }
      groups.set(key, {
        id: key,
        subject: row.subject,
        school: row.school,
        displaySchool: formatSchoolWithCampus(row.school, campus),
        campus,
        rawSchool: row.raw_school || row.school,
        batch,
        round,
        admissionType: planType,
        group: row.major_group || groupCode,
        groupCode,
        majorCode: String(row.major_code || '').trim(),
        major: majorLabel,
        specialProgram,
        direction: row.direction || '其他',
        province: row.province || '',
        city: row.city || '待补充',
        type: row.school_type || '待补充',
        coop: specialProgram === '中外合作' || String(row.school_type || '').includes('中外') || planType.includes('中外'),
        is985: Boolean(row.is_985),
        is211: Boolean(row.is_211),
        isDoubleFirstClass: Boolean(row.is_double_first_class),
        requirement: row.requirement || '',
        latestYear: year,
        requirementsByYear: {},
        ranks: {},
        scores: {},
        planCounts: {},
        tuitions: {},
        tuition: '',
        conflicts: [],
        hasConflict: false,
        note: '来自离线录取数据。按院校/校区、专业组与专业独立聚合。'
      })
    }

    const item = groups.get(key)

    // 同一年内如果仍存在同键多条且位次不一致，记录冲突待人工复核，不静默覆盖
    if (item.ranks[year] != null && Number(item.ranks[year]) !== Number(row.min_rank)) {
      item.hasConflict = true
      item.conflicts.push({
        year,
        existingRank: item.ranks[year],
        incomingRank: Number(row.min_rank),
        incomingMajor: row.major || '',
        incomingGroup: row.major_group || '',
        incomingRequirement: row.requirement || ''
      })
      continue
    }

    item.ranks[year] = Number(row.min_rank)
    if (row.min_score) item.scores[year] = Number(row.min_score)
    if (row.plan_count) item.planCounts[year] = Number(row.plan_count)
    if (row.tuition && String(row.tuition).trim()) {
      item.tuitions[year] = String(row.tuition).trim()
    }
    if (row.requirement && String(row.requirement).trim()) {
      item.requirementsByYear[year] = String(row.requirement).trim()
    }

    // 选科要求、专业组展示、城市等资格元数据始终以最新年份记录为准，不保留过时资格
    if (year >= item.latestYear) {
      item.latestYear = year
      if (row.requirement && String(row.requirement).trim()) {
        item.requirement = String(row.requirement).trim()
      }
      if (row.major_group) item.group = row.major_group
      if (row.raw_school) item.rawSchool = row.raw_school
      if (row.city) item.city = row.city
    }
  }

  return [...groups.values()]
    .filter((item) => Object.keys(item.ranks).length > 0)
    .map((item) => {
      const tYears = Object.keys(item.tuitions).map(Number).filter(Boolean).sort((a, b) => b - a)
      if (tYears.length > 0) item.tuition = item.tuitions[tYears[0]]
      return item
    })
}
