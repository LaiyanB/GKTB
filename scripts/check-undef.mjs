/**
 * no-undef 静态检查（零新增依赖）
 *
 * 扫描 src/**\/*.{js,jsx}，基于 AST 作用域分析找出「引用了但未声明」的标识符，
 * 例如漏掉的 prop 解构、拼错的变量名。JSX 由项目自带的 vite（Oxc parser）解析，
 * 纯 JS 由项目已有的 acorn 解析。
 *
 * 用法：
 *   node scripts/check-undef.mjs            # 检查整个 src 目录
 *   node scripts/check-undef.mjs [rootDir]  # 指定项目根目录
 *
 * 发现未声明变量时输出 `文件:行:列 符号名` 并以非零状态退出。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { parse as parseJavaScript } from 'acorn'
import { parseSync as parseWithOxc } from 'vite'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_ROOT = path.resolve(HERE, '..')

// ECMAScript 内建全局对象（浏览器与 Node 通用）
const ES_GLOBALS = [
  'AggregateError', 'Array', 'ArrayBuffer', 'Atomics', 'BigInt', 'BigInt64Array', 'BigUint64Array',
  'Boolean', 'DataView', 'Date', 'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent',
  'Error', 'escape', 'eval', 'EvalError', 'FinalizationRegistry', 'Float32Array', 'Float64Array',
  'Float16Array', 'Function', 'Infinity', 'Int8Array', 'Int16Array', 'Int32Array', 'Intl', 'isFinite',
  'isNaN', 'JSON', 'Map', 'Math', 'NaN', 'Number', 'Object', 'parseFloat', 'parseInt', 'Promise',
  'Proxy', 'RangeError', 'ReferenceError', 'Reflect', 'RegExp', 'Set', 'SharedArrayBuffer', 'String',
  'Symbol', 'SyntaxError', 'TypeError', 'Uint8Array', 'Uint8ClampedArray', 'Uint16Array',
  'Uint32Array', 'undefined', 'unescape', 'URIError', 'WeakMap', 'WeakRef', 'WeakSet', 'WebAssembly',
  'globalThis'
]

// 浏览器环境全局（组件代码在浏览器中运行）
const BROWSER_GLOBALS = [
  'window', 'document', 'navigator', 'location', 'history', 'screen', 'localStorage', 'sessionStorage',
  'indexedDB', 'caches', 'console', 'alert', 'confirm', 'prompt', 'print', 'open', 'close', 'name',
  'status', 'devicePixelRatio', 'innerWidth', 'innerHeight', 'outerWidth', 'outerHeight',
  'scrollX', 'scrollY', 'scrollTo', 'scrollBy', 'getComputedStyle', 'matchMedia', 'requestAnimationFrame',
  'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setTimeout', 'clearTimeout',
  'setInterval', 'clearInterval', 'queueMicrotask', 'structuredClone', 'atob', 'btoa', 'fetch',
  'XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker', 'MessageChannel',
  'MessagePort', 'BroadcastChannel', 'AbortController', 'AbortSignal', 'Blob', 'File', 'FileList',
  'FileReader', 'FormData', 'Headers', 'Request', 'Response', 'URL', 'URLSearchParams', 'URLPattern',
  'TextEncoder', 'TextDecoder', 'TextEncoderStream', 'TextDecoderStream', 'ReadableStream',
  'WritableStream', 'TransformStream', 'CompressionStream', 'DecompressionStream', 'crypto',
  'Crypto', 'SubtleCrypto', 'performance', 'PerformanceObserver', 'Event', 'CustomEvent', 'EventTarget',
  'MutationObserver', 'IntersectionObserver', 'ResizeObserver', 'DOMException', 'DOMParser',
  'XMLSerializer', 'Node', 'NodeList', 'NodeFilter', 'Element', 'HTMLElement', 'HTMLInputElement',
  'HTMLTextAreaElement', 'HTMLButtonElement', 'HTMLFormElement', 'HTMLAnchorElement', 'Image', 'Audio',
  'Option', 'History', 'Location', 'Navigator', 'Screen', 'Storage', 'Window', 'Document'
]

export const GLOBAL_NAMES = new Set([...ES_GLOBALS, ...BROWSER_GLOBALS])

class Scope {
  constructor(parent = null) {
    this.parent = parent
    this.names = new Set()
  }

  add(name) {
    if (name) this.names.add(name)
  }

  has(name) {
    let scope = this
    while (scope) {
      if (scope.names.has(name)) return true
      scope = scope.parent
    }
    return false
  }
}

function addPatternNames(pattern, scope) {
  if (!pattern) return
  switch (pattern.type) {
    case 'Identifier':
      scope.add(pattern.name)
      break
    case 'ObjectPattern':
      for (const prop of pattern.properties) {
        if (prop.type === 'RestElement') addPatternNames(prop.argument, scope)
        else addPatternNames(prop.value, scope)
      }
      break
    case 'ArrayPattern':
      for (const element of pattern.elements) addPatternNames(element, scope)
      break
    case 'RestElement':
      addPatternNames(pattern.argument, scope)
      break
    case 'AssignmentPattern':
      addPatternNames(pattern.left, scope)
      break
    default:
      break
  }
}

// 收集函数体内所有 var 声明（不进入嵌套函数），提升到函数作用域
function collectVarNames(node, scope) {
  if (!node) return
  if (Array.isArray(node)) {
    for (const child of node) collectVarNames(child, scope)
    return
  }
  if (typeof node !== 'object' || typeof node.type !== 'string') return
  if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
    return
  }
  if (node.type === 'VariableDeclaration' && node.kind === 'var') {
    for (const declarator of node.declarations) addPatternNames(declarator.id, scope)
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'type' || key === 'start' || key === 'end' || key === 'loc' || key === 'range' || key === 'parent') continue
    if (value && typeof value === 'object') collectVarNames(value, scope)
  }
}

// 预先声明一个语句块里的词法声明（let/const/class/function/import）
function predeclareStatements(statements, scope) {
  for (const statement of statements) {
    if (!statement) continue
    let node = statement
    if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration') {
      node = node.declaration
      if (!node) continue
    }
    if (node.type === 'VariableDeclaration' && node.kind !== 'var') {
      for (const declarator of node.declarations) addPatternNames(declarator.id, scope)
    } else if ((node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') && node.id) {
      scope.add(node.id.name)
    } else if (node.type === 'ImportDeclaration') {
      for (const specifier of node.specifiers) {
        if (specifier.local && specifier.local.name) scope.add(specifier.local.name)
      }
    }
  }
}

// 遍历 declaration pattern 内部可能出现的表达式（默认值 / 计算属性）
function walkPatternExpressions(pattern, scope, state) {
  if (!pattern) return
  switch (pattern.type) {
    case 'AssignmentPattern':
      walk(pattern.right, scope, state)
      walkPatternExpressions(pattern.left, scope, state)
      break
    case 'ObjectPattern':
      for (const prop of pattern.properties) {
        if (prop.type === 'RestElement') {
          walkPatternExpressions(prop.argument, scope, state)
        } else {
          if (prop.computed) walk(prop.key, scope, state)
          walkPatternExpressions(prop.value, scope, state)
        }
      }
      break
    case 'ArrayPattern':
      for (const element of pattern.elements) walkPatternExpressions(element, scope, state)
      break
    case 'RestElement':
      walkPatternExpressions(pattern.argument, scope, state)
      break
    default:
      break
  }
}

function walkJSXName(name, scope, state) {
  if (!name) return
  if (name.type === 'JSXIdentifier') {
    // 小写开头是原生标签（div/span），不是变量引用；大写开头是组件引用
    if (/^[A-Z]/.test(name.name)) checkReference(name, name.name, scope, state)
    return
  }
  if (name.type === 'JSXMemberExpression') {
    walkJSXName(name.object, scope, state)
    return
  }
  // JSXNamespacedName 之类直接忽略
}

function walkFunction(node, outerScope, state) {
  const fnScope = new Scope(outerScope)
  if (node.type === 'FunctionExpression' && node.id) fnScope.add(node.id.name)
  if (node.type !== 'ArrowFunctionExpression') fnScope.add('arguments')
  for (const param of node.params) addPatternNames(param, fnScope)
  for (const param of node.params) walkPatternExpressions(param, fnScope, state)
  collectVarNames(node.body, fnScope)
  if (node.body && node.body.type === 'BlockStatement') {
    predeclareStatements(node.body.body, fnScope)
    for (const statement of node.body.body) walk(statement, fnScope, state)
  } else if (node.body) {
    walk(node.body, fnScope, state)
  }
}

function checkReference(node, name, scope, state) {
  if (scope.has(name) || GLOBAL_NAMES.has(name)) return
  state.problems.push({
    file: state.filename,
    name,
    line: state.lineAt(node.start),
    column: state.columnAt(node.start) + 1,
    index: node.start
  })
}

function walk(node, scope, state) {
  if (!node) return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, scope, state)
    return
  }
  if (typeof node !== 'object' || typeof node.type !== 'string') return

  switch (node.type) {
    case 'Identifier':
      checkReference(node, node.name, scope, state)
      return
    case 'Program': {
      collectVarNames(node.body, scope)
      predeclareStatements(node.body, scope)
      for (const statement of node.body) walk(statement, scope, state)
      return
    }
    case 'BlockStatement': {
      const blockScope = new Scope(scope)
      predeclareStatements(node.body, blockScope)
      for (const statement of node.body) walk(statement, blockScope, state)
      return
    }
    case 'FunctionDeclaration':
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      walkFunction(node, scope, state)
      return
    case 'ClassDeclaration':
    case 'ClassExpression': {
      if (node.superClass) walk(node.superClass, scope, state)
      const classScope = new Scope(scope)
      if (node.id) classScope.add(node.id.name)
      walk(node.body, classScope, state)
      return
    }
    case 'VariableDeclaration': {
      for (const declarator of node.declarations) {
        walkPatternExpressions(declarator.id, scope, state)
        if (declarator.init) walk(declarator.init, scope, state)
      }
      return
    }
    case 'ForStatement': {
      let loopScope = scope
      if (node.init && node.init.type === 'VariableDeclaration' && node.init.kind !== 'var') {
        loopScope = new Scope(scope)
        for (const declarator of node.init.declarations) addPatternNames(declarator.id, loopScope)
      }
      walk(node.init, loopScope, state)
      walk(node.test, loopScope, state)
      walk(node.update, loopScope, state)
      walk(node.body, loopScope, state)
      return
    }
    case 'ForInStatement':
    case 'ForOfStatement': {
      let loopScope = scope
      if (node.left && node.left.type === 'VariableDeclaration' && node.left.kind !== 'var') {
        loopScope = new Scope(scope)
        for (const declarator of node.left.declarations) addPatternNames(declarator.id, loopScope)
      }
      walk(node.left, loopScope, state)
      walk(node.right, loopScope, state)
      walk(node.body, loopScope, state)
      return
    }
    case 'CatchClause': {
      const catchScope = new Scope(scope)
      if (node.param) addPatternNames(node.param, catchScope)
      if (node.param) walkPatternExpressions(node.param, catchScope, state)
      walk(node.body, catchScope, state)
      return
    }
    case 'SwitchStatement': {
      walk(node.discriminant, scope, state)
      const switchScope = new Scope(scope)
      for (const switchCase of node.cases) predeclareStatements(switchCase.consequent, switchScope)
      for (const switchCase of node.cases) {
        walk(switchCase.test, switchScope, state)
        for (const statement of switchCase.consequent) walk(statement, switchScope, state)
      }
      return
    }
    case 'MemberExpression': {
      walk(node.object, scope, state)
      if (node.computed) walk(node.property, scope, state)
      return
    }
    case 'Property': {
      if (node.computed) walk(node.key, scope, state)
      walk(node.value, scope, state)
      return
    }
    case 'PropertyDefinition': {
      if (node.computed) walk(node.key, scope, state)
      walk(node.value, scope, state)
      return
    }
    case 'MethodDefinition': {
      if (node.computed) walk(node.key, scope, state)
      walk(node.value, scope, state)
      return
    }
    case 'LabeledStatement':
      walk(node.body, scope, state)
      return
    case 'BreakStatement':
    case 'ContinueStatement':
    case 'MetaProperty':
    case 'ImportDeclaration':
    case 'ExportAllDeclaration':
    case 'PrivateIdentifier':
    case 'ThisExpression':
    case 'Super':
    case 'Literal':
    case 'TemplateElement':
    case 'JSXText':
    case 'JSXEmptyExpression':
      return
    case 'ExportNamedDeclaration': {
      if (node.declaration) {
        walk(node.declaration, scope, state)
      } else if (!node.source) {
        for (const specifier of node.specifiers) {
          if (specifier.local && specifier.local.type === 'Identifier') {
            checkReference(specifier.local, specifier.local.name, scope, state)
          }
        }
      }
      return
    }
    case 'ExportDefaultDeclaration': {
      if (node.declaration) walk(node.declaration, scope, state)
      return
    }
    case 'JSXElement': {
      walkJSXName(node.openingElement.name, scope, state)
      for (const attribute of node.openingElement.attributes) walk(attribute, scope, state)
      for (const child of node.children) walk(child, scope, state)
      return
    }
    case 'JSXFragment': {
      for (const child of node.children) walk(child, scope, state)
      return
    }
    case 'JSXExpressionContainer':
      walk(node.expression, scope, state)
      return
    case 'JSXSpreadAttribute':
      walk(node.argument, scope, state)
      return
    case 'JSXAttribute':
      if (node.value) walk(node.value, scope, state)
      return
    case 'JSXOpeningElement':
    case 'JSXClosingElement':
      return
    default: {
      for (const [key, value] of Object.entries(node)) {
        if (key === 'type' || key === 'start' || key === 'end' || key === 'loc' || key === 'range' || key === 'parent') continue
        if (value && typeof value === 'object') walk(value, scope, state)
      }
    }
  }
}

export function findUndeclared(code, filename = 'inline.jsx') {
  let program
  if (filename.endsWith('.jsx')) {
    const parsed = parseWithOxc(filename, code)
    if (parsed.errors && parsed.errors.length > 0) {
      throw new Error(`parse error in ${filename}: ${parsed.errors[0].message ?? parsed.errors[0]}`)
    }
    program = parsed.program
  } else {
    program = parseJavaScript(code, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true })
  }

  const lineStarts = [0]
  for (let index = 0; index < code.length; index++) {
    if (code.charCodeAt(index) === 10) lineStarts.push(index + 1)
  }
  const lineAt = (index) => {
    let low = 0
    let high = lineStarts.length - 1
    while (low < high) {
      const middle = (low + high + 1) >> 1
      if (lineStarts[middle] <= index) low = middle
      else high = middle - 1
    }
    return low + 1
  }
  const columnAt = (index) => index - lineStarts[lineAt(index) - 1]

  const state = { filename, problems: [], lineAt, columnAt }
  const rootScope = new Scope(null)
  walk(program, rootScope, state)
  return state.problems
}

export function listSourceFiles(rootDir = DEFAULT_ROOT) {
  const srcDir = path.join(rootDir, 'src')
  const files = []
  const visit = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry)
      const info = statSync(full)
      if (info.isDirectory()) visit(full)
      else if (/\.(js|jsx)$/.test(entry)) files.push(full)
    }
  }
  visit(srcDir)
  return files.sort()
}

export function checkProject(rootDir = DEFAULT_ROOT) {
  const files = listSourceFiles(rootDir)
  const problems = []
  for (const file of files) {
    const code = readFileSync(file, 'utf8')
    const relative = path.relative(rootDir, file).split(path.sep).join('/')
    for (const problem of findUndeclared(code, relative)) problems.push({ ...problem, file: relative })
  }
  return { fileCount: files.length, problems }
}

function main() {
  const rootDir = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_ROOT
  const { fileCount, problems } = checkProject(rootDir)
  if (problems.length === 0) {
    console.log(`no-undef check passed: ${fileCount} files scanned, 0 problems`)
    return
  }
  for (const problem of problems) {
    console.log(`${problem.file}:${problem.line}:${problem.column}  '${problem.name}' is not defined  no-undef`)
  }
  console.log(`\nno-undef check failed: ${problems.length} problem(s) in ${fileCount} files`)
  process.exitCode = 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
