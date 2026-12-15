import { useCallback, useEffect, useMemo, useState } from 'react'
import { scoreReference } from '../utils/scoreReference.js'

export function useScoreSegments(subject, targetYear, tier = 'undergraduate') {
  const [records, setRecords] = useState([])
  const [status, setStatus] = useState('loading')
  const [reloadTick, setReloadTick] = useState(0)

  const reload = useCallback(() => {
    setStatus('loading')
    setReloadTick((n) => n + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const res = await fetch('/data/score-segments.json', { signal: controller.signal })
        if (!res.ok) throw new Error('分段表加载失败')
        const data = await res.json()
        if (!Array.isArray(data.records) || (data.total != null && data.total !== data.records.length)) {
          throw new Error('分段表不完整')
        }
        if (!controller.signal.aborted) {
          setRecords(data.records)
          setStatus('ready')
        }
      } catch {
        if (!controller.signal.aborted) setStatus('fallback')
      }
    }
    load()
    return () => controller.abort()
  }, [reloadTick])

  const reference = useMemo(() => scoreReference(records, subject, targetYear, tier),
    [records, subject, targetYear, tier])
  return { reference, status, reload }
}
