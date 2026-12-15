import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const appSource = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
const stylesCss = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')

test('移动端 viewport 放开双指缩放且保留 viewport-fit=cover', () => {
  const viewport = indexHtml.match(/<meta name="viewport" content="([^"]+)"/)
  assert.ok(viewport, 'index.html 必须包含 viewport meta')
  assert.match(viewport[1], /width=device-width/)
  assert.match(viewport[1], /initial-scale=1\.0/)
  assert.match(viewport[1], /viewport-fit=cover/)
  assert.doesNotMatch(viewport[1], /maximum-scale/)
  assert.doesNotMatch(viewport[1], /user-scalable/)
})

test('四个重型子视图改为 React.lazy 按需加载并包裹 Suspense', () => {
  for (const name of ['FavoritesPage', 'SchoolDetail', 'GuestVolunteerPreview', 'StripeShowcaseSection']) {
    assert.match(
      appSource,
      new RegExp(`const ${name} = lazy\\(\\(\\) => import\\('\\./components/${name}'\\)\\)`),
      `${name} 应使用 React.lazy 动态导入`
    )
    assert.doesNotMatch(appSource, new RegExp(`import ${name} from '\\./components/${name}'`))
  }
  assert.match(appSource, /<Suspense fallback=/)
  assert.ok((appSource.match(/<Suspense/g) || []).length >= 4)
})

test('移动端表单控件字号保持 16px，避免 iOS 聚焦时自动放大', () => {
  assert.match(
    stylesCss,
    /@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*?input,\s*select,\s*textarea\s*\{[\s\S]*?font-size:\s*16px\s*!important/
  )
})
