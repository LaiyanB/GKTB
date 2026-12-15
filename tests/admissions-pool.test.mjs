import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isUndergraduateMajor, loadAdmissions } from '../src/utils/admissionsPool.js'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'
import { matchesElectives } from '../src/utils/electives.js'

const rows = JSON.parse(readFileSync('data/normalized/admissions.json')).records
const sql = readFileSync('scripts/import-2025.sql', 'utf8')
// 保留真实的占位专业、批次和跨行脏文本。模拟追加导入时重新分配主键。
const groups = Array.from(sql.matchAll(/^\((\d+),2025,'(physics|history)','([^']*)','[^']*','([^']*)','([^']*)'.*?,'([^']*)','普通类','([^']*)'/gms),
  ([, id, subject, school, major_group, major, batch, requirement]) =>
    ({ id: 100000 + Number(id), year: 2025, subject, school, major_group, major, batch, requirement, min_rank: 1 }))

function client(records, modify = () => {}) {
  let start, end
  return {
    from(table) { assert.equal(table, 'schools'); return this },
    select(_, options) { assert.equal(options.count, 'exact'); return this },
    order(key, options) { assert.equal(key, 'id'); assert.ok(options.ascending); return this },
    range(a, b) { start = a; end = b; return this },
    abortSignal() {
      const result = { data: records.slice(start, end + 1), count: records.length }
      modify(result, start)
      return result
    }
  }
}

test('全量分页与真实 2025 SQL 混入后，两个科类的专业池和资格保持一致', async () => {
  assert.equal(rows.length, 68014)
  assert.equal(groups.length, 7565)
  assert.ok(groups.every(row => !isUndergraduateMajor(row)))
  const dirty = [...rows, ...groups]
  const loaded = await loadAdmissions(client(dirty))
  assert.equal(loaded.length, 67999)
  assert.deepEqual(loaded, await loadAdmissions(client(rows)))
  const clean = adaptAdmissions(loaded)
  assert.deepEqual(adaptAdmissions(dirty), clean)
  const active = clean.filter(r => r.isCurrentActive)
  assert.equal(active.filter(r => r.batch === '本科批').length, 18099)
  assert.ok(active.filter(r => r.batch === '本科批').every(r => r.latestYear === 2024))
  assert.equal(active.filter(r => r.batch === '本科提前批').length, 1239)
  assert.ok(active.filter(r => r.batch === '本科提前批').every(r => r.latestYear === 2022))
  assert.ok(active.every(r => r.batch === '本科批' || r.batch === '本科提前批'))
  const chemistry = active.filter(r => r.requirement === '首选物理，再选化学')
  assert.ok(chemistry.length > 8000)
  assert.ok(chemistry.every(r => !matchesElectives(r.requirement, ['生物', '地理'])))
})

test('拒绝截断、失败、计数漂移、重复页和表面完整的旧年份', async () => {
  for (const modify of [
    r => { r.count = null },
    r => { r.data.pop() },
    r => { r.error = new Error('page failed') },
    r => { r.count++ },
    r => { r.data[0] = rows[0] }
  ]) {
    await assert.rejects(loadAdmissions(client(rows, (r, start) => { if (start === 1000) modify(r) })))
  }
  await assert.rejects(loadAdmissions(client(rows.slice(0, 1000))), /不完整/)
  await assert.rejects(loadAdmissions(client(rows.slice(0, -1))), /不完整/)
  await assert.rejects(loadAdmissions(client(groups)), /不完整/)
  assert.deepEqual(await loadAdmissions(client([])), [])
})

test('独立过滤批次、显式组级标记、空专业与错误选科', () => {
  const anchor = rows[0]
  assert.equal(isUndergraduateMajor({ ...anchor, batch: '本科提前批' }), true)
  for (const patch of [
    { batch: '专科批' }, { batch: '' },
    { record_level: 'group' }, { major: ' ' }, { major: '专业组A01' },
    { requirement: '' }, { requirement: '首选历史，再选不限' }
  ]) assert.equal(isUndergraduateMajor({ ...anchor, ...patch }), false)
})
