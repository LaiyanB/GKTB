import { useCallback, useEffect, useState } from 'react'
import snapshotUrl from '../admissions.bin?url'
import { loadAdmissions } from '../utils/loadAdmissions.js'

const idle = { status: 'idle', records: [], error: '' }
const loading = { status: 'loading', records: [], error: '' }

export function useOfflineAdmissions(enabled = true) {
  const [state, setState] = useState(enabled ? loading : idle)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!enabled) {
      setState(idle)
      return undefined
    }
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 20000)
    let active = true
    setState(loading)

    loadAdmissions(snapshotUrl, controller.signal, attempt > 0)
      .then(records => {
        if (active) setState({ status: 'ready', records, error: '' })
      })
      .catch(err => {
        if (!active) return
        const error = controller.signal.aborted ? '请求超时' : err.message
        setState({ status: 'error', records: [], error })
      })
      .finally(() => clearTimeout(timeout))

    return () => {
      active = false
      clearTimeout(timeout)
      controller.abort()
    }
  }, [attempt, enabled])

  const retry = useCallback(() => {
    setState(loading)
    setAttempt(n => n + 1)
  }, [])

  return { ...state, retry, reload: retry }
}
