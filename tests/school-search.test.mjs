import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { searchSchools, summarizeRequirements } from '../src/utils/schoolSearch.js'

const summary = JSON.parse(readFileSync('public/data/school-summary.json')).records

test('输入城市名按院校所在城市召回该市全部院校', () => {
  const results = searchSchools(summary, '湛江')
  const names = results.map((r) => r.school.school)

  // 「湛江」不能只命中校名带「湛江」的湛江科技学院，须召回湛江全部本地院校
  for (const name of ['广东海洋大学', '广东医科大学', '岭南师范学院', '湛江科技学院']) {
    assert.ok(names.includes(name), name)
  }
  assert.equal(names.length, summary.filter((s) => s.city === '湛江').length)
  assert.ok(results.every((r) => r.school.city === '湛江'))
  assert.equal(results.find((r) => r.school.school === '岭南师范学院').matchType, 'city')
  assert.equal(results.find((r) => r.school.school === '湛江科技学院').matchType, 'name')

  const guangzhou = searchSchools(summary, '广州')
  assert.equal(guangzhou.length, summary.filter((s) => s.city === '广州').length)
  assert.ok(guangzhou.some((r) => r.school.school === '广州大学'))
  assert.ok(guangzhou.some((r) => r.school.school === '广东工业大学'))
})

test('院校名搜索与空查询行为保持', () => {
  const byName = searchSchools(summary, '广东工业大学')
  assert.equal(byName[0].school.school, '广东工业大学')
  assert.equal(byName[0].matchType, 'name')
  assert.equal(searchSchools(summary, '   ').length, 0)
  assert.equal(searchSchools(summary, '不存在的院校').length, 0)
})

test('院校卡片元信息：数据年份、批次、办学性质、学费区间、选科要求', () => {
  const gz = summary.find((s) => s.school === '广州大学')
  assert.equal(gz.data_year, 2024)
  assert.equal(gz.batch, '本科批')
  assert.equal(gz.school_type, '公办')
  assert.equal(gz.tuition_range, '5510–6850元/学年')
  assert.equal(gz.tuition_min, 5510)
  assert.equal(gz.tuition_max, 6850)
  assert.ok(gz.requirements.physics.includes('首选物理，再选不限'))
  assert.ok(gz.requirements.history.includes('首选历史，再选不限'))
  assert.match(summarizeRequirements(gz.requirements), /物理：/)

  const gdut = summary.find((s) => s.school === '广东工业大学')
  assert.equal(gdut.school_type, '公办')
  assert.equal(gdut.tuition_range, '6060–6850元/学年')
  assert.ok(gdut.requirements.physics.includes('首选物理，再选化学'))

  const zj = summary.find((s) => s.school === '湛江科技学院')
  assert.equal(zj.school_type, '民办')
  assert.ok(zj.tuition_range)
})

test('地名加「市」与简称召回相同的本地院校（#77）', () => {
  for (const city of ['深圳', '广州', '湛江', '珠海', '东莞', '惠州', '韶关', '中山', '江门']) {
    const expectedLocal = summary.filter((s) => s.city === city).map((s) => s.school).sort()
    const withSuffix = searchSchools(summary, `${city}市`).map((r) => r.school.school).sort()
    assert.deepEqual(withSuffix, expectedLocal, `${city}市 应召回全部本地院校`)

    const shortNames = new Set(searchSchools(summary, city).map((r) => r.school.school))
    for (const schoolName of expectedLocal) {
      assert.ok(shortNames.has(schoolName), `${city} 应包含 ${schoolName}`)
    }
  }

  // 省级官方后缀也能正常召回
  const gd = searchSchools(summary, '广东').filter((r) => r.school.province === '广东').map((r) => r.school.school).sort()
  const gdProvince = searchSchools(summary, '广东省').map((r) => r.school.school).sort()
  assert.deepEqual(gdProvince, gd)
})

test('全半角括号、空格与无括号写法等价命中对应校区，且不同校区不合并（#77）', () => {
  for (const q of [
    '哈尔滨工业大学（深圳）',
    '哈尔滨工业大学(深圳)',
    '哈尔滨工业大学 深圳',
    '哈尔滨工业大学深圳',
    '哈尔滨工业大学【深圳】'
  ]) {
    const names = searchSchools(summary, q).map((r) => r.school.school)
    assert.deepEqual(names, ['哈尔滨工业大学（深圳）'], `查询「${q}」应仅命中深圳校区`)
  }

  for (const q of [
    '哈尔滨工业大学（威海）',
    '哈尔滨工业大学(威海)',
    '哈尔滨工业大学 威海',
    '哈尔滨工业大学威海'
  ]) {
    const names = searchSchools(summary, q).map((r) => r.school.school)
    assert.deepEqual(names, ['哈尔滨工业大学（威海）'], `查询「${q}」应仅命中威海校区`)
  }
})
