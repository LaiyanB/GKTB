import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { confirmSignOut, needsSignOutConfirm, SIGN_OUT_CONFIRM_MESSAGE } from '../src/utils/signOutGuard.js'

test('退出登录前仅在存在未同步/正在保存的志愿改动时请求确认', () => {
  assert.equal(needsSignOutConfirm({ candidateStatus: 'saved', status: 'saved', favoritesCount: 3 }), false)
  assert.equal(needsSignOutConfirm({ candidateStatus: 'unsaved', status: 'saved' }), true)
  assert.equal(needsSignOutConfirm({ candidateStatus: 'saved', status: 'saving' }), true)
  assert.equal(needsSignOutConfirm({ candidateStatus: 'saved', status: 'failed' }), true)
  assert.equal(needsSignOutConfirm({ candidateStatus: 'saved', status: 'guest', favoritesCount: 2 }), true)
  assert.equal(needsSignOutConfirm({ candidateStatus: 'saved', status: 'guest', favoritesCount: 0 }), false)

  let asked = 0
  const deny = () => { asked++; return false }
  assert.equal(confirmSignOut({ candidateStatus: 'saved', status: 'saved' }, deny), true)
  assert.equal(asked, 0)
  assert.equal(confirmSignOut({ candidateStatus: 'saved', status: 'saving' }, deny), false)
  assert.equal(asked, 1)
  assert.equal(confirmSignOut({ candidateStatus: 'saved', status: 'saving' }, () => true), true)
  assert.ok(SIGN_OUT_CONFIRM_MESSAGE.includes('退出登录'))
})

test('App 的 handleSignOut 确认后调用 supabase.auth.signOut 并重置子视图状态', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(app, /const handleSignOut = useCallback\(async \(\) => \{/)
  assert.match(app, /window\.confirm\(SIGN_OUT_CONFIRM_MESSAGE\)/)
  assert.match(app, /await supabase\.auth\.signOut\(\)/)
  assert.match(app, /const handleSignOut[\s\S]*setShowFavorites\(false\)[\s\S]*setDetailSchool\(null\)[\s\S]*setShowSidebar\(false\)/)
  assert.match(app, /userEmail=\{user\?\.email \|\| ''\}/)
  assert.ok((app.match(/onSignOut=\{handleSignOut\}/g) || []).length >= 2)
})

test('顶栏与侧栏展示当前登录邮箱（可截断）并提供退出登录按钮', async (t) => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  })
  t.after(() => vite.close())
  const { default: StripeTopNav } = await vite.ssrLoadModule('/src/components/StripeTopNav.jsx')
  const { default: Sidebar } = await vite.ssrLoadModule('/src/components/Sidebar.jsx')

  const email = 'a-very-long-account-email-address@example.com'
  const topnav = renderToStaticMarkup(createElement(StripeTopNav, {
    favoritesSummary: { count: 0, message: '' },
    counts: {},
    emptyState: null,
    subject: 'physics',
    score: 600,
    rank: 10000,
    estimateBy: 'score',
    onOpenFavorites() {},
    onGoHome() {},
    onSelectSchool() {},
    onJumpToSection() {},
    onApplyPreset() {},
    onFocusSearch() {},
    onToggleSidebar() {},
    userEmail: email,
    onSignOut() {}
  }))
  assert.ok(topnav.includes(email))
  assert.match(topnav, /title="a-very-long-account-email-address@example\.com"/)
  assert.match(topnav, /退出登录/)

  const sidebar = renderToStaticMarkup(createElement(Sidebar, {
    favoritesSummary: { count: 0, message: '' },
    subject: 'physics',
    electives: [],
    userEmail: email,
    onSignOut() {}
  }))
  assert.ok(sidebar.includes(email))
  assert.match(sidebar, /退出登录/)

  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  assert.match(css, /\.stripe-account-email\s*\{[^}]*text-overflow:\s*ellipsis/)
  assert.match(css, /\.sidebar-account-email\s*\{[^}]*text-overflow:\s*ellipsis/)
})
