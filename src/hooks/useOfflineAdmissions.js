import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { loadAdmissions } from '../utils/admissionsPool.js'

export function useOfflineAdmissions() {
  const [records, setRecords] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const reload = useCallback(() => {
    setStatus('loading')
    setError('')
    setReloadTick((n) => n + 1)
  }, [])

  useEffect(() => {
    let alive = true
    const controller = new AbortController()

    async function load() {
      try {
        const rows = await loadAdmissions(supabase, controller.signal)

        if (alive) {
          setRecords(rows)
          setError('')
          setStatus(rows.length > 0 ? 'ready' : 'empty')
        }
      } catch (err) {
        if (alive && !controller.signal.aborted) {
          setError(err?.message || String(err))
          setStatus('fallback')
        }
      }
    }

    load()

    return () => {
      alive = false
      controller.abort()
    }
  }, [reloadTick])

  return { records, status, error, reload }
}
