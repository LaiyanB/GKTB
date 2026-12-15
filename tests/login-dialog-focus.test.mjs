import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DIALOG_FOCUSABLE_SELECTOR,
  getDialogFocusables,
  nextDialogFocusIndex
} from '../src/utils/dialogFocus.js'

test('协议弹窗的 Tab 焦点循环在首尾相接，并支持 Shift+Tab 反向', () => {
  assert.equal(nextDialogFocusIndex(3, 0, false), 1)
  assert.equal(nextDialogFocusIndex(3, 2, false), 0)
  assert.equal(nextDialogFocusIndex(3, 0, true), 2)
  assert.equal(nextDialogFocusIndex(3, 1, true), 0)
  assert.equal(nextDialogFocusIndex(3, -1, false), 0)
  assert.equal(nextDialogFocusIndex(3, -1, true), 2)
  assert.equal(nextDialogFocusIndex(0, 0, false), -1)
})

test('getDialogFocusables 只返回弹窗内可见且可用的可聚焦元素', () => {
  const make = (overrides = {}) => ({
    disabled: false,
    getAttribute: () => null,
    getClientRects: () => [1],
    ...overrides
  })
  const visible = make()
  const elements = [
    visible,
    make({ disabled: true }),
    make({ getClientRects: () => [] }),
    make({ getAttribute: (name) => (name === 'aria-hidden' ? 'true' : null) })
  ]
  const dialog = {
    querySelectorAll(selector) {
      assert.equal(selector, DIALOG_FOCUSABLE_SELECTOR)
      return elements
    }
  }
  assert.deepEqual(getDialogFocusables(dialog), [visible])
  assert.deepEqual(getDialogFocusables(null), [])
})

test('登录页协议弹窗使用原生 dialog.showModal，打开聚焦标题、Tab 困在弹窗内、关闭还原触发入口', () => {
  const source = readFileSync(new URL('../src/components/Login.jsx', import.meta.url), 'utf8')
  assert.match(source, /<dialog/)
  assert.match(source, /className="modal modal-dialog"/)
  assert.match(source, /dialog\.showModal\(\)/)
  assert.match(source, /onCancel=\{function \(e\) \{ e\.preventDefault\(\); setShowAgreement\(false\) \}\}/)
  assert.match(source, /data-agreement-focus="true"/)
  assert.match(source, /openAgreement\('terms', e\.currentTarget\)/)
  assert.match(source, /openAgreement\('privacy', e\.currentTarget\)/)
  assert.match(source, /agreementOpenerRef\.current\.focus\(\)|opener\.focus\(\)/)
  assert.match(source, /getDialogFocusables\(e\.currentTarget\)/)
})
