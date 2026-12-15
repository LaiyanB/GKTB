import test from 'node:test'
import assert from 'node:assert/strict'
import {
  auditVolunteerList,
  buildVolunteerCsv,
  MAX_VOLUNTEERS,
  STRATEGY_PROFILES
} from '../src/utils/volunteerAudit.js'

function makeItem(idx, level, overrides = {}) {
  return {
    school: `测试院校${idx}`,
    group: `20${idx % 9 + 1}`,
    major: `专业${idx}`,
    city: '广州',
    level,
    predictedRank: 10000 + idx * 1000,
    dataYears: [2024],
    ranks: { 2024: 10000 + idx * 1000 },
    ...overrides
  }
}

test('稳健与进取两档策略判断及红线预警', () => {
  assert.equal(MAX_VOLUNTEERS, 45)
  assert.equal(STRATEGY_PROFILES.balanced.shortRatio, '2:5:3')
  assert.equal(STRATEGY_PROFILES.aggressive.shortRatio, '3.5:4.5:2')

  // 2 冲 5 稳 3 保（20% / 50% / 30%）：稳健与进取均合理
  const balancedList = [
    makeItem(1, '冲'),
    makeItem(2, '冲'),
    makeItem(3, '稳'),
    makeItem(4, '稳'),
    makeItem(5, '稳'),
    makeItem(6, '稳'),
    makeItem(7, '稳'),
    makeItem(8, '保'),
    makeItem(9, '保'),
    makeItem(10, '保')
  ]
  const resBalanced = auditVolunteerList(balancedList, 'balanced', 15000)
  assert.equal(resBalanced.healthy, true)
  assert.deepEqual(resBalanced.counts, { chong: 2, wen: 5, bao: 3, other: 0 })

  // 4 冲 4 稳 2 保（40% / 40% / 20%）：稳健下给出温和提醒，进取下合理
  const aggressiveFriendly = [
    makeItem(1, '冲'),
    makeItem(2, '冲'),
    makeItem(3, '冲'),
    makeItem(4, '冲'),
    makeItem(5, '稳'),
    makeItem(6, '稳'),
    makeItem(7, '稳'),
    makeItem(8, '稳'),
    makeItem(9, '保'),
    makeItem(10, '保')
  ]
  const underBalanced = auditVolunteerList(aggressiveFriendly, 'balanced', 15000)
  assert.equal(underBalanced.healthy, false)
  assert.equal(underBalanced.issues[0].type, 'too-aggressive')
  assert.equal(underBalanced.issues[0].severity, 'warn')

  const underAggressive = auditVolunteerList(aggressiveFriendly, 'aggressive', 15000)
  assert.equal(underAggressive.healthy, true)

  // 进取模式下冲刺 > 50% 仍触发安全红线
  const tooManyChong = [
    makeItem(1, '冲'),
    makeItem(2, '冲'),
    makeItem(3, '冲'),
    makeItem(4, '冲'),
    makeItem(5, '冲'),
    makeItem(6, '冲'),
    makeItem(7, '稳'),
    makeItem(8, '稳'),
    makeItem(9, '保'),
    makeItem(10, '保')
  ]
  const redlineChong = auditVolunteerList(tooManyChong, 'aggressive', 15000)
  assert.equal(redlineChong.healthy, false)
  assert.equal(redlineChong.issues[0].type, 'too-aggressive')
  assert.equal(redlineChong.issues[0].severity, 'danger')
  assert.equal(redlineChong.issues[0].isRedline, true)

  // 进取模式下保底 < 2 个或保底占比 < 15% 仍触发安全红线
  const tooFewBao = [
    makeItem(1, '冲'),
    makeItem(2, '冲'),
    makeItem(3, '冲'),
    makeItem(4, '稳'),
    makeItem(5, '稳'),
    makeItem(6, '稳'),
    makeItem(7, '稳'),
    makeItem(8, '稳'),
    makeItem(9, '稳'),
    makeItem(10, '保')
  ]
  const redlineBao = auditVolunteerList(tooFewBao, 'aggressive', 15000)
  assert.equal(redlineBao.healthy, false)
  assert.equal(redlineBao.issues[0].type, 'too-aggressive')
  assert.equal(redlineBao.issues[0].severity, 'danger')
  assert.equal(redlineBao.issues[0].isRedline, true)
})

test('顺序倒挂（档位倒挂与同档位次倒挂）及容差判断', () => {
  // 档位倒挂：第 3 保排在第 4 稳之前
  const tierInverted = [
    makeItem(1, '冲'),
    makeItem(2, '稳'),
    makeItem(3, '保'),
    makeItem(4, '稳'),
    makeItem(5, '保')
  ]
  const resTier = auditVolunteerList(tierInverted, 'balanced', 15000)
  const invTier = resTier.issues.find((i) => i.type === 'inverted-order')
  assert.ok(invTier)
  assert.equal(invTier.fixable, true)
  assert.match(invTier.message, /第 3 与第 4/)

  // 同档内预测位次显著倒挂：稳档第 2 个 predictedRank 30000 后接 20000
  const rankInverted = [
    makeItem(1, '冲', { predictedRank: 15000 }),
    makeItem(2, '稳', { predictedRank: 30000 }),
    makeItem(3, '稳', { predictedRank: 20000 }),
    makeItem(4, '保', { predictedRank: 45000 }),
    makeItem(5, '保', { predictedRank: 50000 })
  ]
  const resRank = auditVolunteerList(rankInverted, 'balanced', 15000)
  const invRank = resRank.issues.find((i) => i.type === 'inverted-order')
  assert.ok(invRank)
  assert.equal(invRank.fixable, true)
  assert.match(invRank.message, /第 2 与第 3/)

  // 微小波动（50000 -> 49200，约 1.6% 差异）在容差内不误报
  const tinyFluctuation = [
    makeItem(1, '冲', { predictedRank: 15000 }),
    makeItem(2, '稳', { predictedRank: 25000 }),
    makeItem(3, '稳', { predictedRank: 26000 }),
    makeItem(4, '保', { predictedRank: 50000 }),
    makeItem(5, '保', { predictedRank: 49200 })
  ]
  const resTiny = auditVolunteerList(tinyFluctuation, 'balanced', 15000)
  assert.equal(resTiny.issues.some((i) => i.type === 'inverted-order'), false)
})

test('重复志愿与超 45 志愿上限识别', () => {
  // 重复志愿（同院校 + 同专业组 + 同专业），而不同专业组不误报
  const withDup = [
    makeItem(1, '冲', { school: '深圳大学', group: '204', major: '计算机科学与技术' }),
    makeItem(2, '稳', { school: '深圳大学', group: '205', major: '计算机科学与技术' }),
    makeItem(3, '稳', { school: '深圳大学', group: '204', major: '计算机科学与技术' }),
    makeItem(4, '保', { school: '广州大学', group: '201', major: '软件工程' }),
    makeItem(5, '保', { school: '佛山大学', group: '202', major: '自动化' })
  ]
  const resDup = auditVolunteerList(withDup, 'balanced', 15000)
  const dupIssue = resDup.issues.find((i) => i.type === 'duplicate')
  assert.ok(dupIssue)
  assert.match(dupIssue.message, /第 1、3 志愿/)

  // 超 45 志愿上限
  const overList = Array.from({ length: 46 }, (_, i) => {
    const level = i < 9 ? '冲' : i < 31 ? '稳' : '保'
    return makeItem(i + 1, level, { predictedRank: 10000 + i * 500 })
  })
  const resOver = auditVolunteerList(overList, 'balanced', 15000)
  const overIssue = resOver.issues.find((i) => i.type === 'over-limit')
  assert.ok(overIssue)
  assert.equal(overIssue.severity, 'danger')
  assert.match(overIssue.message, /46/)
  assert.match(overIssue.message, /45/)
})

test('buildVolunteerCsv 生成 UTF-8 BOM、标准表头及安全转义', () => {
  const list = [
    {
      displaySchool: '广东工业大学',
      school: '广东工业大学',
      group: '206',
      major: '计算机类（含"拔尖班",人工智能）',
      city: '广州',
      level: '稳',
      dataYears: [2024, 2023],
      ranks: { 2024: 54800, 2023: 56000 },
      predictedRank: 54200
    },
    {
      school: '中山大学',
      kind: 'school',
      city: '广州',
      dataYears: [2024],
      ranks: { 2024: 8200 },
      predictedRank: 8100
    }
  ]

  const csv = buildVolunteerCsv(list, 2026)
  assert.equal(csv.startsWith('\uFEFF'), true)

  const lines = csv.slice(1).split('\r\n')
  assert.equal(lines.length, 2)
  assert.equal(lines[0], '志愿序号,梯度,院校名称,专业组,专业名称,所在城市,往年最低排位,2026预测排位,选科要求,学费,历年最低排位')
  assert.equal(
    lines[1],
    '1,稳,广东工业大学,206,"计算机类（含""拔尖班"",人工智能）",广州,54800,54200,,,2024：54800；2023：56000'
  )
  assert.ok(!csv.includes('中山大学'))
})

function assertUnavailable(audit, reason) {
  assert.equal(audit.canAssess, false)
  assert.equal(audit.healthy, false)
  assert.match(audit.reasons.join('；'), reason)
  assert.ok(audit.issues.every(issue => ['duplicate', 'over-limit'].includes(issue.type)))
}

test('没有有效考生位次时，忽略收藏中缓存的档位和倒挂顺序', () => {
  const list = ['保', '冲', '冲', '冲', '冲'].map((level, i) => makeItem(i, level))
  for (const rank of [undefined, null, '', 0, -1, 3.5, NaN, Infinity, '不详']) {
    const audit = auditVolunteerList(list, 'balanced', rank)
    assertUnavailable(audit, /有效的考生位次/)
    assert.equal(audit.tieredCount, 0)
    assert.ok(audit.entries.every(entry => entry.level === null))
  }
  assert.equal(list[0].level, '保')
})

test('院校收藏不占 45 个志愿名额，混合清单也不能给出梯度结论', () => {
  const schools = Array.from({ length: 46 }, (_, i) => makeItem(i, '冲', { kind: 'school' }))
  for (const size of [2, 5, 46]) {
    const audit = auditVolunteerList(schools.slice(0, size), 'balanced', 15000)
    assertUnavailable(audit, /院校收藏尚未选择专业组/)
    assert.equal(audit.total, 0)
    assert.equal(audit.schoolCount, size)
    assert.equal(audit.tieredCount, 0)
    assert.deepEqual(audit.issues, [])
  }
  const groups = ['冲', '稳', '稳', '保', '保'].map((level, i) => makeItem(i, level))
  assert.equal(auditVolunteerList(groups, 'balanced', 15000).healthy, true)
  const mixed = auditVolunteerList([schools[0], ...groups], 'balanced', 15000)
  assertUnavailable(mixed, /院校收藏/)
  assert.equal(mixed.total, 5)
  assert.equal(mixed.tieredCount, 5)
  assert.deepEqual(mixed.entries.map(item => item.slot), [null, 1, 2, 3, 4, 5])
})

test('冲稳保全零、缺组、缺预测或仅部分可分档时暂停两种策略的结论', () => {
  for (const strategy of ['balanced', 'aggressive']) {
    const zero = [null, undefined, '险', '垫', '未分档'].map((level, i) => makeItem(i, level))
    const audit = auditVolunteerList(zero, strategy, 15000)
    assertUnavailable(audit, /5 个专业组没有冲、稳、保分档/)
    assert.deepEqual(audit.counts, { chong: 0, wen: 0, bao: 0, other: 5 })
    const groups = Array.from({ length: 5 }, (_, i) => makeItem(i, '冲'))
    assertUnavailable(auditVolunteerList(groups.slice(0, 4), strategy, 15000), /至少需要 5 个/)
    const incomplete = [...groups, makeItem(6, '稳', { group: '—' }),
      makeItem(7, '保', { predictedRank: null }), makeItem(8, null)]
    const partial = auditVolunteerList(incomplete, strategy, 15000)
    assertUnavailable(partial, /缺少专业组信息.*缺少有效预测位次.*没有冲、稳、保分档/)
    assert.equal(partial.total, 7)
    assert.equal(partial.tieredCount, 5)
  }
})

test('数据不全仍检查正式志愿的超限和重复', () => {
  const audit = auditVolunteerList(Array(46).fill(makeItem(1, null)), 'balanced', null)
  assertUnavailable(audit, /考生位次/)
  assert.deepEqual(audit.issues.map(issue => issue.type), ['over-limit', 'duplicate'])
})

test('工作台对游客和登录用户都明确显示缺失项，不误报合理或高危', async t => {
  const { createServer } = await import('vite')
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  })
  t.after(() => server.close())
  const { default: FavoritesPage } = await server.ssrLoadModule('/src/components/FavoritesPage.jsx')
  const render = (favorites, rank, isLoggedIn) => renderToStaticMarkup(
    createElement(FavoritesPage, { favorites, candidateSummary: { rank }, isLoggedIn })
  )
  const schools = ['广东海洋大学', '岭南师范学院'].map(school => ({ school, kind: 'school' }))
  const groups = ['冲', '稳', '稳', '保', '保'].map((level, i) => makeItem(i, level))
  for (const loggedIn of [true, false]) {
    for (const [items, rank, reason] of [
      [schools, null, /考生位次.*2 条院校收藏/],
      [schools, 15000, /2 条院校收藏/],
      [groups, null, /考生位次/],
      [groups.map(item => ({ ...item, level: null })), 15000, /没有冲、稳、保分档/]
    ]) {
      const html = render(items, rank, loggedIn)
      assert.match(html, /暂无法评估/)
      assert.match(html, reason)
      assert.doesNotMatch(html, /梯度结构合理|滑档风险极高|可优化风险|fav-audit-ok/)
      if (items === schools) assert.match(html, /aria-valuenow="0"/)
    }
  }
  assert.match(render(groups, 15000, true), /✓ 当前志愿梯度结构合理/)
  assert.match(render(groups.map(item => ({ ...item, level: '冲' })), 15000, true), /滑档风险极高/)
})

test('首页 04 志愿草案队列与完整清单一致：院校收藏和空位次绝不误标稳档或综合专业组（#76）', async t => {
  const { createServer } = await import('vite')
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  })
  t.after(() => server.close())
  const { default: StripeShowcaseSection } = await server.ssrLoadModule('/src/components/StripeShowcaseSection.jsx')
  const { default: FavoritesPage } = await server.ssrLoadModule('/src/components/FavoritesPage.jsx')

  const baseShowcaseProps = {
    subject: 'physics',
    reference: { year: 2024 },
    score: '',
    rank: null,
    city: [],
    major: '',
    electives: [],
    publicOnly: false,
    noCoop: false,
    only985: false,
    only211: false,
    onlyDoubleFirstClass: false,
    admissionLevel: '本科',
    admissionBatch: '本科批',
    tuitionCap: '',
    grouped: { 冲: [], 稳: [], 保: [] },
    statusLabel: ''
  }

  // 场景 1：仅收藏两所院校（肇庆学院、岭南师范学院）且清空位次
  const schoolFollows = [
    { school: '肇庆学院', displaySchool: '肇庆学院', kind: 'school', favoriteKey: 'school::肇庆学院' },
    { school: '岭南师范学院', displaySchool: '岭南师范学院', kind: 'school', favoriteKey: 'school::岭南师范学院' }
  ]
  const showcaseFollowHtml = renderToStaticMarkup(createElement(StripeShowcaseSection, {
    ...baseShowcaseProps,
    favorites: [],
    follows: schoolFollows,
    favoritesSummary: { count: 0, message: null }
  }))
  const favoritesFollowHtml = renderToStaticMarkup(createElement(FavoritesPage, {
    favorites: [],
    follows: schoolFollows,
    candidateSummary: { rank: null },
    isLoggedIn: true
  }))
  for (const html of [showcaseFollowHtml, favoritesFollowHtml]) {
    assert.match(html, /暂无法评估/)
    assert.match(html, /肇庆学院/)
    assert.match(html, /岭南师范学院/)
    assert.doesNotMatch(html, /综合专业组/)
    assert.doesNotMatch(html, /badge 稳/)
  }
  assert.match(showcaseFollowHtml, /院校收藏 · 未选专业组/)
  assert.match(showcaseFollowHtml, /已选 0 组 · 关注 2 所/)

  // 场景 2：哪怕旧调用方误把 kind='school' 塞进 favorites，首页 04 也不得标为「稳」或计入有效志愿
  const mixedShowcaseHtml = renderToStaticMarkup(createElement(StripeShowcaseSection, {
    ...baseShowcaseProps,
    favorites: schoolFollows,
    follows: []
  }))
  assert.match(mixedShowcaseHtml, /院校收藏 · 未选专业组/)
  assert.doesNotMatch(mixedShowcaseHtml, /badge 稳|综合专业组|打开完整志愿清单 \(2\)/)

  // 场景 3：专业组志愿保留了旧缓存 level='稳'，但当前位次已清空 → 首页 04 必须降级为中性「暂无法评估」
  const staleGroup = { ...makeItem(1, '稳'), groupCode: '201', favoriteKey: 'group::2026::physics::测试院校1::201' }
  const staleShowcaseHtml = renderToStaticMarkup(createElement(StripeShowcaseSection, {
    ...baseShowcaseProps,
    favorites: [staleGroup],
    follows: [],
    favoritesSummary: { count: 1, message: null }
  }))
  assert.match(staleShowcaseHtml, /badge-neutral">暂无法评估/)
  assert.doesNotMatch(staleShowcaseHtml, /class="badge 稳"/)
})
