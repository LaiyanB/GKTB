import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const appSource = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
const mobileCardSource = readFileSync(new URL('../src/components/MobileCandidateCard.jsx', import.meta.url), 'utf8')
const topNavSource = readFileSync(new URL('../src/components/StripeTopNav.jsx', import.meta.url), 'utf8')

const COUNTS = { chong: 1, wen: 2, bao: 3, total: 6, label: '' }

const MOBILE_BASE = {
  subject: 'physics',
  setSubject() {},
  electives: [],
  setElectives() {},
  score: '',
  setScore() {},
  rankInput: '',
  setRank() {},
  rank: null,
  rankHint: '',
  counts: COUNTS,
  activeFilterCount: 0,
  highlightEntry: false,
  entryGuidance: '',
  onOpenSidebar() {},
  onPrimaryAction() {}
}

test('StripeTopNav 不传 favoritesSummary 时渲染不抛 ReferenceError，favoritesCount 兜底生效', async (t) => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  })
  t.after(() => vite.close())
  const { default: StripeTopNav } = await vite.ssrLoadModule('/src/components/StripeTopNav.jsx')

  const base = { counts: COUNTS, subject: 'physics', score: 580, rank: 1000, estimateBy: 'score' }
  const html = renderToStaticMarkup(createElement(StripeTopNav, base))
  assert.ok(html.includes('<span>志愿清单</span>'), '未传 favoritesSummary 时应回退为无数量文案')
  const withFallback = renderToStaticMarkup(createElement(StripeTopNav, { ...base, favoritesCount: 7 }))
  assert.ok(withFallback.includes('<span>志愿清单 (7)</span>'), 'favoritesCount 应作为 favoritesLabel 的兜底')
  assert.match(topNavSource, /favoritesSummary,\s*\n\s*favoritesCount = 0,/)
})

test('MobileCandidateCard 分数越界时展示 scoreInvalid/scoreHint，并复用 Sidebar 的 aria-invalid 与错误提示样式', async (t) => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  })
  t.after(() => vite.close())
  const { default: MobileCandidateCard } = await vite.ssrLoadModule('/src/components/MobileCandidateCard.jsx')

  const invalidHint = '广东高考分数有效范围：0–750 分；当前分数无效，不参与测算。'
  const invalid = renderToStaticMarkup(createElement(MobileCandidateCard, {
    ...MOBILE_BASE,
    score: '810',
    scoreInvalid: true,
    scoreHint: invalidHint
  }))
  assert.match(invalid, /<input[^>]*id="mobile-score-input"[^>]*aria-invalid="true"/)
  assert.ok(invalid.includes('aria-describedby="mobile-score-range-hint"'))
  assert.ok(invalid.includes('id="mobile-score-range-hint"'))
  assert.ok(invalid.includes('class="score-range-hint is-invalid"'))
  assert.ok(invalid.includes('role="alert"'))
  assert.ok(invalid.includes(invalidHint))

  const valid = renderToStaticMarkup(createElement(MobileCandidateCard, {
    ...MOBILE_BASE,
    score: '580',
    scoreHint: '广东高考分数有效范围：0–750 分'
  }))
  assert.doesNotMatch(valid, /aria-invalid="true"/)
  assert.ok(valid.includes('class="score-range-hint"'))
  assert.ok(valid.includes('广东高考分数有效范围：0–750 分'))

  const bare = renderToStaticMarkup(createElement(MobileCandidateCard, MOBILE_BASE))
  assert.ok(bare.includes('广东高考分数有效范围：0–750 分'))

  const sidebarSource = readFileSync(new URL('../src/components/Sidebar.jsx', import.meta.url), 'utf8')
  assert.match(sidebarSource, /aria-invalid=/)
  assert.match(mobileCardSource, /aria-invalid=/)
})

test('MobileCandidateCard 首选科类按钮按 physics / history 调用 setSubject，App 同步 setSubjectTouched', () => {
  const handlers = [...mobileCardSource.matchAll(/onClick=\{\(\) => setSubject\('(physics|history)'\)\}/g)].map((m) => m[1])
  assert.deepEqual(handlers, ['physics', 'history'])
  assert.match(appSource, /setSubject=\{subject => \{ setSubjectTouched\(true\); updateCandidate\(\{ subject \}\) \}\}/)
})

test('学费待核实去重条目补回 volunteer 专业组快照，useMemo 依赖包含 groupFor', () => {
  const start = appSource.indexOf('const tuitionPendingDeduped = useMemo')
  const end = appSource.indexOf('const grouped = useMemo', start)
  assert.ok(start >= 0 && end > start)
  const block = appSource.slice(start, end)
  assert.match(block, /volunteer: groupFor\(representative\)/)
  assert.match(block, /\}, \[tuitionPendingRows, groupFor\]\)/)
})

test('SchoolDetail 的收藏回调改为受只读/离线保护的 handleFavorite', () => {
  const start = appSource.indexOf('<SchoolDetail')
  const end = appSource.indexOf('/>', start)
  assert.ok(start >= 0 && end > start)
  const tag = appSource.slice(start, end)
  assert.match(tag, /onFavorite=\{handleFavorite\}/)
  assert.doesNotMatch(tag, /onFavorite=\{toggleFavorite\}/)
  assert.equal(appSource.includes('onFavorite={toggleFavorite}'), false)
  assert.match(appSource, /const handleFavorite = favoritesSummary\.message \? undefined : toggleFavorite/)
})
