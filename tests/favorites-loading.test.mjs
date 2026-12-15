import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { getFavoritesSummary } from '../src/utils/favoritesSync.js'

test('侧栏和工作台同步展示收藏加载、失败、实际数量及空清单', async (t) => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  })
  t.after(() => vite.close())
  const { default: Sidebar } = await vite.ssrLoadModule('/src/components/Sidebar.jsx')
  const { default: FavoritesPage } = await vite.ssrLoadModule('/src/components/FavoritesPage.jsx')

  function render(status, favorites) {
    const favoritesSummary = getFavoritesSummary(status, favorites)
    const text = (component, props) => renderToStaticMarkup(createElement(component, props))
      .replace(/<[^>]*>/g, '').replace(/\s/g, '')
    return [
      text(Sidebar, { favoritesSummary, electives: [], subject: 'physics' }),
      text(FavoritesPage, { favoritesSummary, favorites })
    ]
  }

  for (const [status, label] of [['loading', '收藏加载中'], ['error', '收藏加载失败']]) {
    for (const view of render(status, [])) {
      assert.ok(view.includes(label))
      assert.doesNotMatch(view, /志愿0组|已选专业组0|专业组志愿0\/45/)
    }
  }

  const six = Array.from({ length: 6 }, (_, i) => ({ school: '测试院校' + i, kind: 'group', groupCode: String(201 + i) }))
  for (const [status, items] of [['ready', six], ['ready', six.slice(1)], ['cached', six]]) {
    const [sidebar, workbench] = render(status, items)
    assert.ok(sidebar.includes('志愿' + items.length + '组'))
    assert.ok(workbench.includes('已选专业组' + items.length + '/45'))
  }

  const [sidebar, workbench] = render('ready', [])
  assert.match(sidebar, /志愿0组/)
  assert.match(workbench, /专业组志愿0\/45/)
})
