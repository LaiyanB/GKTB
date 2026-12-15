import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const appSource = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')

test('<App /> 登录后主工作台渲染冒烟：不再抛 ReferenceError: setElectives is not defined', async (t) => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [{
      name: 'issue-80-force-logged-in',
      enforce: 'pre',
      transform(code, id) {
        if (id.replaceAll('\\', '/').endsWith('/src/App.jsx')) {
          return code.replace(
            'const [loggedIn, setLoggedIn] = useState(false)',
            'const [loggedIn, setLoggedIn] = useState(true)'
          )
        }
      }
    }]
  })
  t.after(() => vite.close())

  const { default: App } = await vite.ssrLoadModule('/src/App.jsx')
  const html = renderToStaticMarkup(createElement(App))
  assert.match(html, /class="app-shell"/)
  assert.match(html, /class="workspace-shell"/)
  assert.match(html, /id="mobile-candidate-entry"/)
  assert.match(html, /冲稳保智能推荐清单/)
  assert.match(html, /id="mobile-score-range-hint"/)
})

test('App 的 <MobileCandidateCard> 不再引用未声明的 setElectives，改用 updateCandidate 更新', () => {
  const start = appSource.indexOf('<MobileCandidateCard')
  const end = appSource.indexOf('/>', start)
  assert.ok(start >= 0 && end > start)
  const block = appSource.slice(start, end)
  assert.doesNotMatch(block, /setElectives=\{setElectives\}/)
  assert.match(block, /setElectives=\{electives => updateCandidate\(\{ electives \}\)\}/)
  assert.match(block, /scoreInvalid=\{scoreState === 'invalid'\}/)
  assert.match(block, /scoreHint=\{scoreHint\}/)
})
