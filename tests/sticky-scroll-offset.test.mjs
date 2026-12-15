import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const stylesCss = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
const topNavJsx = readFileSync(new URL('../src/components/StripeTopNav.jsx', import.meta.url), 'utf8')
const tooltipJsx = readFileSync(new URL('../src/components/InfoTooltip.jsx', import.meta.url), 'utf8')

test('滚动容器与跳转目标按吸顶栏高度设置响应式 scroll-padding-top / scroll-margin-top', () => {
  assert.match(stylesCss, /--sticky-nav-height:\s*var\(--topnav-h\);/)
  assert.match(stylesCss, /--scroll-anchor-gap:\s*16px;/)
  assert.match(stylesCss, /html\s*\{[\s\S]*?scroll-padding-top:\s*var\(--sticky-nav-height\);/)

  for (const selector of [
    '\\.result-section',
    '\\.stripe-showcase-section',
    '\\.stripe-dataviz-section',
    '\\.detail-card'
  ]) {
    const re = new RegExp(`${selector}\\s*\\{[\\s\\S]*?scroll-margin-top:\\s*var\\(--scroll-anchor-gap\\);`)
    assert.match(stylesCss, re, `${selector} 必须设置 scroll-margin-top`)
  }

  assert.match(
    stylesCss,
    /@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*?:root\s*\{\s*--scroll-anchor-gap:\s*12px;\s*\}/,
    '窄屏断点应调整 --scroll-anchor-gap 以兼顾响应式视觉间距'
  )
})

test('StripeTopNav 通过 ResizeObserver 实时同步吸顶栏实际高度到 --sticky-nav-height', () => {
  assert.match(topNavJsx, /getBoundingClientRect\(\)\.height/)
  assert.match(topNavJsx, /setProperty\(['"]--sticky-nav-height['"]/)
  assert.match(topNavJsx, /ResizeObserver/)
  assert.match(topNavJsx, /removeProperty\(['"]--sticky-nav-height['"]\)/)
})

test('InfoTooltip 计算弹窗上边界时避开吸顶栏高度', () => {
  assert.match(tooltipJsx, /--sticky-nav-height/)
  assert.match(tooltipJsx, /minTop\s*=\s*stickyNavHeight\s*\+\s*VIEWPORT_PADDING/)
})
