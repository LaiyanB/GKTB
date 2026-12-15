import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_FILTERS, buildActiveFilterChips, clearActiveFilter } from '../src/utils/activeFilters.js'

test('默认不预勾「排除中外合作」，首次进入没有静默生效的筛选标签', () => {
  assert.equal(DEFAULT_FILTERS.noCoop, false)
  assert.equal(DEFAULT_FILTERS.publicOnly, false)
  assert.deepEqual(buildActiveFilterChips(DEFAULT_FILTERS), [])
})

test('所有已生效筛选都生成可一键取消的标签', () => {
  const chips = buildActiveFilterChips({
    ...DEFAULT_FILTERS,
    city: '广州',
    major: ' 计算机 ',
    publicOnly: true,
    noCoop: true,
    only985: true,
    only211: true,
    onlyDoubleFirstClass: true
  })
  assert.deepEqual(chips.map((chip) => chip.key), [
    'city', 'major', 'publicOnly', 'noCoop', 'only985', 'only211', 'onlyDoubleFirstClass'
  ])
  assert.deepEqual(chips.map((chip) => chip.label), [
    '城市：广州', '专业：计算机', '只看公办院校', '已排除中外合作', '只看 985 工程', '只看 211 工程', '只看双一流'
  ])
})

test('取消一个筛选标签只清掉该条件，其它已生效筛选保持不变', () => {
  const state = { ...DEFAULT_FILTERS, city: '广州', noCoop: true, only985: true }
  const next = clearActiveFilter(state, 'noCoop')
  assert.equal(next.noCoop, false)
  assert.equal(next.city, '广州')
  assert.equal(next.only985, true)
  assert.deepEqual(buildActiveFilterChips(next).map((chip) => chip.key), ['city', 'only985'])
})
