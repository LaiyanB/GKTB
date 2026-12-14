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

function cleanCampus(label) {
  const text = String(label || '').replace(/\s/g, '')
    .replace(/^(?:办学地?点[：:]?|第?[一二三四五六七八九十\d至第、\-]+(?:学年|学期|阶段)|大[一二三四五]|[前后][一二三四五\d]+年|在|就读于)+/, '')
  if (/大学.*分校|学院.*分校|马来西亚|办学|学年|学期|培养|住宿费|学费/.test(text)) return ''
  return /^[\u4e00-\u9fa5A-Za-z0-9·]{1,12}(?:校区|分校)$/.test(text) ? text : ''
}

export function extractCampus(row, branch = extractBranchCampus(row)) {
  if (!row) return ''
  const major = String(row.major || '')
  if (branch === '沙河校区' && row.school === '电子科技大学') {
    if (/海南/.test(major + row.campus)) return '海南校区'
    if (/^软件工程/.test(major)) return '沙河校区'
    if (/^(集成电路设计与集成系统|电子信息类)/.test(major)) return '清水河校区'
  }
  const location = major.match(/办学地点[：:]?\s*([^；;，,。（）()]*?(?:校区|分校))/)
  const campus = cleanCampus(location?.[1]) || cleanCampus(row.campus)
  if (campus) return campus
  const parts = major.split(/[（(）)；;，,。、]/)
  for (let i = parts.length - 1; i > 0; i--) {
    const candidate = cleanCampus(parts[i])
    if (candidate) return candidate
  }
  return branch
}

export function resolveAdmissionUnit(row) {
  const branch = extractBranchCampus(row)
  const campus = extractCampus(row, branch)
  const location = branch === '沙河校区' && campus === '海南校区'
    ? { province: '海南', city: '陵水' }
    : BRANCH_CAMPUS_LOCATIONS[branch]
  return {
    branch_campus: branch,
    display_school: branch ? formatSchoolWithCampus(row.school, branch) : row.display_school || row.school,
    campus,
    ...location
  }
}
