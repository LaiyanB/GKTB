import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { scoreReference } from '../src/utils/scoreReference.js'
import {
  DEFAULT_FILTERS,
  getActiveFilterLabels,
  getRecommendationEmptyState,
  hasActivePreferenceFilters
} from '../src/utils/emptyState.js'

const records = JSON.parse(readFileSync('public/data/score-segments.json')).records
const physics2026 = scoreReference(records, 'physics', 2026)
const physics2024 = scoreReference(records, 'physics', 2024)
const history2026 = scoreReference(records, 'history', 2026)

test('加载中与系统故障严格区分于 0 匹配，不误报暂无分档结果', () => {
  const loading = getRecommendationEmptyState({
    offlineStatus: 'loading',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics'
  })
  assert.equal(loading.type, 'loading')
  assert.equal(loading.badge, '加载中')
  assert.match(loading.countLabel, /加载中/)

  const dbFallback = getRecommendationEmptyState({
    offlineStatus: 'fallback',
    offlineError: '本科专业数据不完整，请核对年份和科类',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics',
    rank: 45000,
    rankInput: '45000',
    totalMatches: 0
  })
  assert.equal(dbFallback.type, 'system_error')
  assert.equal(dbFallback.badge, '系统故障')
  assert.match(dbFallback.description, /本科专业数据不完整/)
  assert.match(dbFallback.description, /并非您的筛选条件无匹配院校/)
  assert.notEqual(dbFallback.countLabel, '0 所匹配院校')

  const dbError = getRecommendationEmptyState({
    offlineStatus: 'error',
    offlineError: '请求超时',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics',
    rank: 45000,
    rankInput: '45000',
    totalMatches: 0
  })
  assert.equal(dbError.type, 'system_error')
  assert.equal(dbError.badge, '系统故障')
  assert.match(dbError.description, /请求超时/)
  assert.match(dbError.guidance, /重新加载数据/)
  assert.notEqual(dbError.countLabel, '0 所匹配院校')

  const dbEmpty = getRecommendationEmptyState({
    offlineStatus: 'empty',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics'
  })
  assert.equal(dbEmpty.type, 'system_error')
  assert.match(dbEmpty.title, /暂无可用记录/)

  const segFallback = getRecommendationEmptyState({
    offlineStatus: 'ready',
    segStatus: 'fallback',
    reference: { year: undefined, maxRank: 0 },
    subject: 'physics'
  })
  assert.equal(segFallback.type, 'system_error')
  assert.match(segFallback.title, /一分一段参考表/)
})

test('输入超限与未填写排位清晰分型，包含物理/历史上限、越界分数与高分合并段', () => {
  const rankTooLarge = getRecommendationEmptyState({
    offlineStatus: 'ready',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics',
    rank: null,
    rankInput: '999999'
  })
  assert.equal(rankTooLarge.type, 'input_out_of_range')
  assert.equal(rankTooLarge.badge, '输入超限')
  assert.match(rankTooLarge.description, /999999/)
  assert.match(rankTooLarge.description, /450,961/)

  const historyRankTooLarge = getRecommendationEmptyState({
    offlineStatus: 'ready',
    segStatus: 'ready',
    reference: history2026,
    subject: 'history',
    rank: null,
    rankInput: '300000'
  })
  assert.equal(historyRankTooLarge.type, 'input_out_of_range')
  assert.match(historyRankTooLarge.description, /历史类/)
  assert.match(historyRankTooLarge.description, /269,024/)

  const scoreOver750 = getRecommendationEmptyState({
    offlineStatus: 'ready',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics',
    score: '800',
    rank: null,
    rankInput: ''
  })
  assert.equal(scoreOver750.type, 'input_out_of_range')
  assert.match(scoreOver750.title, /分数超出有效范围/)

  const mergedTopScore = getRecommendationEmptyState({
    offlineStatus: 'ready',
    segStatus: 'ready',
    reference: physics2024,
    subject: 'physics',
    score: '720',
    rank: null,
    rankInput: ''
  })
  assert.equal(mergedTopScore.type, 'input_out_of_range')
  assert.match(mergedTopScore.title, /合并段/)

  const blankInput = getRecommendationEmptyState({
    offlineStatus: 'ready',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics',
    score: '',
    rank: null,
    rankInput: ''
  })
  assert.equal(blankInput.type, 'input_required')
  assert.equal(blankInput.badge, '待填排位')
})

test('生僻专业关键词与极端组合筛选归类为筛选无结果，并保留活动筛选标签与引导', () => {
  const rareKeyword = getRecommendationEmptyState({
    offlineStatus: 'ready',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics',
    rank: 45000,
    rankInput: '45000',
    totalMatches: 0,
    filteredRowCount: 0,
    filters: { ...DEFAULT_FILTERS, major: '火星采矿学xyz' },
    electives: ['化学', '生物']
  })
  assert.equal(rareKeyword.type, 'no_matches')
  assert.equal(rareKeyword.badge, '筛选无结果')
  assert.equal(rareKeyword.hasActiveFilters, true)
  assert.equal(rareKeyword.hasMajorKeyword, true)
  assert.equal(rareKeyword.majorKeyword, '火星采矿学xyz')
  assert.deepEqual(rareKeyword.activeFilters, ['专业：火星采矿学xyz'])
  assert.match(rareKeyword.guidance, /重置全部筛选/)

  const extremeCombo = getRecommendationEmptyState({
    offlineStatus: 'ready',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics',
    rank: 90000,
    rankInput: '90000',
    totalMatches: 0,
    filteredRowCount: 5,
    filters: { ...DEFAULT_FILTERS, city: '珠海', only985: true, publicOnly: true }
  })
  assert.equal(extremeCombo.type, 'no_matches')
  assert.equal(extremeCombo.hasActiveFilters, true)
  assert.match(extremeCombo.description, /5 条专业记录/)
  assert.deepEqual(extremeCombo.activeFilters, ['城市：珠海', '只看公办院校', '只看 985 工程'])

  const noExtraFilters = getRecommendationEmptyState({
    offlineStatus: 'ready',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics',
    rank: 450961,
    rankInput: '450961',
    totalMatches: 0,
    filteredRowCount: 100,
    filters: { ...DEFAULT_FILTERS }
  })
  assert.equal(noExtraFilters.type, 'no_matches')
  assert.equal(noExtraFilters.hasActiveFilters, false)
  assert.equal(noExtraFilters.canRelaxCoop, false)

  const hasMatches = getRecommendationEmptyState({
    offlineStatus: 'ready',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics',
    rank: 45000,
    rankInput: '45000',
    totalMatches: 12,
    filters: { ...DEFAULT_FILTERS, city: '广州' }
  })
  assert.equal(hasMatches, null)
})

test('默认筛选与偏好筛选判定仅追踪多维筛选字段', () => {
  assert.equal(hasActivePreferenceFilters(DEFAULT_FILTERS), false)
  assert.deepEqual(getActiveFilterLabels(DEFAULT_FILTERS), [])
  assert.equal(hasActivePreferenceFilters({ ...DEFAULT_FILTERS, major: '   ' }), false)
  assert.equal(hasActivePreferenceFilters({ ...DEFAULT_FILTERS, major: '量子速写xyz' }), true)
  assert.equal(hasActivePreferenceFilters({ ...DEFAULT_FILTERS, noCoop: false }), false)
  assert.deepEqual(getActiveFilterLabels({ ...DEFAULT_FILTERS, noCoop: true }), ['已排除中外合作'])
})

test('学历层次、录取批次、学费上限偏离默认值时计入已生效筛选', () => {
  assert.deepEqual(getActiveFilterLabels({ ...DEFAULT_FILTERS, admissionLevel: '专科' }), ['学历层次：专科'])
  assert.deepEqual(getActiveFilterLabels({ ...DEFAULT_FILTERS, admissionBatch: '本科提前批' }), ['录取批次：本科提前批'])
  assert.deepEqual(getActiveFilterLabels({ ...DEFAULT_FILTERS, tuitionCap: '8000' }), ['每学年学费上限：8000 元'])
  assert.equal(hasActivePreferenceFilters({ ...DEFAULT_FILTERS, admissionLevel: '专科' }), true)
  assert.equal(hasActivePreferenceFilters({ ...DEFAULT_FILTERS, admissionBatch: '本科提前批' }), true)
  assert.equal(hasActivePreferenceFilters({ ...DEFAULT_FILTERS, tuitionCap: '8000' }), true)

  const withNewFilters = getRecommendationEmptyState({
    offlineStatus: 'ready',
    segStatus: 'ready',
    reference: physics2026,
    subject: 'physics',
    rank: 45000,
    rankInput: '45000',
    totalMatches: 0,
    filteredRowCount: 0,
    filters: { ...DEFAULT_FILTERS, admissionLevel: '专科', admissionBatch: '本科提前批', tuitionCap: '8000' }
  })
  assert.equal(withNewFilters.type, 'no_matches')
  assert.equal(withNewFilters.hasActiveFilters, true)
  assert.deepEqual(withNewFilters.activeFilters, ['学历层次：专科', '录取批次：本科提前批', '每学年学费上限：8000 元'])
})
