import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CAMPUS_CITY_RULES,
  extractCampus,
  hasPhasedStudy,
  resolveAdmissionUnit,
  resolveCampusLocation
} from '../src/utils/admissionUnits.js'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'

const rows = JSON.parse(readFileSync('data/normalized/admissions.json')).records
const summary = JSON.parse(readFileSync('public/data/school-summary.json')).records

function row(patch) {
  return {
    school: '',
    raw_school: patch.raw_school ?? patch.school ?? '',
    display_school: patch.school ?? '',
    major: '',
    campus: '',
    branch_campus: '',
    province: '',
    city: '',
    year: 2024,
    ...patch
  }
}

test('独立招生分校原有行为不回归', () => {
  const bnu = resolveAdmissionUnit(row({
    school: '北京师范大学', raw_school: '北京师范大学（珠海校区）',
    major: '汉语言文学（珠海校区）', province: '广东', city: '珠海'
  }))
  assert.equal(bnu.branch_campus, '珠海校区')
  assert.equal(bnu.display_school, '北京师范大学（珠海校区）')
  assert.equal(bnu.province, '广东')
  assert.equal(bnu.city, '珠海')

  const hitsz = resolveAdmissionUnit(row({
    school: '哈尔滨工业大学', raw_school: '哈尔滨工业大学（深圳）',
    major: '计算机类（深圳校区）', province: '广东', city: '深圳'
  }))
  assert.equal(hitsz.branch_campus, '深圳')
  assert.equal(hitsz.display_school, '哈尔滨工业大学（深圳）')
  assert.equal(hitsz.province, '广东')
  assert.equal(hitsz.city, '深圳')

  const uestc = resolveAdmissionUnit(row({
    school: '电子科技大学', raw_school: '电子科技大学',
    major: '软件工程（沙河校区）', province: '四川', city: '成都'
  }))
  assert.equal(uestc.branch_campus, '沙河校区')
  assert.equal(uestc.display_school, '电子科技大学（沙河校区）')
  assert.equal(uestc.campus, '沙河校区')
  assert.equal(uestc.province, '四川')
  assert.equal(uestc.city, '成都')

  const hainan = resolveAdmissionUnit(row({
    school: '电子科技大学', raw_school: '电子科技大学',
    major: '电子信息类（中外合作办学）（海南校区）', province: '海南', city: '陵水'
  }))
  assert.equal(hainan.branch_campus, '沙河校区')
  assert.equal(hainan.display_school, '电子科技大学（沙河校区）')
  assert.equal(hainan.campus, '海南校区')
  assert.equal(hainan.province, '海南')
  assert.equal(hainan.city, '陵水')
})

test('A 类全程异地分校区返回真实省市，且不改变招生单位与展示校名', () => {
  const cases = [
    ['广东工业大学', '计算机科学与技术（办学地点：揭阳校区）', '广东', '揭阳', '揭阳校区'],
    ['华南师范大学', '小学教育（师范）（汕尾校区）', '广东', '汕尾', '汕尾校区'],
    ['华南师范大学', '文化产业管理（办学地点：佛山校区南海校园）', '广东', '佛山', '佛山校区'],
    ['华南师范大学', '网络与新媒体（办学地点：南海校区）', '广东', '佛山', '南海校区'],
    ['广东医科大学', '临床医学（办学地点：东莞校区）', '广东', '东莞', '东莞校区'],
    ['遵义医科大学', '临床医学（办学地点：珠海校区）', '广东', '珠海', '珠海校区'],
    ['广东财经大学', '会计学（办学地点：佛山校区）', '广东', '佛山', '佛山校区'],
    ['山东交通学院', '轮机工程（办学地点：威海校区）', '山东', '威海', '威海校区'],
    ['广东海洋大学', '计算机科学与技术（阳江校区）', '广东', '阳江', '阳江校区'],
    ['山东大学', '计算机类（办学地点：青岛校区）', '山东', '青岛', '青岛校区'],
    ['暨南大学', '金融学（珠海校区）', '广东', '珠海', '珠海校区'],
    ['中山大学', '工商管理（深圳，办学地点：深圳校区）', '广东', '深圳', '深圳校区'],
    ['河南大学', '软件工程（学地点：开封校区）', '河南', '开封', '开封校区'],
    ['四川农业大学', '风景园林（办学地点：都江堰校区）', '四川', '成都', '都江堰校区'],
    ['福州大学', '电子信息工程（闽台合作“4+0”,四年均在泉州市晋江校区培养）', '福建', '泉州', '泉州市晋江校区']
  ]
  for (const [school, major, province, city, campus] of cases) {
    const unit = resolveAdmissionUnit(row({ school, major, province: '原省', city: '原市' }))
    assert.equal(unit.province, province, `${school} ${campus} province`)
    assert.equal(unit.city, city, `${school} ${campus} city`)
    assert.equal(unit.campus, campus, `${school} campus`)
    assert.equal(unit.branch_campus, '', `${school} branch_campus`)
    assert.equal(unit.display_school, school, `${school} display_school`)
  }

  const actual = rows.find(r => r.school === '广东医科大学' && r.campus === '东莞校区')
  const resolved = resolveAdmissionUnit(actual)
  assert.equal(resolved.province, '广东')
  assert.equal(resolved.city, '东莞')
  assert.equal(resolved.branch_campus, '')
  assert.equal(resolved.display_school, '广东医科大学')
  assert.equal(resolved.campus, '东莞校区')

  // adaptAdmissions 按专业级真实就读城市生效（原始记录里仍存旧的湛江）
  const item = adaptAdmissions([actual])[0]
  assert.equal(item.city, '东莞')
})

test('B 类分段/过渡性就读保留主校省市，不误改', () => {
  const phased = [
    ['广东财经大学', '计算机科学与技术（办学地点：第一、二学年佛山校区，第三、四学年广州校区）', '广东', '广州'],
    ['广东金融学院', '金融学（办学地点：第一、二学年清远校区，第三、四学年校本部）', '广东', '广州'],
    ['广东金融学院', '金融学（办学地点：第一学年肇庆校区，第二至四学年校本部）', '广东', '广州'],
    ['南方医科大学', '临床医学（办学地点：第一、二学年顺德校区，第三学年起在所属学院）', '广东', '广州'],
    ['广州华商学院', '会计学（第一、二学年肇庆四会校区，第三、四学年广州增城校区）', '广东', '广州'],
    ['广州华立学院', '汉语言文学（办学地点：江门新会校区）', '广东', '广州'],
    ['甘肃中医药大学', '汉语言文学（办学地点：第一学年定西校区，第二至四学年和平校区）', '甘肃', '兰州'],
    ['河海大学', '法学（办学地点：第一、三、四学年江苏省南京市，第二学年江苏省常州市）', '江苏', '南京'],
    ['山东第一医科大学', '临床医学（办学地点：第一学年泰安校区，第二至五学年济南校区）', '山东', '济南'],
    ['辽宁中医药大学', '中医学（办学地点：第一学年本溪校区，第二至四学年大连校区）', '辽宁', '沈阳'],
    ['华侨大学', '新闻学（办学地点：厦门校区“1+3”两校区融合式培养）', '福建', '泉州']
  ]
  for (const [school, major, province, city] of phased) {
    const unit = resolveAdmissionUnit(row({ school, major, province, city }))
    assert.equal(unit.province, province, `${school} province`)
    assert.equal(unit.city, city, `${school} city`)
    assert.equal(resolveCampusLocation(row({ school, major, campus: unit.campus, province, city }), unit.campus), null)
  }
  assert.equal(hasPhasedStudy('计算机科学与技术（办学地点：第一、二学年佛山校区，第三、四学年广州校区）'), true)
  assert.equal(hasPhasedStudy('计算机科学与技术（办学地点：第一、二学年佛山校区第三、四学年广州校区）'), true)
  assert.equal(hasPhasedStudy('电子信息工程（闽台合作“4+0”,四年均在泉州市晋江校区培养）'), false)
  assert.equal(hasPhasedStudy('数据科学与大数据技术（河源校区）（全部四年在河源校区培养）'), false)

  // 同样位于异地的专业，明确“四年制/四年均在”时才映射
  const qingyuan = resolveAdmissionUnit(row({
    school: '广东金融学院', major: '计算机科学与技术（清远校区四年制本科）（清远校区）',
    province: '广东', city: '广州'
  }))
  assert.equal(qingyuan.city, '清远')
  const heyuan = resolveAdmissionUnit(row({
    school: '广东技术师范大学', major: '小学教育（四年均在河源校区就读；办学地点：河源校区）',
    province: '广东', city: '广州'
  }))
  assert.equal(heyuan.city, '河源')

  // adaptAdmissions 保留分段专业主校城市
  const phasedRow = rows.find(r => r.school === '广东财经大学' && /第一、二学年佛山校区/.test(r.major))
  assert.equal(adaptAdmissions([phasedRow])[0].city, '广州')
})

test('反向防误匹配：子串同名校区不误判为异地', () => {
  const cases = [
    ['山东工艺美术学院', '视觉传达设计（办学地点：千佛山校区）', '山东', '济南', '千佛山校区'],
    ['河北医科大学', '临床医学（中山校区）', '河北', '石家庄', '中山校区'],
    ['北京第二外国语学院', '英语（办学地点：朝阳校区）', '北京', '北京', '朝阳校区'],
    ['宁波财经学院', '会计学（办学地点：杭州湾校区）', '浙江', '宁波', '杭州湾校区'],
    ['海南师范大学', '汉语言文学（办学地点：桂林洋校区）', '海南', '海口', '桂林洋校区'],
    ['潍坊学院', '小学教育（师范，办学地点：安顺校区）', '山东', '潍坊', '安顺校区'],
    ['北京航空航天大学', '理科试验班类（办学地点：沙河校区）', '北京', '北京', '沙河校区'],
    ['广东财经大学', '会计学（办学地点：广州校区）', '广东', '广州', '广州校区']
  ]
  for (const [school, major, province, city, campus] of cases) {
    const unit = resolveAdmissionUnit(row({ school, major, province, city }))
    assert.equal(unit.province, province, `${school} ${campus}`)
    assert.equal(unit.city, city, `${school} ${campus}`)
    assert.equal(unit.campus, campus, `${school} campus`)
    assert.equal(CAMPUS_CITY_RULES.some(r => {
      const schools = Array.isArray(r.school) ? r.school : [r.school]
      return schools.includes(school) && r.campus?.test(campus)
    }), false, `${school} ${campus} 不应命中映射规则`)
  }
})

test('extractCampus 清理括号嵌套与杂糅文案，campus 字段保持干净简洁', () => {
  const dirty = extractCampus({
    school: '广东财经大学',
    major: '财务管理（办学地点：佛山校区与英国埃克塞特大学联合培养项目（住宿费1200～1600元/学年办学地点广州校区）'
  })
  assert.equal(dirty, '佛山校区')
  assert.ok(!/培养|联合|项目|办学|学年|（|）/.test(dirty))

  assert.equal(extractCampus({
    school: '河南大学',
    major: '软件工程（住宿费：待定；特征要求：不招单色识别不全者；学地点：开封校区）'
  }), '开封校区')
  assert.equal(extractCampus({
    school: '辽宁工程技术大学',
    major: '计算机科学与技术（葫芦岛校区龙湾校园）'
  }), '葫芦岛校区')
  assert.equal(extractCampus({
    school: '华南师范大学',
    major: '小学教育（师范）（汕尾校区）（入学后只允许在汕尾校区各专业间申请转专业）（汕尾校区滨海校园）'
  }), '汕尾校区')
  assert.equal(extractCampus({
    school: '福州大学',
    major: '电子信息工程（闽台合作“4+0”,四年均在泉州市晋江校区培养，具体培养模式请查看学校网站）'
  }), '泉州市晋江校区')
  assert.ok(rows.every(r => !/学年|学期|办学|阶段|大一大二|后3年/.test(resolveAdmissionUnit(r).campus)))
})

test('普通高校异地校区不改变学校汇总的主校所在地', () => {
  const expected = [
    ['广东医科大学', '广东', '湛江'],
    ['广东工业大学', '广东', '广州'],
    ['华南师范大学', '广东', '广州'],
    ['广东海洋大学', '广东', '湛江'],
    ['遵义医科大学', '贵州', '遵义'],
    ['广州应用科技学院', '广东', '广州'],
    ['北京师范大学（珠海校区）', '广东', '珠海'],
    ['北京交通大学（威海校区）', '山东', '威海']
  ]
  for (const [school, province, city] of expected) {
    const entry = summary.find(s => s.school === school)
    assert.ok(entry, school)
    assert.equal(entry.province, province, `${school} province`)
    assert.equal(entry.city, city, `${school} city`)
  }
})
