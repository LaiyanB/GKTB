import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isUndergraduateMajor, validateCoverage } from '../src/utils/admissionsPool.js'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'
import { prepareAdmissions, prepareSubjectSnapshots } from '../build/prepare-admissions.mjs'
import { loadAdmissions } from '../src/utils/loadAdmissions.js'
import { matchesElectives } from '../src/utils/electives.js'
import { resolveTuition } from '../src/utils/tuition.js'

const rows = JSON.parse(readFileSync('data/normalized/admissions.json')).records
const sql = readFileSync('scripts/import-2025.sql', 'utf8')
// 保留真实的占位专业、批次和跨行脏文本。模拟追加导入时重新分配主键。
const groups = Array.from(sql.matchAll(/^\((\d+),2025,'(physics|history)','([^']*)','[^']*','([^']*)','([^']*)'.*?,'([^']*)','普通类','([^']*)'/gms),
  ([, id, subject, school, major_group, major, batch, requirement]) =>
    ({ id: 100000 + Number(id), year: 2025, subject, school, major_group, major, batch, requirement, min_rank: 1 }))

test('混入真实 2025 SQL 后，两个科类的专业池和资格保持一致', async t => {
  assert.equal(rows.length, 68014)
  assert.equal(groups.length, 7565)
  assert.ok(groups.every(row => !isUndergraduateMajor(row)))
  const dirty = [...rows, ...groups]
  const loaded = dirty.filter(isUndergraduateMajor)
  assert.equal(loaded.length, 67999)
  assert.deepEqual(loaded, rows.filter(isUndergraduateMajor))
  const snapshot = prepareAdmissions(dirty)
  assert.ok(snapshot.length < 2500000, '快照超过 2.5 MB，请复查传输体积')
  t.mock.method(globalThis, 'fetch', async () => new Response(snapshot))
  const clean = await loadAdmissions('/admissions.bin')
  assert.deepEqual(clean, adaptAdmissions(rows))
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

test('生成前拒绝截断、空库、重复编号、缺失科类和年份漂移', () => {
  const majors = rows.filter(isUndergraduateMajor)
  assert.throws(() => validateCoverage([]), /不完整/)
  assert.throws(() => validateCoverage(majors.slice(1)), /physics 2021/)
  assert.throws(() => validateCoverage(majors.filter(r => r.subject !== 'history')), /history/)
  assert.throws(() => validateCoverage([majors[1], ...majors.slice(1)]), /重复/)
  assert.throws(() => validateCoverage([{ ...majors[0], year: 2025 }]), /超出/)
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

test('按科类拆包后的紧凑快照体积大幅缩减，且与全量有效记录业务字段完全一致', async t => {
  const snapshots = prepareSubjectSnapshots(rows)
  assert.ok(snapshots.physics.length < 400000, `物理快照过大：${snapshots.physics.length} bytes`)
  assert.ok(snapshots.history.length < 200000, `历史快照过大：${snapshots.history.length} bytes`)

  const expectedActive = adaptAdmissions(rows).filter(r => r.isCurrentActive !== false)
  for (const subject of ['physics', 'history']) {
    const mock = t.mock.method(globalThis, 'fetch', async () => new Response(snapshots[subject]))
    const decoded = await loadAdmissions(`/admissions-${subject}.bin`, undefined, false, {
      expectedSubject: subject
    })
    mock.mock.restore()

    const expected = expectedActive.filter(r => r.subject === subject)
    assert.equal(decoded.length, expected.length)

    for (let i = 0; i < expected.length; i++) {
      const a = decoded[i]
      const b = expected[i]
      for (const key of [
        'subject', 'school', 'displaySchool', 'branchCampus', 'campus',
        'batch', 'round', 'group', 'groupCode', 'majorCode', 'major',
        'specialProgram', 'direction', 'province', 'city', 'type',
        'coop', 'is985', 'is211', 'isDoubleFirstClass', 'requirement',
        'latestYear', 'isCurrentActive'
      ]) {
        assert.equal(a[key], b[key], `${subject}[${i}].${key} 不一致`)
      }
      assert.deepEqual(a.ranks, b.ranks)
      assert.deepEqual(a.groupRanks, b.groupRanks)
      assert.deepEqual(resolveTuition(a), resolveTuition(b))
      assert.equal(a.tuitions?.[a.latestYear] || '', b.tuitions?.[b.latestYear] || '')
    }
  }

  // 科类不匹配时拒绝加载，避免串科展示
  t.mock.method(globalThis, 'fetch', async () => new Response(snapshots.physics))
  await assert.rejects(
    loadAdmissions('/admissions-physics.bin', undefined, false, { expectedSubject: 'history' }),
    /版本不符或内容不完整/
  )
})
