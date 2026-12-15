import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DEFAULT_FILTERS,
  buildActiveFilterChips,
  clearActiveFilter,
  getActiveFilterLabels
} from '../src/utils/activeFilters.js'

test('默认不预勾「排除中外合作」，首次进入没有静默生效的筛选标签', () => {
  assert.equal(DEFAULT_FILTERS.noCoop, false)
  assert.equal(DEFAULT_FILTERS.publicOnly, false)
  assert.equal(DEFAULT_FILTERS.admissionLevel, '本科')
  assert.equal(DEFAULT_FILTERS.admissionBatch, '本科批')
  assert.equal(DEFAULT_FILTERS.tuitionCap, '')
  assert.deepEqual(buildActiveFilterChips(DEFAULT_FILTERS), [])
  assert.deepEqual(getActiveFilterLabels(DEFAULT_FILTERS), [])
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
    onlyDoubleFirstClass: true,
    admissionLevel: '专科',
    admissionBatch: '本科提前批',
    tuitionCap: '8000'
  })
  assert.deepEqual(chips.map((chip) => chip.key), [
    'city', 'major', 'publicOnly', 'noCoop', 'only985', 'only211', 'onlyDoubleFirstClass',
    'admissionLevel', 'admissionBatch', 'tuitionCap'
  ])
  assert.deepEqual(chips.map((chip) => chip.label), [
    '城市：广州', '专业：计算机', '只看公办院校', '已排除中外合作', '只看 985 工程', '只看 211 工程', '只看双一流',
    '学历层次：专科', '录取批次：本科提前批', '每学年学费上限：8000 元'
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

test('学历层次、录取批次、学费上限的单项清除只重置对应筛选项', () => {
  const state = {
    ...DEFAULT_FILTERS,
    admissionLevel: '专科',
    admissionBatch: '本科提前批',
    tuitionCap: '8000'
  }
  assert.deepEqual(buildActiveFilterChips(state).map((chip) => chip.key), [
    'admissionLevel', 'admissionBatch', 'tuitionCap'
  ])
  assert.equal(clearActiveFilter(state, 'admissionLevel').admissionLevel, '本科')
  assert.equal(clearActiveFilter(state, 'admissionLevel').admissionBatch, '本科提前批')
  assert.equal(clearActiveFilter(state, 'admissionBatch').admissionBatch, '本科批')
  assert.equal(clearActiveFilter(state, 'admissionBatch').admissionLevel, '专科')
  assert.equal(clearActiveFilter(state, 'tuitionCap').tuitionCap, '')
  assert.deepEqual(
    buildActiveFilterChips(clearActiveFilter(state, 'tuitionCap')).map((chip) => chip.key),
    ['admissionLevel', 'admissionBatch']
  )
})

test('学费上限为空白、0 或非数字时不算已生效筛选', () => {
  for (const tuitionCap of ['', '   ', '0', '-1', 'abc']) {
    assert.deepEqual(buildActiveFilterChips({ ...DEFAULT_FILTERS, tuitionCap }), [])
  }
})

test('App 的 preferenceFilters、顶部标签与单项清除接入学历层次 / 录取批次 / 学费上限', () => {
  const app = readFileSync('src/App.jsx', 'utf8')
  const preferenceBlock = app.match(/const preferenceFilters = useMemo\(\(\) => \(\{([\s\S]*?)\}\)/)
  assert.ok(preferenceBlock)
  assert.match(preferenceBlock[1], /admissionLevel/)
  assert.match(preferenceBlock[1], /admissionBatch/)
  assert.match(preferenceBlock[1], /tuitionCap/)
  assert.match(app, /buildActiveFilterChips\(\{[\s\S]*?admissionLevel[\s\S]*?admissionBatch[\s\S]*?tuitionCap/)
  assert.match(app, /setAdmissionLevel\(next\.admissionLevel\)/)
  assert.match(app, /setAdmissionBatch\(next\.admissionBatch\)/)
  assert.match(app, /setTuitionCap\(next\.tuitionCap\)/)

  const sidebar = readFileSync('src/components/Sidebar.jsx', 'utf8')
  assert.match(sidebar, /disabled=\{!props\.hasActiveFilters\}/)
})
