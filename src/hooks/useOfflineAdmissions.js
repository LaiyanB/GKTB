import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { loadAdmissions } from '../utils/admissionsPool.js'

export function useOfflineAdmissions(enabled = true) {
  const [records, setRecords] = useState([])
  const [status, setStatus] = useState(enabled ? 'loading' : 'idle')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!enabled) {
      setStatus('idle')
      return undefined
    }

    let alive = true
    const controller = new AbortController()
    setStatus('loading')
    setError('')

    async function load() {
      try {
        const rows = await loadAdmissions(supabase, controller.signal)

        if (alive) {
          setRecords(rows)
          setStatus(rows.length > 0 ? 'ready' : 'empty')
        }
      } catch (err) {
        if (alive) {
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
  }, [enabled])

  return { records, status, error }
}
