import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  SCHOOL_SEARCH_LISTBOX_ID,
  moveSchoolSearchActiveIndex,
  resolveSchoolSearchKeyAction,
  schoolSearchOptionId
} from '../src/utils/schoolSearchKeyboard.js'

const schoolSearchSource = readFileSync(new URL('../src/components/SchoolSearch.jsx', import.meta.url), 'utf8')

test('快速检索 combobox：方向键在候选项间循环移动', () => {
  assert.equal(SCHOOL_SEARCH_LISTBOX_ID, 'school-search-listbox')
  assert.equal(schoolSearchOptionId(0), 'school-search-option-0')

  // 没有活动候选时，向下从第一条开始，向上从最后一条开始
  assert.equal(moveSchoolSearchActiveIndex(-1, 3, 1), 0)
  assert.equal(moveSchoolSearchActiveIndex(-1, 3, -1), 2)
  assert.equal(moveSchoolSearchActiveIndex(0, 3, 1), 1)
  assert.equal(moveSchoolSearchActiveIndex(2, 3, 1), 0)
  assert.equal(moveSchoolSearchActiveIndex(0, 3, -1), 2)
  assert.equal(moveSchoolSearchActiveIndex(1, 0, 1), -1)
})

test('快速检索 combobox：↓/↑ 选择候选、Enter 打开、Esc 收起', () => {
  // ↓ 未展开时先展开并定位第一条；继续按 ↓ 往后走
  assert.deepEqual(
    resolveSchoolSearchKeyAction('ArrowDown', { expanded: false, activeIndex: -1, optionCount: 3 }),
    { type: 'move', index: 0 }
  )
  assert.deepEqual(
    resolveSchoolSearchKeyAction('ArrowDown', { expanded: true, activeIndex: 0, optionCount: 3 }),
    { type: 'move', index: 1 }
  )
  // ↑ 到头回绕到最后一条
  assert.deepEqual(
    resolveSchoolSearchKeyAction('ArrowUp', { expanded: true, activeIndex: 0, optionCount: 3 }),
    { type: 'move', index: 2 }
  )
  // Enter 打开当前活动候选；没有活动项时取第一条（单候选场景）
  assert.deepEqual(
    resolveSchoolSearchKeyAction('Enter', { expanded: true, activeIndex: 1, optionCount: 3 }),
    { type: 'select', index: 1 }
  )
  assert.deepEqual(
    resolveSchoolSearchKeyAction('Enter', { expanded: true, activeIndex: -1, optionCount: 1 }),
    { type: 'select', index: 0 }
  )
  // Esc 收起候选列表
  assert.deepEqual(
    resolveSchoolSearchKeyAction('Escape', { expanded: true, activeIndex: 1, optionCount: 3 }),
    { type: 'close' }
  )
  // 列表未展开时 Enter/Esc 不产生动作
  assert.deepEqual(
    resolveSchoolSearchKeyAction('Enter', { expanded: false, activeIndex: -1, optionCount: 0 }),
    { type: 'none' }
  )
  assert.deepEqual(
    resolveSchoolSearchKeyAction('Escape', { expanded: false, activeIndex: -1, optionCount: 0 }),
    { type: 'none' }
  )
})

test('快速检索：combobox/listbox 语义与活动项标记齐全', () => {
  assert.match(schoolSearchSource, /role="combobox"/)
  assert.match(schoolSearchSource, /aria-expanded=\{listboxOpen\}/)
  assert.match(schoolSearchSource, /aria-controls=\{SCHOOL_SEARCH_LISTBOX_ID\}/)
  assert.match(schoolSearchSource, /aria-autocomplete="list"/)
  assert.match(schoolSearchSource, /aria-activedescendant=\{/)
  assert.match(schoolSearchSource, /onKeyDown=\{handleInputKeyDown\}/)

  assert.match(schoolSearchSource, /role="listbox"/)
  assert.match(schoolSearchSource, /id=\{SCHOOL_SEARCH_LISTBOX_ID\}/)
  assert.match(schoolSearchSource, /role="option"/)
  assert.match(schoolSearchSource, /aria-selected=\{active\}/)
  assert.match(schoolSearchSource, /schoolSearchOptionId\(index\)/)
})

test('快速检索：校名打开按钮可聚焦且与 ☆ 收藏按钮分离（点校名不误收藏）', () => {
  const openButton = schoolSearchSource.match(/<button[\s\S]{0,120}?sch-result-open[\s\S]*?<\/button>/)
  assert.ok(openButton, '应存在可键盘聚焦的校名打开按钮')
  assert.match(openButton[0], /type="button"/)
  assert.match(openButton[0], /e\.stopPropagation\(\);\s*onSelect\(school\)/)
  assert.doesNotMatch(openButton[0], /onFavorite/)
  assert.match(openButton[0], /<strong>\{school\.school\}<\/strong>/)

  const favoriteButton = schoolSearchSource.match(/<button[\s\S]{0,200}?fav-btn-sm[\s\S]*?<\/button>/)
  assert.ok(favoriteButton, '应保留独立的 ☆ 收藏按钮')
  assert.match(favoriteButton[0], /onFavorite\(schoolFavPayload\)/)
  assert.match(favoriteButton[0], /e\.stopPropagation\(\)/)
})
