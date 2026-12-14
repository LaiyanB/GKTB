import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'
import { scoreReference } from '../src/utils/scoreReference.js'
import { buildRegionIndex } from '../src/utils/regionOptions.js'
import {
  computeFilterRecovery,
  DEFAULT_FILTERS,
  evaluateRecommendations,
  prepareSubjectRecords
} from '../src/utils/filterRecovery.js'

const segRecords = JSON.parse(readFileSync('public/data/score-segments.json', 'utf8')).records
const physicsRef = scoreReference(segRecords, 'physics', 2026)

function makeSyntheticRecord(overrides) {
  return {
    id: overrides.id || Math.random().toString(36).slice(2),
    isCurrentActive: true,
    subject: 'physics',
    school: '示例大学',
    displaySchool: overrides.displaySchool || overrides.school || '示例大学',
    province: '广东',
    city: '广州',
    type: '公办',
    coop: false,
    is985: false,
    is211: false,
    isDoubleFirstClass: false,
    requirement: '首选物理，再选不限',
    major: '计算机科学与技术',
    direction: '计算机',
    ranks: { 2024: 38000, 2023: 38000, 2022: 38000 },
    ...overrides
  }
}

test('全国省/市动态聚合与热点+拼音排序规则', () => {
  const sample = [
    makeSyntheticRecord({ province: '云南', city: '昆明' }),
    makeSyntheticRecord({ province: '安徽', city: '芜湖' }),
    makeSyntheticRecord({ province: '安徽', city: '合肥' }),
    makeSyntheticRecord({ province: '浙江', city: '杭州' }),
    makeSyntheticRecord({ province: '北京', city: '北京' }),
    makeSyntheticRecord({ province: '广东', city: '东莞' }),
    makeSyntheticRecord({ province: '广东', city: '汕头' }),
    makeSyntheticRecord({ province: '广东', city: '广州' }),
    makeSyntheticRecord({ province: '广东', city: '深圳' }),
    makeSyntheticRecord({ province: '四川', city: '成都' }),
    makeSyntheticRecord({ province: '黑龙江', city: '哈尔滨', isCurrentActive: false }),
    makeSyntheticRecord({ province: '新疆', city: '乌鲁木齐', subject: 'history' })
  ]

  const index = buildRegionIndex(sample, 'physics')
  assert.deepEqual(index.provinceOptions, ['不限', '广东', '北京', '浙江', '四川', '安徽', '云南'])

  // 广东内：广深珠佛莞（数据中存在的）置顶，其余按拼音排序
  assert.deepEqual(index.getCityOptions('广东'), ['不限', '广州', '深圳', '东莞', '汕头'])
  // 其他省：按拼音排序
  assert.deepEqual(index.getCityOptions('安徽'), ['不限', '合肥', '芜湖'])
  // 全国：热门城市置顶，其余按拼音排序
  const national = index.getCityOptions('不限')
  assert.equal(national[0], '不限')
  assert.ok(national.indexOf('广州') < national.indexOf('汕头'))
  assert.ok(national.indexOf('北京') < national.indexOf('芜湖'))
  assert.ok(!national.includes('哈尔滨'))
  assert.ok(!national.includes('乌鲁木齐'))
})

test('单条件放宽严格过滤 0 所选项，仅返回 restoredCount > 0 且按数量降序最多前 3 个', () => {
  const rank = 37892 // 2024物理580分左右
  // 构造 4 个维度的筛选：only985 + only211 + city='珠海' + major='计算机' + noCoop=true
  // 设想当前组合 0 所；其中：
  // - 取消 only985 仍为 0（因为还锁着 city='珠海' 且珠海没有 计算机 公办非合作 211）
  // - 取消 noCoop 为 1 所（珠海有中外合作 985/211 计算机）
  // - 取消 city='珠海' 为 2 所（广州有 985+211 计算机）
  // - 取消 major='计算机' 为 0 所（珠海仍无其他 985）
  const records = [
    makeSyntheticRecord({ school: '合作名校', province: '广东', city: '珠海', is985: true, is211: true, coop: true, major: '计算机科学与技术', direction: '计算机' }),
    makeSyntheticRecord({ school: '中大示例', province: '广东', city: '广州', is985: true, is211: true, coop: false, major: '计算机科学与技术', direction: '计算机' }),
    makeSyntheticRecord({ school: '华工示例', province: '广东', city: '广州', is985: true, is211: true, coop: false, major: '软件工程', direction: '计算机' }),
    makeSyntheticRecord({ school: '普通省内', province: '广东', city: '佛山', is985: false, is211: false, coop: false, major: '法学', direction: '法学' })
  ]

  const filters = {
    ...DEFAULT_FILTERS,
    province: '广东',
    city: '珠海',
    major: '计算机',
    only985: true,
    only211: true,
    noCoop: true
  }

  const res = computeFilterRecovery({
    records,
    subject: 'physics',
    rank,
    targetYear: 2026,
    rankToScore: physicsRef.equivalentScore,
    filters
  })

  assert.equal(res.tier, 'single')
  assert.ok(res.suggestions.length >= 1 && res.suggestions.length <= 3)
  for (const s of res.suggestions) {
    assert.ok(s.restoredCount > 0, `建议 ${s.label} 不得为 0 所`)
  }
  // 取消 only985 / major 仍为 0 所，绝不能出现在建议中
  assert.ok(!res.suggestions.some((s) => s.key === 'only985'))
  assert.ok(!res.suggestions.some((s) => s.key === 'major'))
  // 放宽至广东全省（2 所）与取消地域限制在同为 2 所时自动去重，不挤占其他条件槽位
  assert.equal(res.suggestions[0].key, 'city')
  assert.equal(res.suggestions[0].restoredCount, 2)
  assert.equal(res.suggestions[1].key, 'noCoop')
  assert.equal(res.suggestions[1].restoredCount, 1)
  assert.equal(res.suggestions.length, 2)
})

test('多条件叠加导致所有单条件放宽均为 0 时，自动降级到组合救场并仅返回 > 0 的方案', () => {
  const rank = 37892
  // 筛选条件：province='广东', city='深圳', major='临床医学', only985=true, publicOnly=true, noCoop=true
  // 数据中只有：
  // 1) 广东 深圳 普通公办 汉语言文学（保留地域+清空其他可得 1 所）
  // 2) 北京 985 公办 汉语言文学（重置全部可得 2 所）
  // 没有任何 临床医学 记录，所以单条件取消 985 / 取消公办 / 取消深圳 / 取消广东 / 取消专业 全部仍是 0（除了取消major可能得深圳1所？等等，如果同时设了only985+深圳，取消major在深圳仍无985，也是0！取消only985仍保留临床医学，也是0！）
  const records = [
    makeSyntheticRecord({ school: '深圳高校', province: '广东', city: '深圳', is985: false, is211: false, type: '公办', coop: false, major: '汉语言文学', direction: '文学' }),
    makeSyntheticRecord({ school: '北京名校', province: '北京', city: '北京', is985: true, is211: true, type: '公办', coop: false, major: '汉语言文学', direction: '文学' })
  ]

  const filters = {
    ...DEFAULT_FILTERS,
    province: '广东',
    city: '深圳',
    major: '临床医学',
    only985: true,
    publicOnly: true,
    noCoop: true
  }

  const res = computeFilterRecovery({
    records,
    subject: 'physics',
    rank,
    targetYear: 2026,
    rankToScore: physicsRef.equivalentScore,
    filters
  })

  assert.equal(res.tier, 'combo')
  assert.ok(res.suggestions.length >= 2)
  for (const s of res.suggestions) {
    assert.ok(s.restoredCount > 0)
  }
  // 保留专业「临床医学」清空其他筛选仍为 0 所，绝不应出现
  assert.ok(!res.suggestions.some((s) => s.key === 'keep_major'))
  // 重置全部筛选 = 2 所；保留「广东 · 深圳」清空其他 = 1 所
  assert.equal(res.suggestions[0].key, 'reset_all')
  assert.equal(res.suggestions[0].restoredCount, 2)
  assert.equal(res.suggestions[1].key, 'keep_region')
  assert.equal(res.suggestions[1].restoredCount, 1)
})

test('极端场景（即使重置全部可选筛选后仍为 0 所）返回空建议列表', () => {
  // 构造一所位次在 300000 的学校，考生排位 100 名，等效分差远低于 floorMin (-30)，全部落入「垫」档
  const records = [
    makeSyntheticRecord({
      school: '保底外延学校',
      ranks: { 2024: 300000, 2023: 300000, 2022: 300000 },
      is985: false,
      coop: false
    })
  ]

  const filters = {
    ...DEFAULT_FILTERS,
    province: '广东',
    only985: true,
    major: '不存在的专业'
  }

  const res = computeFilterRecovery({
    records,
    subject: 'physics',
    rank: 100,
    targetYear: 2026,
    rankToScore: physicsRef.equivalentScore,
    filters
  })

  assert.equal(res.tier, 'none')
  assert.equal(res.currentCount, 0)
  assert.deepEqual(res.suggestions, [])
})

test('真实全量数据端到端验证：全国动态区域与救场测算和主推荐口径完全一致', () => {
  const rawRows = JSON.parse(readFileSync('data/normalized/admissions.json', 'utf8')).records
  const adapted = adaptAdmissions(rawRows)

  const region = buildRegionIndex(adapted, 'physics')
  assert.equal(region.provinceOptions[0], '不限')
  assert.equal(region.provinceOptions[1], '广东')
  assert.ok(region.provinceOptions.length > 25)
  assert.deepEqual(region.getCityOptions('广东').slice(0, 6), ['不限', '广州', '深圳', '珠海', '佛山', '东莞'])

  const prepared = prepareSubjectRecords({
    records: adapted,
    subject: 'physics',
    rank: 56000,
    targetYear: 2026,
    rankToScore: physicsRef.equivalentScore,
    electives: ['化学']
  })

  // 在 56000 名强加不可能组合筛选（深圳 + 985 + 农学）触发 0 结果
  const filters = {
    ...DEFAULT_FILTERS,
    province: '广东',
    city: '深圳',
    only985: true,
    major: '农学'
  }
  assert.equal(evaluateRecommendations(prepared, filters).counts.total, 0)

  const recovery = computeFilterRecovery({
    preparedRecords: prepared,
    subject: 'physics',
    rank: 56000,
    targetYear: 2026,
    rankToScore: physicsRef.equivalentScore,
    electives: ['化学'],
    filters
  })

  assert.ok(recovery.suggestions.length > 0)
  for (const s of recovery.suggestions) {
    assert.ok(s.restoredCount > 0)
    const verified = evaluateRecommendations(prepared, s.nextFilters)
    assert.equal(verified.counts.total, s.restoredCount)
    assert.ok(verified.deduped.every((item) => Number(item.matchedMajorCount) >= 1))
  }
})
