import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('ErrorBoundary 捕获子组件渲染异常后展示中文降级界面、错误摘要与恢复入口', async (t) => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  })
  t.after(() => vite.close())
  const { default: ErrorBoundary } = await vite.ssrLoadModule('/src/components/ErrorBoundary.jsx')

  assert.equal(typeof ErrorBoundary.getDerivedStateFromError, 'function')
  assert.equal(typeof ErrorBoundary.prototype.componentDidCatch, 'function')

  const error = new Error('测试渲染异常')
  const derived = ErrorBoundary.getDerivedStateFromError(error)
  assert.equal(derived.error, error)

  const instance = new ErrorBoundary({ children: '正常内容', onReset: () => { instance.resetCount++ } })
  instance.resetCount = 0
  instance.state = { ...instance.state, ...derived }
  const html = renderToStaticMarkup(instance.render())
  assert.match(html, /页面遇到未预期的异常/)
  assert.match(html, /<details/)
  assert.match(html, /查看错误摘要/)
  assert.match(html, /测试渲染异常/)
  assert.match(html, /刷新页面/)
  assert.match(html, /尝试恢复/)

  // 没有异常时原样渲染 children
  assert.equal(renderToStaticMarkup(createElement(ErrorBoundary, null, '正常内容')), '正常内容')

  // componentDidCatch 记录组件栈，尝试恢复清空错误状态并回调 onReset
  const originalError = console.error
  console.error = () => {}
  try {
    let patch
    instance.setState = (next) => { patch = next; instance.state = { ...instance.state, ...next } }
    instance.componentDidCatch(error, { componentStack: '\n    at Child' })
    assert.deepEqual(patch.errorInfo, { componentStack: '\n    at Child' })
    instance.handleReset()
    assert.equal(instance.state.error, null)
    assert.equal(instance.resetCount, 1)
  } finally {
    console.error = originalError
  }
})

test('main.jsx 用顶层 ErrorBoundary 包裹 App，避免未捕获渲染错误整页白屏', () => {
  const main = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8')
  const boundary = readFileSync(new URL('../src/components/ErrorBoundary.jsx', import.meta.url), 'utf8')
  assert.match(main, /import ErrorBoundary from '\.\/components\/ErrorBoundary'/)
  assert.match(main, /<ErrorBoundary>\s*<App \/>\s*<\/ErrorBoundary>/)
  assert.match(boundary, /class ErrorBoundary extends Component/)
  assert.match(boundary, /static getDerivedStateFromError\(error\)/)
  assert.match(boundary, /componentDidCatch\(error, errorInfo\)/)
})
