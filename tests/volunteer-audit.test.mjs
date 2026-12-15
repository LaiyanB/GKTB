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
  const resBalanced = auditVolunteerList(balancedList, 'balanced')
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
  const underBalanced = auditVolunteerList(aggressiveFriendly, 'balanced')
  assert.equal(underBalanced.healthy, false)
  assert.equal(underBalanced.issues[0].type, 'too-aggressive')
  assert.equal(underBalanced.issues[0].severity, 'warn')

  const underAggressive = auditVolunteerList(aggressiveFriendly, 'aggressive')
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
  const redlineChong = auditVolunteerList(tooManyChong, 'aggressive')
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
  const redlineBao = auditVolunteerList(tooFewBao, 'aggressive')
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
  const resTier = auditVolunteerList(tierInverted, 'balanced')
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
  const resRank = auditVolunteerList(rankInverted, 'balanced')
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
  const resTiny = auditVolunteerList(tinyFluctuation, 'balanced')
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
  const resDup = auditVolunteerList(withDup, 'balanced')
  const dupIssue = resDup.issues.find((i) => i.type === 'duplicate')
  assert.ok(dupIssue)
  assert.match(dupIssue.message, /第 1、3 志愿/)

  // 超 45 志愿上限
  const overList = Array.from({ length: 46 }, (_, i) => {
    const level = i < 9 ? '冲' : i < 31 ? '稳' : '保'
    return makeItem(i + 1, level, { predictedRank: 10000 + i * 500 })
  })
  const resOver = auditVolunteerList(overList, 'balanced')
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
