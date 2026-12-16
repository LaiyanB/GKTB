import test from 'node:test'
import assert from 'node:assert/strict'
import { loadSchoolAdmissions } from '../src/utils/schoolAdmissions.js'

const school = { school: '暨南大学', subjects: { history: { 2024: {} } } }
const row = {
  id: 1, school: school.school, subject: 'history', year: 2024, batch: '本科批',
  major_group: '（201）', major: '会计学（不招色盲）', requirement: '首选历史，再选不限',
  min_rank: 2466, min_score: 605, plan_count: 0, tuition: '6060元/学年'
}

function client(rows, inspect = () => {}) {
  return {
    from(table) {
      assert.equal(table, 'schools')
      const filters = {}
      let start, end
      return {
        select() { return this },
        eq(key, value) { filters[key] = value; return this },
        order() { return this },
        range(a, b) { start = a; end = b; return this },
        abortSignal(signal) {
          const result = { count: rows.length, data: rows.slice(start, end + 1) }
          inspect({ filters, signal, start, result })
          return result
        }
      }
    }
  }
}

test('按单校、科类和批次分页，保留往年组号、限制和费用，不把组计划当专业计划', async () => {
  const group = { ...row, year: 2025, major: '专业组201', plan_count: 66, tuition: '' }
  const rows = [row, { ...row, id: 2, year: 2023, major_group: '203', plan_count: 7, tuition: '' },
    ...Array.from({ length: 998 }, (_, i) => ({ ...group, id: i + 3 })),
    { ...row, id: 1001, major: '法学' }]
  const pages = []
  const controller = new AbortController()
  const db = client(rows, ({ filters, signal, start }) => {
    assert.deepEqual(filters, { school: school.school, subject: 'history', batch: '本科批' })
    assert.equal(signal, controller.signal)
    pages.push(start)
  })
  const { majors, groupLines } = await loadSchoolAdmissions(db, school, 'history', controller.signal)
  assert.deepEqual(pages, [0, 1000])
  assert.equal(groupLines.length, 1)
  assert.equal(groupLines[0].plan, 66)
  assert.equal(majors.length, 2)
  const accounting = majors.find(m => m.major === '会计学')
  assert.deepEqual(accounting.planCounts, { 2023: 7, 2024: 0 })
  assert.deepEqual(accounting.tuitions, { 2024: row.tuition })
  assert.equal(accounting.detailsByYear[2023].group, '203')
  assert.equal(accounting.detailsByYear[2024].description, row.major)
  assert.equal(accounting.requirementsByYear[2024], row.requirement)
  assert.equal(accounting.ranks[2024], 2466)
})

test('按独立招生单位隔离校区，只有旧年份的专业不参与分档', async () => {
  const base = '哈尔滨工业大学'
  const branch = { base_school: base, school: base + '（深圳）' }
  const physics = { ...row, school: base, subject: 'physics', requirement: '首选物理，再选化学' }
  const db = client([physics, { ...physics, id: 2, raw_school: branch.school, year: 2022 }],
    ({ filters }) => assert.deepEqual(filters, { school: base, subject: 'physics', batch: '本科批' }))
  const { majors } = await loadSchoolAdmissions(db, branch, 'physics')
  assert.equal(majors.length, 1)
  assert.equal(majors[0].isCurrentActive, false)
  assert.deepEqual(majors[0].ranks, { 2022: 2466 })
})

test('成功空集、索引缺年、请求失败与重试互不混淆', async () => {
  assert.deepEqual(await loadSchoolAdmissions(client([]), school, 'physics'), { majors: [], groupLines: [] })
  await assert.rejects(loadSchoolAdmissions(client([]), school, 'history'), /不一致/)
  const broken = client([row], ({ result }) => { result.error = new Error('断网') })
  await assert.rejects(loadSchoolAdmissions(broken, school, 'history'), /断网/)
  const { majors } = await loadSchoolAdmissions(client([row]), school, 'history')
  assert.equal(majors.length, 1)
})
