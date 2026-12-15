import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  evaluateGuestPreviewPreset,
  GUEST_PREVIEW_DISCLOSURE,
  GUEST_PREVIEW_PRESETS
} from '../src/utils/guestPreviewSample.js'
import { DEFAULT_TARGET_YEAR, SCORE_TIER_THRESHOLDS } from '../src/utils/predict.js'
import { scoreReference } from '../src/utils/scoreReference.js'
import { matchesElectives } from '../src/utils/electives.js'

const segmentsPayload = JSON.parse(
  fs.readFileSync(path.resolve('public/data/score-segments.json'), 'utf8')
)

test('免账号只读模拟示例明确披露年份、来源、非官方与冲稳保口径', () => {
  assert.match(GUEST_PREVIEW_DISCLOSURE.historicalYearsLabel, /2021.*2024/)
  assert.match(GUEST_PREVIEW_DISCLOSURE.dataSource, /广东省教育考试院/)
  assert.match(GUEST_PREVIEW_DISCLOSURE.unofficialNotice, /非官方/)
  assert.deepEqual(
    GUEST_PREVIEW_DISCLOSURE.tierRules.map((r) => r.level),
    ['冲', '稳', '保']
  )
  assert.match(GUEST_PREVIEW_DISCLOSURE.excludedRule, new RegExp(String(SCORE_TIER_THRESHOLDS.reachMax)))
  assert.match(GUEST_PREVIEW_DISCLOSURE.excludedRule, new RegExp(String(SCORE_TIER_THRESHOLDS.floorMin)))
})

test('物理类与历史类只读样例严格复用真实分段表与冲稳保规则，并完整包含选科与学费', () => {
  assert.equal(GUEST_PREVIEW_PRESETS.length, 2)

  for (const preset of GUEST_PREVIEW_PRESETS) {
    const ref = scoreReference(segmentsPayload.records, preset.subject, DEFAULT_TARGET_YEAR)
    assert.equal(ref.year, 2024)
    assert.equal(ref.equivalentScore(preset.rank), preset.score)

    const { items, grouped, sampleDraft } = evaluateGuestPreviewPreset(preset, ref, DEFAULT_TARGET_YEAR)
    assert.equal(items.length, preset.records.length)

    for (const item of items) {
      assert.ok(matchesElectives(item.requirement, preset.electives), `${item.school} 选科不匹配样例`)
      assert.ok(item.tuition && item.tuition.includes('元/学年'), `${item.school} 缺少学费标注`)
      assert.ok(item.dataYears.length >= 3, `${item.school} 历史年份样本不足`)
      assert.ok(item.dataYears.every((y) => y < DEFAULT_TARGET_YEAR))
      assert.ok(['冲', '稳', '保'].includes(item.level), `${item.school} 未落入冲稳保梯队: ${item.level}`)
    }

    assert.ok(grouped.冲.length >= 3, `${preset.label} 冲梯队至少 3 条`)
    assert.ok(grouped.稳.length >= 3, `${preset.label} 稳梯队至少 3 条`)
    assert.ok(grouped.保.length >= 3, `${preset.label} 保梯队至少 3 条`)

    assert.equal(sampleDraft.length, 6)
    assert.deepEqual(
      sampleDraft.map((d) => d.level),
      ['冲', '冲', '稳', '稳', '保', '保']
    )
  }
})
