import { DEFAULT_TARGET_YEAR } from './predict.js'

export const MAX_VOLUNTEERS = 45
const MIN_TIERED_GROUPS = 5

export const STRATEGY_PROFILES = {
  balanced: {
    key: 'balanced',
    label: '稳健',
    shortRatio: '2:5:3',
    description: '冲 20% / 稳 50% / 保 30%',
    targetRatios: { chong: 0.2, wen: 0.5, bao: 0.3 },
    maxChongRatio: 0.35,
    minBaoRatio: 0.2
  },
  aggressive: {
    key: 'aggressive',
    label: '进取',
    shortRatio: '3.5:4.5:2',
    description: '冲 35% / 稳 45% / 保 20%',
    targetRatios: { chong: 0.35, wen: 0.45, bao: 0.2 },
    maxChongRatio: 0.45,
    minBaoRatio: 0.15
  }
}

const TIER_ORDER = { '冲': 0, '稳': 1, '保': 2 }

function cleanStr(val) {
  return String(val ?? '').trim()
}

function normalizeGroupCode(rawGroup) {
  return cleanStr(rawGroup)
    .replace(/[（()）\s]/g, '')
    .replace(/专业组$|组$/g, '')
}

export function getLatestYearAndRank(item) {
  if (!item || !item.ranks || typeof item.ranks !== 'object') {
    return { year: null, rank: null }
  }
  const years = Array.isArray(item.dataYears) && item.dataYears.length > 0
    ? item.dataYears.map(Number).filter((y) => Number.isFinite(y)).sort((a, b) => b - a)
    : Object.keys(item.ranks).map(Number).filter((y) => Number.isFinite(y)).sort((a, b) => b - a)

  for (const year of years) {
    const val = Number(item.ranks[year])
    if (Number.isFinite(val) && val > 0) {
      return { year, rank: val }
    }
  }
  return { year: years[0] ?? null, rank: null }
}

function getVolunteerIdentityKey(item) {
  const school = cleanStr(item?.displaySchool || item?.school)
  const subject = cleanStr(item?.subject)
  const groupCode = normalizeGroupCode(item?.groupCode || item?.group)
  return [school, subject, item?.batch, item?.round, item?.targetYear, groupCode || item?.major].join('::')
}

function formatVolunteerLabel(item) {
  const school = cleanStr(item?.displaySchool || item?.school) || '未命名院校'
  const group = cleanStr(item?.group)
  const major = cleanStr(item?.major)
  const detail = group && major ? `${group}组·${major}` : (major || group || '')
  return detail ? `${school}（${detail}）` : school
}

function isValidRank(value) {
  return (typeof value === 'number' || typeof value === 'string') &&
    /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)) && Number(value) > 0
}

function hasGroup(item) {
  const group = normalizeGroupCode(item?.groupCode || item?.group)
  return item?.kind !== 'school' && Boolean(group) && !/^[-—–]+$/.test(group)
}

/**
 * 对志愿清单执行梯度健康体检
 * @param {Array} favorites
 * @param {'balanced'|'aggressive'} [strategy='balanced']
 * @param {number|null} candidateRank 当前考生位次，不能从收藏时的档位推断
 */
export function auditVolunteerList(favorites, strategy = 'balanced', candidateRank) {
  const items = Array.isArray(favorites) ? favorites : []
  const profile = STRATEGY_PROFILES[strategy] || STRATEGY_PROFILES.balanced
  const hasRank = isValidRank(candidateRank)
  let total = 0
  const counts = { chong: 0, wen: 0, bao: 0, other: 0 }
  let schoolCount = 0
  let missingGroup = 0
  let missingPrediction = 0
  const entries = items.map(item => {
    if (item?.kind === 'school') {
      schoolCount += 1
      return { ...item, slot: null, level: null }
    }
    if (!hasGroup(item)) {
      missingGroup += 1
      return { ...item, slot: null, level: null }
    }
    const hasPrediction = isValidRank(item.predictedRank) && Number(item.predictedRank) < 999999
    if (!hasPrediction) missingPrediction += 1
    const level = hasRank && hasPrediction ? item.level : null
    if (level === '冲') counts.chong += 1
    else if (level === '稳') counts.wen += 1
    else if (level === '保') counts.bao += 1
    else counts.other += 1
    return { ...item, slot: ++total, level }
  })
  const list = entries.filter(entry => entry.slot !== null)
  const missingTier = hasRank ? counts.other - missingPrediction : 0
  const tieredCount = total - counts.other
  const reasons = []
  if (!hasRank) reasons.push('请填写有效的考生位次')
  if (schoolCount) reasons.push(`${schoolCount} 条院校收藏尚未选择专业组`)
  if (missingGroup) reasons.push(`${missingGroup} 条记录缺少专业组信息`)
  if (missingPrediction) reasons.push(`${missingPrediction} 个专业组缺少有效预测位次`)
  if (missingTier) reasons.push(`${missingTier} 个专业组没有冲、稳、保分档`)
  if (tieredCount < MIN_TIERED_GROUPS) reasons.push(`梯度体检至少需要 ${MIN_TIERED_GROUPS} 个可分档专业组`)
  const canAssess = reasons.length === 0

  const ratios = {
    chong: total > 0 ? counts.chong / total : 0,
    wen: total > 0 ? counts.wen / total : 0,
    bao: total > 0 ? counts.bao / total : 0,
    other: total > 0 ? counts.other / total : 0
  }

  const issues = []

  // 1. 超上限（高危）
  if (total > MAX_VOLUNTEERS) {
    issues.push({
      id: 'over-limit',
      type: 'over-limit',
      severity: 'danger',
      message: `已选 ${total} 个志愿，超出广东本科批 ${MAX_VOLUNTEERS} 志愿上限（第 ${MAX_VOLUNTEERS + 1} 个起超额）`
    })
  }

  // 2. 过度激进红线（无论稳健还是进取都必须预警）与策略偏差提醒
  if (canAssess) {
    const hitsRedline = ratios.chong > 0.5 || counts.bao < 2 || ratios.bao < 0.15
    if (hitsRedline) {
      issues.push({
        id: 'too-aggressive',
        type: 'too-aggressive',
        severity: 'danger',
        isRedline: true,
        message: '当前策略过于激进（冲刺过多或保底不足），滑档风险极高，建议至少补足保底志愿'
      })
    } else if (ratios.chong > profile.maxChongRatio) {
      const targetPct = Math.round(profile.targetRatios.chong * 100)
      const actualPct = Math.round(ratios.chong * 100)
      issues.push({
        id: 'too-aggressive',
        type: 'too-aggressive',
        severity: 'warn',
        isRedline: false,
        message: `${profile.label}模式下冲刺占比偏高（当前 ${actualPct}%，建议约 ${targetPct}%），可适当补充稳妥或保底志愿`
      })
    } else if (ratios.bao < profile.minBaoRatio) {
      const targetPct = Math.round(profile.targetRatios.bao * 100)
      const actualPct = Math.round(ratios.bao * 100)
      issues.push({
        id: 'too-aggressive',
        type: 'too-aggressive',
        severity: 'warn',
        isRedline: false,
        message: `${profile.label}模式下保底占比偏低（当前 ${actualPct}%，建议约 ${targetPct}%），建议适当充实保底志愿`
      })
    }
  }

  // 3. 顺序倒挂（档位倒挂 & 同档内预测位次显著倒挂）
  const invertedPairs = []
  for (let i = 0; canAssess && i < list.length - 1; i += 1) {
    const prev = list[i]
    const curr = list[i + 1]
    const prevTier = TIER_ORDER[prev?.level]
    const currTier = TIER_ORDER[curr?.level]

    if (prevTier !== undefined && currTier !== undefined) {
      if (prevTier > currTier) {
        invertedPairs.push([i + 1, i + 2])
        continue
      }
      if (prevTier === currTier) {
        const prevRank = Number(prev?.predictedRank)
        const currRank = Number(curr?.predictedRank)
        if (Number.isFinite(prevRank) && prevRank > 0 && Number.isFinite(currRank) && currRank > 0) {
          const tolerance = Math.max(200, Math.round(prevRank * 0.05))
          if (prevRank - currRank > tolerance) {
            invertedPairs.push([i + 1, i + 2])
          }
        }
      }
    }
  }

  if (invertedPairs.length > 0) {
    const pairText = invertedPairs
      .slice(0, 2)
      .map(([a, b]) => `第 ${a} 与第 ${b}`)
      .join('、')
    const suffix = invertedPairs.length > 2 ? ` 等 ${invertedPairs.length} 处` : ''
    issues.push({
      id: 'inverted-order',
      type: 'inverted-order',
      severity: 'warn',
      fixable: true,
      pairs: invertedPairs,
      message: `${pairText} 志愿${suffix}顺序倒挂，可能浪费分数`
    })
  }

  // 4. 重复志愿（同一招生单位、科类与专业组）
  const seen = new Map()
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i]
    const key = getVolunteerIdentityKey(item)
    if (!key.replace(/::/g, '')) continue
    const group = seen.get(key)
    if (group) {
      group.indices.push(i + 1)
    } else {
      seen.set(key, { label: formatVolunteerLabel(item), indices: [i + 1] })
    }
  }

  const duplicates = Array.from(seen.values()).filter((g) => g.indices.length > 1)
  if (duplicates.length > 0) {
    const dupText = duplicates
      .slice(0, 2)
      .map((d) => `${d.label}（第 ${d.indices.join('、')} 志愿）`)
      .join('；')
    const suffix = duplicates.length > 2 ? ` 等 ${duplicates.length} 组` : ''
    issues.push({
      id: 'duplicate',
      type: 'duplicate',
      severity: 'warn',
      duplicates,
      message: `存在重复志愿：${dupText}${suffix}`
    })
  }

  return {
    strategy: profile.key,
    profile,
    entries,
    schoolCount,
    tieredCount,
    canAssess,
    reasons,
    total,
    maxVolunteers: MAX_VOLUNTEERS,
    counts,
    ratios,
    issues,
    healthy: canAssess && issues.length === 0
  }
}

function escapeCsvCell(value) {
  const str = String(value ?? '')
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function volunteerRows(items) {
  return Array.isArray(items) ? items.filter(i => i && (i.kind === 'group' || (!i.kind && (i.groupCode || i.group)))) : []
}

function field(value) {
  const text = cleanStr(value)
  return /^(待补充|未标注专业组|未分档|—|-)$/.test(text) ? '' : text
}

function rankText(value) {
  return Number.isSafeInteger(Number(value)) && Number(value) > 0 ? String(value) : ''
}

// 组内有多种学费或要求时，按专业顺序逐项标明，不能用一个专业的值代表整组。
function memberField(item, key) {
  if (!item.majors?.length) return field(item[key])
  const values = item.majors.map(m => field(m[key]))
  if (new Set(values).size === 1) return values[0]
  return values.map((value, i) => `${item.majors[i].name}：${value || '待核实'}`).join('；')
}

export function volunteerTable(favorites, targetYear = DEFAULT_TARGET_YEAR) {
  const headers = ['志愿序号', '梯度', '院校名称', '专业组', '专业名称', '所在城市', '往年最低排位', `${targetYear}预测排位`, '选科要求', '学费', '历年最低排位']
  const missing = []
  const rows = volunteerRows(favorites).map((item, i) => {
    const years = [...new Set([...Object.keys(item.ranks || {}), ...(item.dataYears || []).map(String)])].sort().reverse()
    const history = years.map(y => `${y}：${rankText(item.ranks?.[y]) || '待核实'}`).join('；')
    const row = [
      i + 1, field(item.level), field(item.displaySchool || item.school), field(item.groupCode || item.group),
      field(item.major), field(item.city), rankText(getLatestYearAndRank(item).rank),
      item.targetYear && Number(item.targetYear) !== Number(targetYear) ? '' : rankText(item.predictedRank),
      memberField(item, 'requirement'), memberField(item, 'tuition'), history
    ]
    const absent = headers.filter((_, j) => !row[j] || /待核实|待补充/.test(row[j]))
    if (absent.length) missing.push(`第 ${i + 1} 志愿：${absent.join('、')}`)
    return row
  })
  return { headers, rows, missing }
}

export function buildVolunteerCsv(favorites, targetYear) {
  const { headers, rows } = volunteerTable(favorites, targetYear)
  return '\uFEFF' + [headers, ...rows].map(row => row.map(escapeCsvCell).join(',')).join('\r\n')
}

export function buildVolunteerText(favorites, targetYear) {
  const { headers, rows } = volunteerTable(favorites, targetYear)
  return rows.map(row => row.map((value, i) => i === 0 ? `${value}.` : `${headers[i]}：${value || '待核实'}`).join(' ')).join('\n')
}
