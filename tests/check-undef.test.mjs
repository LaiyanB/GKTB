import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { findUndeclared, checkProject } from '../scripts/check-undef.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('no-undef：JSX 中引用未声明变量会被检出（含符号名与行列号）', () => {
  const code = `export default function Demo({ name }) {\n  return <div title={name}>{missingValue}</div>\n}\n`
  const problems = findUndeclared(code, 'Demo.jsx')
  assert.deepEqual(problems.map((problem) => problem.name), ['missingValue'])
  assert.equal(problems[0].line, 2)
  assert.equal(problems[0].file, 'Demo.jsx')
})

test('no-undef：JS 中引用未声明变量会被检出', () => {
  const problems = findUndeclared('export function f() { return notDeclared + 1 }\n', 'demo.js')
  assert.deepEqual(problems.map((problem) => problem.name), ['notDeclared'])
})

test('no-undef：正常作用域、解构、导入与浏览器全局不误报', () => {
  const code = `
import { useState } from 'react'

const LIST = [1, 2]

export default function Demo({ items = LIST }) {
  const [count, setCount] = useState(0)
  const label = items.length > 0 ? 'ok' : 'empty'
  const { id: renamed } = { id: 1 }
  return (
    <button onClick={() => setCount(count + 1)}>
      {label} {count} {renamed}
      {typeof window !== 'undefined' ? window.innerWidth : 0}
    </button>
  )
}
`
  assert.deepEqual(findUndeclared(code, 'Demo.jsx'), [])
})

test('no-undef：对象键与成员属性不作为变量引用，计算键仍会被检查', () => {
  const ok = 'const obj = { foo: 1 }; export const x = obj.foo\n'
  assert.deepEqual(findUndeclared(ok, 'demo.js'), [])

  const bad = 'const obj = { [missingKey]: 1 }; export const x = obj.foo\n'
  assert.deepEqual(findUndeclared(bad, 'demo.js').map((problem) => problem.name), ['missingKey'])
})

test('no-undef：函数参数、catch 参数与块级作用域正确绑定', () => {
  const code = `
export function f(value) {
  try { return value }
  catch (error) { return error.message }
}
export function g() { { let blockOnly = 1; return blockOnly } }
`
  assert.deepEqual(findUndeclared(code, 'demo.js'), [])

  const leaked = 'export function g() { { let blockOnly = 1 } return blockOnly }\n'
  assert.deepEqual(findUndeclared(leaked, 'demo.js').map((problem) => problem.name), ['blockOnly'])
})

test('no-undef：CLI 遇到未声明变量时非零退出并输出文件名与符号名', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'check-undef-'))
  try {
    mkdirSync(path.join(root, 'src'), { recursive: true })
    writeFileSync(path.join(root, 'src', 'Bad.jsx'), 'export default function Bad() { return <div>{oops}</div> }\n')
    const result = spawnSync(process.execPath, ['scripts/check-undef.mjs', root], {
      cwd: repoRoot,
      encoding: 'utf8'
    })
    assert.notEqual(result.status, 0)
    assert.match(result.stdout, /src[\\/]Bad\.jsx/)
    assert.match(result.stdout, /oops/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('no-undef：仓库当前 src 通过检查', () => {
  assert.deepEqual(checkProject(repoRoot).problems, [])
})
