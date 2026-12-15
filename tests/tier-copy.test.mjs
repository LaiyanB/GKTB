import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { TIER_RISK_FOOTNOTE, TIER_SHORT_DESC, TIER_RISK_UNAVAILABLE } from '../src/utils/tierCopy.js'

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src')

function allSourceFiles(dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...allSourceFiles(full))
    else if (/\.(jsx?|mjs)$/.test(entry.name)) out.push(full)
  }
  return out
}

test('梯度文案统一为基于历年位次估算的相对低风险参考', () => {
  assert.match(TIER_SHORT_DESC.保, /基于历年位次估算的相对低风险/)
  assert.match(TIER_SHORT_DESC.保, /不保证投档或录取/)
  assert.match(TIER_SHORT_DESC.稳, /不保证录取/)
  assert.match(TIER_SHORT_DESC.冲, /不确定/)
  assert.match(TIER_RISK_FOOTNOTE, /选科/)
  assert.match(TIER_RISK_FOOTNOTE, /招生计划/)
  assert.match(TIER_RISK_FOOTNOTE, /调剂/)
  assert.match(TIER_RISK_FOOTNOTE, /年份/)
  assert.match(TIER_RISK_UNAVAILABLE, /录取数据未就绪/)
})

test('源码中不再出现绝对承诺营销文案', () => {
  const banned = [
    '\u786e\u4fdd\u96f6\u6ed1\u6863',
    '\u96f6\u6ed1\u6863',
    '\u9ad8\u6982\u7387\u5b89\u5168\u57ab',
    '\u9ad8\u7f6e\u4fe1\u5ea6\u5b89\u5168\u7f13\u51b2',
    '\u5b89\u5168\u4fdd\u5e95',
    '\u6838\u5fc3\u5f55\u53d6\u533a\u95f4',
    '\u9632\u6ed1\u6863',
    '\u6838\u5fc3\u7a33\u59a5'
  ]
  for (const file of allSourceFiles(srcDir)) {
    const text = readFileSync(file, 'utf8')
    for (const phrase of banned) {
      assert.equal(text.includes(phrase), false, `${path.relative(srcDir, file)} 仍包含「${phrase}」`)
    }
  }
})

test('数据未就绪时梯度卡片改用未就绪提示', () => {
  const topNav = readFileSync(path.join(srcDir, 'components/StripeTopNav.jsx'), 'utf8')
  const dataViz = readFileSync(path.join(srcDir, 'components/StripeDataViz3D.jsx'), 'utf8')
  assert.match(topNav, /dataStatus === 'ready'/)
  assert.match(topNav, /TIER_RISK_UNAVAILABLE/)
  assert.match(dataViz, /dataStatus = 'ready'/)
  assert.match(dataViz, /TIER_RISK_UNAVAILABLE/)
})
