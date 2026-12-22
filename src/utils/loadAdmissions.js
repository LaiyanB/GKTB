const DEFAULT_NOTE = '按同一招生单位和培养方向关联历年排位，选科与专业组以最新记录为准。'
const VALID_SUBJECTS = new Set(['physics', 'history'])
const COMPACT_ROW_LENGTH = 22

function createLoadError(message, code, cause) {
  const err = cause ? new Error(message, { cause }) : new Error(message)
  err.code = code
  return err
}

function unflattenYearNumbers(flat) {
  const out = {}
  if (!Array.isArray(flat)) return out
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const year = Number(flat[i])
    const value = Number(flat[i + 1])
    if (Number.isFinite(year) && Number.isFinite(value)) out[year] = value
  }
  return out
}

function readDict(dict, index) {
  if (index === -1 || index == null) return ''
  if (!Number.isInteger(index) || index < 0 || index >= dict.length) {
    throw createLoadError('录取数据字典索引越界', 'CORRUPT')
  }
  return dict[index]
}

export function decodeAdmissionsSnapshot(payload, expectedSubject = '') {
  if (!payload || typeof payload !== 'object') {
    throw createLoadError('录取数据版本不符或内容不完整', 'CORRUPT')
  }

  if (payload.version === 1) {
    const { total, records } = payload
    if (!Array.isArray(records) || !records.length || records.length !== total) {
      throw createLoadError('录取数据版本不符或内容不完整', 'CORRUPT')
    }
    return records
  }

  if (payload.version === 2) {
    const { subject, total, dict, groupRanks, rows } = payload
    if (
      !VALID_SUBJECTS.has(subject) ||
      (expectedSubject && subject !== expectedSubject) ||
      !Array.isArray(dict) ||
      !Array.isArray(groupRanks) ||
      !Array.isArray(rows) ||
      !rows.length ||
      rows.length !== total
    ) {
      throw createLoadError('录取数据版本不符或内容不完整', 'CORRUPT')
    }

    const decodedGroupRanks = groupRanks.map(unflattenYearNumbers)
    return rows.map((row, idx) => {
      if (!Array.isArray(row) || row.length !== COMPACT_ROW_LENGTH) {
        throw createLoadError('录取数据行结构不完整', 'CORRUPT')
      }
      const school = readDict(dict, row[0])
      const displaySchool = row[1] === -1 ? school : readDict(dict, row[1])
      const branchCampus = readDict(dict, row[2])
      const campus = readDict(dict, row[3])
      const batch = readDict(dict, row[4])
      const round = readDict(dict, row[5])
      const groupCode = readDict(dict, row[6])
      const group = row[7] === -1 ? groupCode : readDict(dict, row[7])
      const groupRanksIndex = row[8]
      if (!Number.isInteger(groupRanksIndex) || groupRanksIndex < 0 || groupRanksIndex >= decodedGroupRanks.length) {
        throw createLoadError('录取数据专业组排位索引越界', 'CORRUPT')
      }
      const majorCode = readDict(dict, row[9])
      const major = readDict(dict, row[10])
      const specialProgram = readDict(dict, row[11])
      const direction = readDict(dict, row[12])
      const province = readDict(dict, row[13])
      const city = readDict(dict, row[14])
      const type = readDict(dict, row[15])
      const flags = Number(row[16]) || 0
      const requirement = readDict(dict, row[17])
      const latestYear = Number(row[18])
      const ranks = unflattenYearNumbers(row[19])
      const planPair = row[20]
      const tuitionPair = row[21]

      const planCounts = Array.isArray(planPair) && planPair.length === 2
        ? { [planPair[0]]: planPair[1] }
        : {}

      let tuition = ''
      let tuitionYear = null
      const tuitions = {}
      if (Array.isArray(tuitionPair) && tuitionPair.length === 2) {
        tuition = readDict(dict, tuitionPair[1])
        tuitionYear = tuitionPair[0] != null ? Number(tuitionPair[0]) : null
        if (tuition && tuitionYear != null) tuitions[tuitionYear] = tuition
      }

      return {
        id: `${subject}::${displaySchool}::${groupCode}::${latestYear}::${idx}`,
        subject,
        school,
        displaySchool,
        branchCampus,
        campus,
        batch,
        round,
        group,
        groupCode,
        groupRanks: decodedGroupRanks[groupRanksIndex],
        majorCode,
        major,
        specialProgram,
        direction,
        province,
        city,
        type,
        coop: Boolean(flags & 1),
        is985: Boolean(flags & 2),
        is211: Boolean(flags & 4),
        isDoubleFirstClass: Boolean(flags & 8),
        requirement,
        latestYear,
        isCurrentActive: true,
        ranks,
        planCounts,
        tuitions,
        tuition,
        tuitionYear,
        note: DEFAULT_NOTE
      }
    })
  }

  throw createLoadError('录取数据版本不符或内容不完整', 'CORRUPT')
}

export async function loadAdmissions(url, signal, retry = false, options = {}) {
  const {
    expectedSubject = '',
    idleTimeoutMs = 0,
    maxTimeoutMs = 0,
    onProgress = null
  } = options || {}

  const useInternalTimeout = idleTimeoutMs > 0 || maxTimeoutMs > 0
  let controller = null
  let timedOut = false
  let idleTimer = null
  let maxTimer = null

  const clearTimers = () => {
    if (idleTimer) clearTimeout(idleTimer)
    if (maxTimer) clearTimeout(maxTimer)
    idleTimer = null
    maxTimer = null
  }

  const triggerTimeout = () => {
    timedOut = true
    controller?.abort()
  }

  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer)
    if (idleTimeoutMs > 0) {
      idleTimer = setTimeout(triggerTimeout, idleTimeoutMs)
    }
  }

  const onExternalAbort = () => controller?.abort()

  if (useInternalTimeout) {
    controller = new AbortController()
    if (signal) {
      if (signal.aborted) controller.abort()
      else signal.addEventListener('abort', onExternalAbort, { once: true })
    }
    if (maxTimeoutMs > 0) maxTimer = setTimeout(triggerTimeout, maxTimeoutMs)
    resetIdleTimer()
  }

  const fetchSignal = useInternalTimeout ? controller.signal : signal

  try {
    const response = await fetch(url, { signal: fetchSignal, cache: retry ? 'reload' : 'default' })
      .catch(cause => {
        if (timedOut) throw createLoadError('请求超时', 'TIMEOUT', cause)
        if (signal?.aborted) throw cause
        throw createLoadError('网络请求未完成，请检查连接后重试', 'NETWORK', cause)
      })

    if (!response.ok || !response.body) {
      throw createLoadError(`请求失败（HTTP ${response.status}）`, 'HTTP')
    }
    if (typeof DecompressionStream === 'undefined') {
      throw createLoadError('请升级浏览器后再试', 'UNSUPPORTED')
    }

    resetIdleTimer()

    let bodyStream = response.body
    if ((useInternalTimeout || typeof onProgress === 'function') && typeof TransformStream !== 'undefined') {
      const contentLength = Number(response.headers?.get?.('content-length') || 0) || null
      let loaded = 0
      const monitor = new TransformStream({
        transform(chunk, ctrl) {
          resetIdleTimer()
          loaded += chunk.byteLength || chunk.length || 0
          if (typeof onProgress === 'function') {
            onProgress({ loaded, total: contentLength })
          }
          ctrl.enqueue(chunk)
        }
      })
      bodyStream = response.body.pipeThrough(monitor)
    }

    // gzip 流会校验 CRC 和长度，截断或损坏的文件不能作为空结果返回。
    const stream = bodyStream.pipeThrough(new DecompressionStream('gzip'))
    const payload = await new Response(stream).json()
      .catch(cause => {
        if (timedOut) throw createLoadError('请求超时', 'TIMEOUT', cause)
        if (signal?.aborted) throw cause
        throw createLoadError('数据文件损坏或下载不完整', 'CORRUPT', cause)
      })

    return decodeAdmissionsSnapshot(payload, expectedSubject)
  } finally {
    clearTimers()
    if (useInternalTimeout && signal) {
      signal.removeEventListener('abort', onExternalAbort)
    }
  }
}
