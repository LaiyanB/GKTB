import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('data-pipeline 仅保留手动触发，并在提交生成数据前先跑回归测试', () => {
  const workflow = readFileSync(path.join(root, '.github/workflows/data-pipeline.yml'), 'utf8')
  assert.doesNotMatch(workflow, /^ {2}push:/m)
  assert.match(workflow, /^on:\s*\n\s+workflow_dispatch:/m)

  const testIndex = workflow.indexOf('node --test tests/*.test.mjs')
  const commitIndex = workflow.indexOf('Commit generated offline data')
  assert.ok(testIndex > 0, 'data-pipeline 应包含 node --test 回归测试步骤')
  assert.ok(commitIndex > testIndex, '回归测试必须位于 Commit generated offline data 之前')
})

test('DraftList 与 ResultTable 死代码及其专属样式已清理', () => {
  assert.equal(existsSync(path.join(root, 'src/components/DraftList.jsx')), false)
  assert.equal(existsSync(path.join(root, 'src/components/ResultTable.jsx')), false)
  const css = readFileSync(path.join(root, 'src/styles.css'), 'utf8')
  assert.equal(css.includes('.clickable-row'), false)
})

test('xlsx 与 cos-nodejs-sdk-v5 归入 devDependencies', () => {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.dependencies.xlsx, undefined)
  assert.equal(pkg.dependencies['cos-nodejs-sdk-v5'], undefined)
  assert.ok(pkg.devDependencies.xlsx)
  assert.ok(pkg.devDependencies['cos-nodejs-sdk-v5'])
})

test('Supabase 配置支持 VITE 环境变量覆盖，并可在 Node 中直接导入', async () => {
  const source = readFileSync(path.join(root, 'src/supabase.js'), 'utf8')
  assert.match(source, /import\.meta\.env\?\.VITE_SUPABASE_URL \|\|/)
  assert.match(source, /import\.meta\.env\?\.VITE_SUPABASE_ANON_KEY \|\|/)

  const mod = await import('../src/supabase.js')
  assert.equal(typeof mod.supabase, 'object')
})
