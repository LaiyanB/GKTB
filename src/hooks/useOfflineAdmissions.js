import { useCallback, useEffect, useRef, useState } from 'react'
import physicsSnapshotUrl from '../admissions-physics.bin?url'
import historySnapshotUrl from '../admissions-history.bin?url'
import { loadAdmissions } from '../utils/loadAdmissions.js'

const SNAPSHOT_URLS = {
  physics: physicsSnapshotUrl,
  history: historySnapshotUrl
}

const IDLE_TIMEOUT_MS = 20000
const MAX_TIMEOUT_MS = 60000
const AUTO_RETRY_DELAY_MS = 800

// 模块级内存缓存：切科类或重新渲染时直接复用已解码的记录，避免重复下载。
const subjectRecordsCache = new Map()

const idle = { status: 'idle', records: [], error: '' }
const loading = { status: 'loading', records: [], error: '' }

function normalizeSubject(subject) {
  return subject === 'history' ? 'history' : 'physics'
}

export function clearAdmissionsCache() {
  subjectRecordsCache.clear()
}

export function useOfflineAdmissions(enabled = true, subject = 'physics') {
  const activeSubject = normalizeSubject(subject)
  const [state, setState] = useState(() => {
    if (!enabled) return idle
    const cached = subjectRecordsCache.get(activeSubject)
    return cached ? { status: 'ready', records: cached, error: '' } : loading
  })
  const [attempt, setAttempt] = useState(0)
  const forceReloadSubjectRef = useRef(null)

  useEffect(() => {
    if (!enabled) {
      setState(idle)
      return undefined
    }

    const forceReload = forceReloadSubjectRef.current === activeSubject
    if (!forceReload && subjectRecordsCache.has(activeSubject)) {
      setState({ status: 'ready', records: subjectRecordsCache.get(activeSubject), error: '' })
      return undefined
    }

    const url = SNAPSHOT_URLS[activeSubject]
    const controller = new AbortController()
    let active = true
    let retryTimer = null
    setState(loading)

    const wait = ms => new Promise(resolve => {
      retryTimer = setTimeout(resolve, ms)
    })

    const fetchWithAutoRetry = async () => {
      try {
        return await loadAdmissions(url, controller.signal, forceReload, {
          expectedSubject: activeSubject,
          idleTimeoutMs: IDLE_TIMEOUT_MS,
          maxTimeoutMs: MAX_TIMEOUT_MS
        })
      } catch (firstErr) {
        if (!active || controller.signal.aborted || firstErr?.code === 'UNSUPPORTED') {
          throw firstErr
        }
        await wait(AUTO_RETRY_DELAY_MS)
        if (!active || controller.signal.aborted) throw firstErr
        // 若首次失败源于文件损坏/截断，自动重试时绕过缓存；网络抖动/超时保留默认缓存策略。
        const bypassCache = forceReload || firstErr?.code === 'CORRUPT'
        return await loadAdmissions(url, controller.signal, bypassCache, {
          expectedSubject: activeSubject,
          idleTimeoutMs: IDLE_TIMEOUT_MS,
          maxTimeoutMs: MAX_TIMEOUT_MS
        })
      }
    }

    fetchWithAutoRetry()
      .then(records => {
        subjectRecordsCache.set(activeSubject, records)
        if (forceReloadSubjectRef.current === activeSubject) {
          forceReloadSubjectRef.current = null
        }
        if (active) setState({ status: 'ready', records, error: '' })
      })
      .catch(err => {
        if (!active || controller.signal.aborted) return
        const error = err?.code === 'TIMEOUT' ? '请求超时' : (err?.message || '网络请求未完成，请检查连接后重试')
        setState({ status: 'error', records: [], error })
      })

    return () => {
      active = false
      if (retryTimer) clearTimeout(retryTimer)
      controller.abort()
    }
  }, [attempt, enabled, activeSubject])

  const retry = useCallback(() => {
    subjectRecordsCache.delete(activeSubject)
    forceReloadSubjectRef.current = activeSubject
    setState(loading)
    setAttempt(n => n + 1)
  }, [activeSubject])

  return { ...state, retry, reload: retry }
}
