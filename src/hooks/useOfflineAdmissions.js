import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { loadAdmissions } from '../utils/admissionsPool.js'

export function useOfflineAdmissions() {
  const [records, setRecords] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    const controller = new AbortController()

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
  }, [])

  return { records, status, error }
}
