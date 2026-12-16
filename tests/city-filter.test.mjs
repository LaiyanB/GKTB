import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'
import {
  PEARL_RIVER_DELTA_CITIES,
  buildCityFilterIndex,
  getCityPresetGroups,
  getUncoveredCities,
  matchesCitySelection,
  searchCityFilterIndex
} from '../src/utils/cityFilter.js'

const records = adaptAdmissions(JSON.parse(readFileSync('data/normalized/admissions.json')).records)
const physicsIndex = buildCityFilterIndex(records, { subject: 'physics' })
const historyIndex = buildCityFilterIndex(records, { subject: 'history' })
const guangdong = physicsIndex.provinces.find((province) => province.name === '广东')

test('目标城市选项从院校及校区数据动态生成，覆盖粤东西北 21 个地市', () => {
  assert.ok(guangdong)
  assert.equal(guangdong.cities.length, 21)
  for (const name of ['汕头', '湛江', '韶关', '揭阳', '汕尾', '阳江', '河源', '清远', '云浮']) {
    assert.ok(guangdong.cities.some((city) => city.name === name && city.schoolCount > 0), name)
  }
  assert.ok(guangdong.cities.every((city) => city.schoolCount > 0 && city.recordCount > 0))
  assert.ok(guangdong.schoolCount >= 70)
  assert.ok(!guangdong.cities.some((city) => city.name === '不限'))
})

test('校区数据进入城市覆盖：异地校区归到实际城市', () => {
  const jieyang = guangdong.cities.find((city) => city.name === '揭阳')
  assert.ok(jieyang.schools.includes('广东工业大学'))
  assert.ok(jieyang.campuses.includes('揭阳校区'))
  assert.ok(jieyang.campusCount >= 1)

  const shantou = guangdong.cities.find((city) => city.name === '汕头')
  assert.ok(shantou.schools.includes('汕头大学'))

  const hits = searchCityFilterIndex(physicsIndex, '揭阳校区')
  assert.ok(hits.some((province) => province.cities.some((city) => city.name === '揭阳')))
})

test('广东省内 / 珠三角 / 粤东西北 快捷组随数据生成', () => {
  const groups = getCityPresetGroups(physicsIndex)
  assert.deepEqual(groups.map((group) => group.label), ['广东省内', '珠三角', '粤东西北'])
  assert.equal(groups[0].cities.length, 21)
  assert.equal(groups[1].cities.length, 9)
  assert.equal(groups[2].cities.length, 12)
  assert.deepEqual(groups[1].cities.slice().sort(), PEARL_RIVER_DELTA_CITIES.slice().sort())
  assert.equal(new Set(groups[0].cities).size, 21)
  assert.deepEqual(
    new Set(groups[1].cities.concat(groups[2].cities)),
    new Set(groups[0].cities)
  )
})

test('多选匹配与无覆盖状态', () => {
  assert.equal(matchesCitySelection({ city: '汕头' }, []), true)
  assert.equal(matchesCitySelection({ city: '汕头' }, ['汕头', '湛江']), true)
  assert.equal(matchesCitySelection({ city: '汕头' }, ['湛江']), false)

  assert.equal(searchCityFilterIndex(physicsIndex, '火星地区').length, 0)
  assert.ok(searchCityFilterIndex(physicsIndex, '汕头').some((province) => province.cities.some((city) => city.name === '汕头')))

  assert.deepEqual(getUncoveredCities(physicsIndex, ['清远', '火星地区']), ['火星地区'])
  assert.deepEqual(getUncoveredCities(historyIndex, ['清远']), ['清远'])
  assert.equal(historyIndex.provinces.find((province) => province.name === '广东').cities.length, 20)
})

test('城市覆盖量随科类动态变化，无覆盖城市会明确列出', () => {
  assert.ok(physicsIndex.totalCities >= 228)
  assert.ok(physicsIndex.totalSchools >= 940)
  assert.ok(historyIndex.totalCities >= 201)
  assert.ok(historyIndex.totalSchools >= 760)
  assert.ok(physicsIndex.totalRecords >= 13215)
  assert.ok(historyIndex.totalRecords >= 4884)
  assert.ok(physicsIndex.totalCities > historyIndex.totalCities)
})
