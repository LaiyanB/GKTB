import { gzipSync } from 'node:zlib'
import { isUndergraduateMajor, validateCoverage } from '../src/utils/admissionsPool.js'
import { adaptAdmissions } from '../src/utils/adaptAdmissions.js'

// 在发布前拒绝缺年、缺科类或重复导入，浏览器只接收已关联的跨年专业记录。
export function prepareAdmissions(rows) {
  const majors = rows.filter(isUndergraduateMajor)
  validateCoverage(majors)
  const records = adaptAdmissions(majors)
  return gzipSync(JSON.stringify({ version: 1, total: records.length, records }))
}
