export const BRANCH_CAMPUS_LOCATIONS = {
  深圳: { province: '广东', city: '深圳' },
  威海: { province: '山东', city: '威海' },
  威海校区: { province: '山东', city: '威海' },
  荣昌校区: { province: '重庆', city: '重庆' },
  沙河校区: { province: '四川', city: '成都' },
  珠海校区: { province: '广东', city: '珠海' },
  苏州校区: { province: '江苏', city: '苏州' },
  北京: { province: '北京', city: '北京' },
  武汉: { province: '湖北', city: '武汉' },
  华东: { province: '山东', city: '青岛' },
  东莞: { province: '广东', city: '东莞' },
  马来西亚分校: { province: '马来西亚', city: '雪兰莪' }
}

// 仅对已确认独立招生的单位补全。组号可跨校、跨年复用，办学地点也不等于招生单位。
// 电子科大专业目录，注意集成电路设计与集成系统在 2024 年改为本部招生。
// https://zs.uestc.edu.cn/static/uploadfile/ueditor/file/20230530/1685439218877061.pdf
// https://zs.uestc.edu.cn/static/uploadfile/ueditor/file/20240522/1716345580439764.pdf
const unitRules = [
  { school: '北京师范大学', unit: '珠海校区', location: /珠海校区/ },
  { school: '厦门大学', unit: '马来西亚分校', location: /马来西亚/ },
  { school: '北京交通大学', unit: '威海校区', location: /威海校区|威海市/ },
  { school: '西南大学', unit: '荣昌校区', location: /荣昌校区|荣昌区/ },
  { school: '电子科技大学', unit: '沙河校区', years: [2021, 2022, 2023, 2024],
    major: /^(软件工程|电子信息类[（(]中外合作)/ },
  { school: '电子科技大学', unit: '沙河校区', years: [2021, 2022, 2023],
    major: /^集成电路设计与集成系统/ }
]

// 已核验的「全程在异地校区就读」映射（不改变招生单位/display_school）。
// 分段就读（如“第一、二学年佛山校区，第三、四学年广州校区”）由
// hasPhasedStudy 拦截，保留主校所在省/市，避免按主校城市筛选时漏掉学校。
// 规则只按「学校 + 校区/专业文案」显式命中，禁止用城市名子串做模糊匹配：
// 千佛山校区、朝阳校区、杭州湾校区、桂林洋校区、安顺校区、中山校区（河北医科）等均不得误判。
export const CAMPUS_CITY_RULES = [
  // 广东
  { school: '广东工业大学', campus: /^揭阳校区$/, province: '广东', city: '揭阳' },
  { school: '华南师范大学', campus: /^汕尾校区$/, province: '广东', city: '汕尾' },
  { school: '华南师范大学', campus: /^(?:佛山校区|南海校区)$/, province: '广东', city: '佛山' },
  { school: '广东医科大学', campus: /^东莞校区$/, province: '广东', city: '东莞' },
  { school: '广东海洋大学', campus: /^阳江校区$/, province: '广东', city: '阳江' },
  { school: '广东财经大学', campus: /^佛山校区$/, province: '广东', city: '佛山' },
  { school: '广州工商学院', campus: /^佛山(?:三水)?校区$/, province: '广东', city: '佛山' },
  { school: '广州应用科技学院', campus: /^肇庆校区$/, province: '广东', city: '肇庆' },
  { school: '广州新华学院', campus: /^东莞校区$/, province: '广东', city: '东莞' },
  { school: '广东药科大学', campus: /^中山校区$/, province: '广东', city: '中山' },
  { school: '广东药科大学', campus: /^云浮校区$/, province: '广东', city: '云浮' },
  { school: '广东技术师范大学', campus: /^河源校区$/, province: '广东', city: '河源' },
  { school: '广东金融学院', campus: /^清远校区$/, province: '广东', city: '清远' },
  { school: '广州理工学院', campus: /^惠州校区$/, province: '广东', city: '惠州' },
  { school: '广东轻工职业技术大学', campus: /^南海校区$/, province: '广东', city: '佛山' },
  { school: '暨南大学', campus: /^深圳校区$/, province: '广东', city: '深圳' },
  { school: '暨南大学', campus: /^珠海校区$/, province: '广东', city: '珠海' },
  { school: '中山大学', campus: /^深圳校区$/, province: '广东', city: '深圳' },
  { school: '中山大学', campus: /^珠海校区$/, province: '广东', city: '珠海' },
  { school: '遵义医科大学', campus: /^珠海校区$/, province: '广东', city: '珠海' },

  // 山东
  { school: '山东交通学院', campus: /^威海校区$/, province: '山东', city: '威海' },
  { school: '山东大学', campus: /^青岛校区$/, province: '山东', city: '青岛' },
  { school: '滨州医学院', campus: /^滨州校区$/, province: '山东', city: '滨州' },
  { school: '齐鲁理工学院', campus: /^曲阜校区$/, province: '山东', city: '济宁' },
  { school: '山东第一医科大学', campus: /^泰安校区$/, province: '山东', city: '泰安' },

  // 其他省份
  { school: '河海大学', campus: /^常州校区$/, province: '江苏', city: '常州' },
  { school: '东北石油大学', campus: /^秦皇岛校区$/, province: '河北', city: '秦皇岛' },
  { school: '辽宁中医药大学', campus: /^大连校区$/, province: '辽宁', city: '大连' },
  { school: '辽宁工程技术大学', campus: /^葫芦岛校区$/, major: /葫芦岛校区/, province: '辽宁', city: '葫芦岛' },
  { school: '哈尔滨医科大学', campus: /^大庆校区$/, province: '黑龙江', city: '大庆' },
  { school: '吉林师范大学', campus: /^长春校区$/, province: '吉林', city: '长春' },
  { school: '长江大学', campus: /^武汉校区$/, province: '湖北', city: '武汉' },
  { school: '吉首大学', campus: /^张家界校区$/, province: '湖南', city: '张家界' },
  { school: '浙江师范大学', campus: /^杭州校区$/, province: '浙江', city: '杭州' },
  { school: '江西理工大学', campus: /^南昌校区$/, province: '江西', city: '南昌' },
  { school: '广西科技师范学院', campus: /^柳州校区$/, province: '广西', city: '柳州' },
  { school: '广西医科大学', campus: /^玉林校区$/, province: '广西', city: '玉林' },
  { school: '华侨大学', campus: /^厦门校区$/, province: '福建', city: '厦门' },
  // 龙舟池校区仅在厦门市内过渡到厦门校区，不返回泉州校本部
  { school: '华侨大学', campus: /^厦门龙舟池校区$/, allowPhased: true, province: '福建', city: '厦门' },
  { school: '福州大学', campus: /晋江校区$/, province: '福建', city: '泉州' },
  { school: '福州大学', campus: /集美校区$/, province: '福建', city: '厦门' },
  { school: '福州大学', major: /办学地点[：:]?\s*福建省厦门市/, province: '福建', city: '厦门' },
  { school: '河南大学', campus: /^开封校区$/, province: '河南', city: '开封' },
  { school: '河南大学', campus: /^郑州(?:龙子湖)?校区$/, province: '河南', city: '郑州' },
  { school: '四川农业大学', campus: /^(?:成都校区|都江堰校区)$/, province: '四川', city: '成都' },
  { school: '四川农业大学', campus: /^雅安校区$/, province: '四川', city: '雅安' },
  { school: '四川工商学院', campus: /^眉山校区$/, province: '四川', city: '眉山' },
  { school: ['四川外国语大学成都学院', '成都外国语学院'], campus: /^宜宾校区$/, province: '四川', city: '宜宾' },

  // 无明确“XX校区”名、但原文明确标注了异地办学地点
  { school: '北京航空航天大学', major: /办学地点[：:]?\s*浙江省杭州市/, province: '浙江', city: '杭州' },
  { school: '北京体育大学', major: /办学地点[：:]?\s*海南陵水黎安国际教育创新试验区/, province: '海南', city: '陵水' },
  { school: '中国传媒大学', major: /海南省?陵水/, province: '海南', city: '陵水' },
  { school: '北京邮电大学', campus: /^海南校区$/, province: '海南', city: '陵水' },
  { school: '中央民族大学', campus: /^海南校区$/, province: '海南', city: '陵水' }
]

export function extractBranchCampus(row) {
  if (!row) return ''
  const name = row.raw_school || row.school || ''
  if (name.includes('克拉玛依校区')) return ''
  const explicit = row.branch_campus?.trim() || name.match(/[（(]([^（）()]+)[）)]/)?.[1]
  if (Object.hasOwn(BRANCH_CAMPUS_LOCATIONS, explicit)) return explicit

  const school = row.school || name
  const rule = unitRules.find(r => r.school === school &&
    (!r.years || r.years.includes(Number(row.year))) &&
    (!r.major || r.major.test(row.major)) &&
    (!r.location || r.location.test([row.major, row.campus, row.display_school].join(' '))))
  return rule?.unit || ''
}

export function formatSchoolWithCampus(school, branchCampus) {
  if (!branchCampus || school.includes(branchCampus)) return school
  return school + '（' + branchCampus + '）'
}

const CAMPUS_PREFIX = /^(?:第[-—–]*[一二三四五六七八九十\d]+(?:[、,，至~\-—–]?[一二三四五六七八九十\d]+)*(?:学年|学期|阶段|年)|第[-—–]+学年|第[一二三四五]阶段|前[一二三四五两\d]+年|后[一二三四五\d]+年|大[一二三四]大?[一二三四]?|全部?四?年(?:均|都)?在?|四年(?:均|都)?在?|在|于|就读于|培养|[：:；;，,])+/

function cleanCampus(label) {
  let text = String(label || '').replace(/\s/g, '')
  if (!text) return ''
  const marker = text.match(/(?:办学地点|办学地|学地点|培养地点|就读地点)[：:]?(.*)$/)
  if (marker) text = marker[1]
  let previous
  do {
    previous = text
    text = text.replace(CAMPUS_PREFIX, '')
  } while (text && text !== previous)
  // 只取「校区/分校」核心名称，自动丢弃其后拼接的“XX校园/南区”等子校区说明
  const match = text.match(/^([一-龥A-Za-z0-9·]{1,12}(?:校区|分校))/)
  if (!match) return ''
  const campus = match[1]
  if (/大学.*分校|学院.*分校|马来西亚/.test(campus)) return ''
  if (/办学|学年|学期|培养|住宿费|学费|项目|联合|协同|备注|阶段/.test(campus)) return ''
  return campus
}

export function extractCampus(row, branch = extractBranchCampus(row)) {
  if (!row) return ''
  const major = String(row.major || '')
  if (branch === '沙河校区' && row.school === '电子科技大学') {
    if (/海南/.test(major + row.campus)) return '海南校区'
    if (/^软件工程/.test(major)) return '沙河校区'
    if (/^(集成电路设计与集成系统|电子信息类)/.test(major)) return '清水河校区'
  }
  const location = major.match(/(?:办学地点|办学地|学地点|培养地点|就读地点)[：:]?\s*([^；;，,。（）()]*?(?:校区|分校))/)
  const campus = cleanCampus(location?.[1]) || cleanCampus(row.campus)
  if (campus) return campus
  const parts = major.split(/[（(）)；;，,。、]/)
  for (let i = parts.length - 1; i > 0; i--) {
    const candidate = cleanCampus(parts[i])
    if (candidate) return candidate
  }
  return branch
}

const PHASE_SPAN = /(?:第[-—–]*[一二三四五六七八九十\d]+(?:[、,，至~\-—–]?[一二三四五六七八九十\d]+)*(?:学年|学期|年)|第[-—–]+学年|第?[一二三四五]阶段|前[一二两三四五\d]+年|后[一二三四五\d]+年|大[一二三四]大?[一二三四]?)/

// 判断原文是否描述了分段/过渡性就读（如第一、二学年在 A 校区，后回校本部）。
// 只认“学年/学期/阶段”后紧跟校区、城市、学院、就读等地点词，避免把“第二学年专业分流”误判为分段就读。
export function hasPhasedStudy(major) {
  const text = String(major || '').replace(/\(/g, '（').replace(/\)/g, '）').replace(/\s/g, '')
  if (!text) return false
  if (/1\+3[^，。；]{0,8}两校区|两校区融合/.test(text)) return true
  const pattern = new RegExp(PHASE_SPAN.source + '[^（）()；;。]{0,20}(?:校区|分校|校园|校本部|本部|学院|大学|就读|学习|培养|待定|省|市)')
  return pattern.test(text)
}

function ruleMatchesSchool(rule, school) {
  const schools = Array.isArray(rule.school) ? rule.school : [rule.school]
  return schools.includes(school)
}

function ruleMatches(rule, campus, major) {
  let matched = false
  if (rule.campus) {
    matched = rule.campus.test(campus)
  }
  if (!matched && rule.major) {
    matched = rule.major.test(major)
  }
  return matched
}

// 返回已核验的全程异地校区所在地；分段就读或未命中规则时返回 null。
// 优先级：独立分校（BRANCH_CAMPUS_LOCATIONS）由 resolveAdmissionUnit 先处理 → 本函数 A 类规则 → 原记录省市。
export function resolveCampusLocation(row, campus, branch = extractBranchCampus(row)) {
  if (!row) return null
  if (branch && BRANCH_CAMPUS_LOCATIONS[branch]) return null
  const resolvedCampus = campus ?? extractCampus(row, branch)
  const major = String(row.major || '')
  const school = row.school || row.raw_school || ''
  const rule = CAMPUS_CITY_RULES.find(r => ruleMatchesSchool(r, school) && ruleMatches(r, resolvedCampus, major))
  if (!rule) return null
  if (!rule.allowPhased && hasPhasedStudy(major)) return null
  return { province: rule.province, city: rule.city }
}

export function resolveAdmissionUnit(row) {
  const branch = extractBranchCampus(row)
  const campus = extractCampus(row, branch)
  const location = branch === '沙河校区' && campus === '海南校区'
    ? { province: '海南', city: '陵水' }
    : BRANCH_CAMPUS_LOCATIONS[branch]
  const baseLocation = {}
  if (row.province !== undefined) baseLocation.province = row.province
  if (row.city !== undefined) baseLocation.city = row.city
  const resolvedLocation = location || resolveCampusLocation(row, campus, branch) || baseLocation
  return {
    branch_campus: branch,
    display_school: branch ? formatSchoolWithCampus(row.school, branch) : row.display_school || row.school,
    campus,
    ...resolvedLocation
  }
}
