import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const ELECTIVES = ['化学', '生物', '政治', '地理']

function electivesMarkup(html) {
  const start = html.indexOf('<div class="elective-checks">')
  const end = html.indexOf('</div>', start)
  return html.slice(start, end)
}

test('再选科目为可聚焦的原生 checkbox，满 2 门时禁用其余项并可恢复', async (t) => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  })
  t.after(() => vite.close())
  const { default: Sidebar } = await vite.ssrLoadModule('/src/components/Sidebar.jsx')

  function render(electives) {
    return electivesMarkup(renderToStaticMarkup(createElement(Sidebar, { subject: 'physics', electives })))
  }

  function parse(electives) {
    const html = render(electives)
    return Array.from(html.matchAll(/<label class="elective-check[^"]*"><input([^>]*)>([^<]+)<\/label>/g), (m) => ({
      name: m[2].trim(),
      disabled: /disabled=""/.test(m[1]),
      checked: /checked=""/.test(m[1])
    }))
  }

  // 0/2：四个原生 checkbox 均存在且可聚焦、可读名称、未禁用
  for (const electives of [[], ['化学'], ['化学', '生物']]) {
    assert.deepEqual(parse(electives).map((item) => item.name), ELECTIVES)
  }
  for (const item of parse([])) {
    assert.equal(item.disabled, false)
    assert.equal(item.checked, false)
  }

  // 选中一门：仍全部可选
  for (const item of parse(['化学'])) {
    assert.equal(item.disabled, false)
    assert.equal(item.checked, item.name === '化学')
  }

  // 2/2：已选两门保持可操作，其余两门禁用
  const full = parse(['化学', '生物'])
  assert.deepEqual(full.filter((item) => item.checked).map((item) => item.name), ['化学', '生物'])
  assert.deepEqual(full.filter((item) => item.disabled).map((item) => item.name), ['政治', '地理'])

  // 取消一门后，被禁用的科目恢复可用
  const reverted = parse(['化学'])
  assert.deepEqual(reverted.filter((item) => item.disabled), [])

  // 可访问性：原生 checkbox 有 aria-label 名称，且样式未用 display:none 隐藏
  const html = render([])
  for (const name of ELECTIVES) {
    assert.match(html, new RegExp(`<input[^>]*type="checkbox"[^>]*aria-label="${name}"`))
  }
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  assert.doesNotMatch(css, /\.elective-check\s+input\s*\{[^}]*display\s*:\s*none/)
  assert.match(css, /\.elective-check:focus-within\s*\{[^}]*outline\s*:/)
})
