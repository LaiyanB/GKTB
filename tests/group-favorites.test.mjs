import test from 'node:test'
import assert from 'node:assert/strict'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'
import { indexGroups, snapshotGroup } from '../src/utils/groupFavorites.js'
import { diffFavoriteRows, normalizeFavoritesList, normalizeFavoriteEntry, isSameFavorite,
  writeStoredFavorites, readStoredFavorites } from '../src/utils/favoritesSync.js'
import { auditVolunteerList, volunteerTable, buildVolunteerCsv, buildVolunteerText } from '../src/utils/volunteerAudit.js'

const row = { school: '测试大学', subject: 'physics', batch: '本科批', city: '广州',
  major: '软件工程', year: 2024, major_group: '201', tuition: '6000', min_rank: 11000,
  requirement: '首选物理，再选不限' }
const records = adaptAdmissions([
  row, { ...row, major: '数学', min_rank: 18000, tuition: '5500' },
  { ...row, major_group: '202', major: '外语' },
  { ...row, year: 2023, major_group: '202', min_rank: 23000 },
  { ...row, year: 2023, major: '已停招', min_rank: 16000 },
  { ...row, subject: 'history', requirement: '首选历史，再选不限' }
])
const groups = Array.from(indexGroups(records, 2026).values(), members =>
  normalizeFavoriteEntry(snapshotGroup(members, {
    subject: 'physics', electives: [], targetYear: 2026, rank: 16000, rankToScoreFor: () => () => 600
  })))
const group = groups.find(g => g.subject === 'physics' && g.groupCode === '201')
const follows = normalizeFavoritesList([{ school: row.school }, { school: row.school, major: row.major }])

test('组号、科类分别计数，同组换代表专业不重复，历史排位按当年组号汇总', () => {
  assert.equal(groups.length, 3)
  assert.deepEqual(group.ranks, { 2023: 16000, 2024: 18000 })
  assert.deepEqual(group.majors.map(m => m.name), ['软件工程', '数学'])
  assert.ok(group.predictedRank > 0)
  const another = { ...group, favoriteKey: '', major: '数学' }
  assert.ok(isSameFavorite(group, another))
  const all = normalizeFavoritesList([...follows, ...groups, another])
  assert.equal(all.length, 5)
  assert.equal(auditVolunteerList(all).total, 3)
  assert.equal(auditVolunteerList([group, another]).issues.some(i => i.type === 'duplicate'), true)
})

test('本地、扩展列和旧五列云表往返保留组快照，同校不同组独立同步', () => {
  const storage = new Map()
  writeStoredFavorites({ setItem: storage.set.bind(storage) }, 'a', groups)
  assert.deepEqual(readStoredFavorites({ getItem: storage.get.bind(storage) }, 'a').items, groups)
  for (const useExtendedColumns of [true, false]) {
    const options = { useExtendedColumns }
    const inserted = diffFavoriteRows([], groups, 'a', options).toInsert
    const server = JSON.parse(JSON.stringify(inserted)).map((item, id) => ({ ...item, id }))
    assert.deepEqual(normalizeFavoritesList(server), groups)
    const diff = diffFavoriteRows(server, groups.slice(1), 'a', options)
    assert.deepEqual(diff.toInsert, [])
    assert.deepEqual(diff.toDeleteIds, [0])
    assert.deepEqual(diff.toUpdate.map(item => item.id), [1, 2])
  }
})

test('复制和 CSV 包含完整快照，关注与旧专业不导出，部分缺失可定位', () => {
  const list = [...follows, group]
  assert.deepEqual(volunteerTable(list).missing, [])
  for (const output of [buildVolunteerCsv(list), buildVolunteerText(list)]) {
    for (const value of ['201', '数学', '软件工程', '广州', '首选物理，再选不限', '6000', '5500',
      '2023：16000', '2024：18000', String(group.predictedRank)]) assert.ok(output.includes(value), value)
    assert.equal(output.match(/测试大学/g).length, 1)
  }
  const partial = { ...group, city: '待补充', predictedRank: null,
    majors: [group.majors[0], { ...group.majors[1], tuition: '' }] }
  assert.deepEqual(volunteerTable([group, partial]).missing, ['第 2 志愿：所在城市、2026预测排位、学费'])
})
