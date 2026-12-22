import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Sparkles } from 'lucide-react'

import { candidateCounts, subjectLabels } from './data'
import { classifyRecord, DEFAULT_TARGET_YEAR, forecastRecord, formatNumber, pickSchoolRepresentative, sortTier } from './utils/predict'
import { matchesElectives } from './utils/electives'
import { recommendationState } from './utils/recommendationState.js'
import { indexGroups, snapshotGroup } from './utils/groupFavorites'
import { clearCandidateInfo, PREFERENCE_FILTER_DEFAULTS } from './utils/filterScope'
import { buildCityFilterIndex, getUncoveredCities, matchesCitySelection } from './utils/cityFilter'
import {
  countAdmissionBatches,
  countAdmissionLevels,
  matchesAdmissionBatch,
  matchesAdmissionLevel,
  missingAdmissionDataMessage
} from './utils/admissionLevels'
import { isTuitionPending, isTuitionWithinCap, normalizeTuitionCap, summarizeTuition } from './utils/tuition'
import {
  buildFavoriteKey,
  getFavoritesSummary,
  isSameFavorite,
  normalizeFavoriteEntry
} from './utils/favoritesSync'
import { useOfflineAdmissions } from './hooks/useOfflineAdmissions'
import { canExportDraft, createApplicationDraft, emptyDraft } from './utils/applicationDraft.js'
import { candidateResult, editCandidate } from './utils/scoreReference.js'
import { getActiveFilterLabels, getRecommendationEmptyState } from './utils/emptyState.js'
import { useScoreSegments } from './hooks/useScoreSegments'
import { buildActiveFilterChips, clearActiveFilter as clearFilterState, DEFAULT_FILTERS } from './utils/activeFilters'
import Login from './components/Login'
import Sidebar from './components/Sidebar'
import MobileCandidateCard from './components/MobileCandidateCard'
import ResultColumn from './components/ResultColumn'
import InfoTooltip from './components/InfoTooltip'
import ActiveFilterBar from './components/ActiveFilterBar'
import RecommendationEmptyState from './components/RecommendationEmptyState'
import TuitionPendingSection from './components/TuitionPendingSection'
import SchoolSearch from './components/SchoolSearch'
import StripeTopNav from './components/StripeTopNav'
import StripeGradientCanvas from './components/StripeGradientCanvas'
import { HoverArrow, RollingNumber, useSlidingIndicator } from './components/StripePrimitives'
import { supabase } from './supabase'
import { needsSignOutConfirm, SIGN_OUT_CONFIRM_MESSAGE } from './utils/signOutGuard.js'

// 重型子视图改为按需加载：首次进入对应视图时才下载独立 chunk。
const GuestVolunteerPreview = lazy(() => import('./components/GuestVolunteerPreview'))
const FavoritesPage = lazy(() => import('./components/FavoritesPage'))
const SchoolDetail = lazy(() => import('./components/SchoolDetail'))
const StripeShowcaseSection = lazy(() => import('./components/StripeShowcaseSection'))

function LazyFallback({ label = '正在加载…' }) {
  return (
    <div className="lazy-fallback" role="status" aria-live="polite">
      <span className="lazy-fallback-dot" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

const RECOMMEND_INFO = (
  <span className="info-tooltip-list">
    <span className="info-tooltip-item"><strong>预测排位</strong>：按近 4 年真实最低排位（越近权重越高）与冷热趋势估算。</span>
    <span className="info-tooltip-item"><strong>录取概率</strong>：由等效分差换算的相对把握参考，不构成录取承诺。</span>
    <span className="info-tooltip-item"><strong>梯度参考</strong>：仅基于历年位次估算的相对低风险参考，不代表不会滑档，不保证投档或录取。</span>
    <span className="info-tooltip-item"><strong>影响因素</strong>：选科要求、招生计划变动、专业调剂和年份差异均可能影响录取结果，请以当年招生目录为准。</span>
  </span>
)

const draftMessages = {
  guest: '访客模式 · 考生信息和志愿未保存，刷新后将丢失',
  loading: '正在读取志愿清单，暂时不能编辑',
  offline: '云端读取失败，志愿清单暂时只读，未同步的修改尚未保存到云端。',
  saving: '志愿清单和顺序正在保存，完成后可导出',
  failed: '志愿清单或顺序未保存成功，请重试后再导出',
  saved: '志愿清单和顺序已保存',
  local: '志愿顺序仅保存在本机当前账号'
}

function tuitionGroupKey(item) {
  return [item.displaySchool || item.school, item.groupCode || item.group || '', item.latestYear || ''].join('|')
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(false)
  const [guestMode, setGuestMode] = useState(false)
  const [guestPresetId, setGuestPresetId] = useState('physics-580')
  const [loginReason, setLoginReason] = useState(null)
  const targetYear = DEFAULT_TARGET_YEAR
  const controller = useRef(null)
  const [draft, setDraft] = useState(emptyDraft)
  const { candidate, candidateStatus, favorites, status } = draft
  const { subject, score, electives } = candidate
  const canExport = canExportDraft(draft)
  const [cityFilter, setCityFilter] = useState([])
  const city = cityFilter.length === 0 ? '不限' : cityFilter.join('、')
  const [major, setMajor] = useState(DEFAULT_FILTERS.major)
  const [publicOnly, setPublicOnly] = useState(DEFAULT_FILTERS.publicOnly)
  const [noCoop, setNoCoop] = useState(DEFAULT_FILTERS.noCoop)
  const [only985, setOnly985] = useState(DEFAULT_FILTERS.only985)
  const [only211, setOnly211] = useState(DEFAULT_FILTERS.only211)
  const [onlyDoubleFirstClass, setOnlyDoubleFirstClass] = useState(DEFAULT_FILTERS.onlyDoubleFirstClass)
  const [admissionLevel, setAdmissionLevel] = useState(DEFAULT_FILTERS.admissionLevel)
  const [admissionBatch, setAdmissionBatch] = useState(DEFAULT_FILTERS.admissionBatch)
  const [tuitionCap, setTuitionCap] = useState(DEFAULT_FILTERS.tuitionCap)
  const [subjectTouched, setSubjectTouched] = useState(false)
  const [user, setUser] = useState(null)
  const [loginModal, setLoginModal] = useState({ open: false, notice: '' })
  const [showFavorites, setShowFavorites] = useState(false)
  const [exiting, setExiting] = useState(false)
  const [showSidebar, setShowSidebar] = useState(false)
  const [highlightEntry, setHighlightEntry] = useState(false)
  const [entryGuidance, setEntryGuidance] = useState('')
  const [detailSchool, setDetailSchool] = useState(null)
  const [schools, setSchools] = useState(null)
  const schoolMap = useMemo(() => new Map(schools?.map(s => [s.school, s])), [schools])
  const [activeTab, setActiveTab] = useState('冲')
  const detailRef = useRef(null)
  const resultGridRef = useRef(null)
  const mobileCandidateRef = useRef(null)
  const mobileTabsRef = useRef(null)
  const prevRank = useRef(null)
  const highlightTimerRef = useRef(null)
  const highlightRafRef = useRef(null)
  const setFavorites = update => controller.current.setFavorites(update)

  useEffect(function () {
    if (detailSchool && detailRef.current) {
      detailRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [detailSchool])

  useEffect(function checkSession() {
    let subscribed = true
    let currentUid
    let currentDraft
    let storage
    try { storage = window.localStorage } catch { /* 存储被禁用 */ }

    // Supabase 首次订阅会发送 INITIAL_SESSION；令牌刷新不应重新加载同一份草稿。
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!subscribed) return
      const uid = session?.user.id ?? null
      if (uid === currentUid) return
      const guest = currentUid === null ? currentDraft : null
      currentUid = uid
      controller.current?.dispose()
      setUser(session?.user ?? null)
      setLoggedIn(Boolean(uid))
      if (uid) {
        setGuestMode(false)
        setLoginReason(null)
      }
      setLoginModal({ open: false, notice: '' })
      controller.current = createApplicationDraft({
        client: supabase, storage, uid, targetYear, guest,
        onChange(next) {
          currentDraft = next
          setDraft(next)
        }
      })
      controller.current.load()
    })
    return () => {
      subscribed = false
      listener.subscription.unsubscribe()
      controller.current?.dispose()
    }
  }, [targetYear])

  const unsaved = candidateStatus === 'unsaved' || status === 'saving' || status === 'failed' ||
    (status === 'guest' && favorites.length > 0)
  useEffect(() => {
    if (!unsaved) return
    function warn(event) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  // '/' shortcut focuses school search bar like Stripe docs
  useEffect(function bindSearchShortcut() {
    function onKeyDown(e) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      var tag = (e.target && e.target.tagName) || ''
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      var el = document.getElementById('school-search-input')
      if (el) {
        e.preventDefault()
        el.focus()
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return function () { window.removeEventListener('keydown', onKeyDown) }
  }, [])

  const offline = useOfflineAdmissions(loggedIn, subject)
  const dataReady = offline.status === 'ready'
  const { reference, status: segStatus, reload: reloadSegments } = useScoreSegments(subject, targetYear)
  const updateCandidate = patch => controller.current.setCandidate(editCandidate(candidate, patch, reference.exact))
  const { rank, input, hint, scoreState, scoreHint, summaryScore, estimateBy } = candidateResult(candidate, reference, segStatus)
  const rankToScoreFor = useCallback(subj => subj === subject ? reference.equivalentScore : null,
    [subject, reference])

  useEffect(function clearGuidanceWhenRankReady() {
    if (rank) {
      setEntryGuidance('')
      setHighlightEntry(false)
    }
  }, [rank])

  useEffect(function cleanupHighlightTimers() {
    return function () {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
      if (highlightRafRef.current) cancelAnimationFrame(highlightRafRef.current)
    }
  }, [])

  useEffect(function loadSchoolMap() {
    const controller = new AbortController()
    fetch('/data/school-summary.json', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('院校索引加载失败')
        return response.json()
      })
      .then(data => setSchools(Array.isArray(data.records) ? data.records : []))
      .catch(() => {
        if (!controller.signal.aborted) setSchools([])
      })
    return () => controller.abort()
  }, [])

  // 严格隔离真实数据与加载/失败/空库状态：offline.records 已在构建期标准化适配
  const sourceRecords = offline.status === 'ready' ? offline.records : []

  const volunteers = useMemo(() => favorites.filter(f => f.kind === 'group'), [favorites])
  const follows = useMemo(() => favorites.filter(f => f.kind !== 'group'), [favorites])
  const groupIndex = useMemo(() => indexGroups(sourceRecords, targetYear), [sourceRecords, targetYear])
  const groupFor = useCallback(record => {
    const key = buildFavoriteKey({ ...record, kind: 'group', targetYear })
    const members = groupIndex.get(key)
    return members && snapshotGroup(members, { targetYear, subject, electives, rank, rankToScoreFor })
  }, [groupIndex, targetYear, subject, electives, rank, rankToScoreFor])

  const cityIndex = useMemo(
    () => buildCityFilterIndex(sourceRecords, { subject }),
    [sourceRecords, subject]
  )
  const uncoveredCities = useMemo(
    () => getUncoveredCities(cityIndex, cityFilter),
    [cityIndex, cityFilter]
  )

  // 学历层次 / 批次的数据可用量：用于区分「筛选无结果」和「库里还没有该类数据」
  const admissionDataCounts = useMemo(() => {
    const activeRecords = sourceRecords.filter((item) => item.isCurrentActive !== false)
    return {
      levels: countAdmissionLevels(activeRecords),
      batches: countAdmissionBatches(activeRecords)
    }
  }, [sourceRecords])
  const admissionDataNotice = offline.status === 'ready'
    ? missingAdmissionDataMessage({
      level: admissionLevel,
      batch: admissionBatch,
      levelCounts: admissionDataCounts.levels,
      batchCounts: admissionDataCounts.batches
    })
    : ''

  const normalizedMajor = major.trim()
  const scoredRows = useMemo(() => {
    if (!rank) return []
    const toScore = rankToScoreFor(subject)
    return sourceRecords
      .filter((item) => item.isCurrentActive !== false)
      .filter((item) => item.subject === subject)
      .filter((item) => matchesAdmissionLevel(item, admissionLevel))
      .filter((item) => matchesAdmissionBatch(item, admissionBatch))
      .filter((item) => matchesCitySelection(item, cityFilter))
      .filter((item) => !normalizedMajor || item.direction.includes(normalizedMajor) || item.major.includes(normalizedMajor))
      .filter((item) => matchesElectives(item.requirement, electives))
      .filter((item) => !publicOnly || item.type === '公办')
      .filter((item) => !noCoop || !item.coop)
      .filter((item) => !only985 || item.is985)
      .filter((item) => !only211 || item.is211)
      .filter((item) => !onlyDoubleFirstClass || item.isDoubleFirstClass)
      .map((item) => ({ ...item, ...forecastRecord(item, targetYear) }))
      .map((item) => ({ ...item, ...classifyRecord(rank, item.predictedRank, toScore) }))
      .sort((a, b) => (a.predictedRank ?? Infinity) - (b.predictedRank ?? Infinity))
  }, [sourceRecords, subject, admissionLevel, admissionBatch, cityFilter, normalizedMajor, electives, publicOnly, noCoop, only985, only211, onlyDoubleFirstClass, rank, rankToScoreFor])

  const groupTuitionMap = useMemo(function () {
    var buckets = new Map()
    scoredRows.forEach(function (item) {
      var key = tuitionGroupKey(item)
      if (!buckets.has(key)) buckets.set(key, [])
      buckets.get(key).push(item)
    })
    var out = new Map()
    buckets.forEach(function (list, key) { out.set(key, summarizeTuition(list)) })
    return out
  }, [scoredRows])

  const rows = useMemo(
    () => scoredRows
      .filter((item) => isTuitionWithinCap(item, tuitionCap))
      .map((item) => ({ ...item, groupTuition: groupTuitionMap.get(tuitionGroupKey(item)) })),
    [scoredRows, tuitionCap, groupTuitionMap]
  )

  const tuitionPendingRows = useMemo(
    () => scoredRows
      .filter((item) => isTuitionPending(item, tuitionCap))
      .map((item) => ({ ...item, groupTuition: groupTuitionMap.get(tuitionGroupKey(item)) })),
    [scoredRows, tuitionCap, groupTuitionMap]
  )

  const deduped = useMemo(function () {
    // 每所院校只保留一个代表专业（见 pickSchoolRepresentative），
    // 使用该专业自身的历年位次与分档结果，不跨专业拼接数据。
    var bySchool = new Map()
    rows.forEach(function (item) {
      var schoolKey = item.displaySchool || item.school
      var list = bySchool.get(schoolKey)
      if (!list) {
        list = []
        bySchool.set(schoolKey, list)
      }
      list.push(item)
    })
    var results = []
    bySchool.forEach(function (list) {
      var representative = pickSchoolRepresentative(list)
      if (representative) {
        results.push({ ...representative, volunteer: groupFor(representative), matchedMajorCount: list.length })
      }
    })
    return results.sort(function (a, b) {
      return (a.predictedRank ?? Infinity) - (b.predictedRank ?? Infinity)
    })
  }, [rows, groupFor])

  const tuitionPendingDeduped = useMemo(function () {
    var bySchool = new Map()
    tuitionPendingRows.forEach(function (item) {
      var schoolKey = item.displaySchool || item.school
      var list = bySchool.get(schoolKey)
      if (!list) {
        list = []
        bySchool.set(schoolKey, list)
      }
      list.push(item)
    })
    var results = []
    bySchool.forEach(function (list) {
      var representative = pickSchoolRepresentative(list)
      if (representative) results.push({ ...representative, volunteer: groupFor(representative), matchedMajorCount: list.length })
    })
    return results.sort(function (a, b) {
      return (a.predictedRank ?? Infinity) - (b.predictedRank ?? Infinity)
    })
  }, [tuitionPendingRows, groupFor])

  const grouped = useMemo(() => ({
    冲: sortTier(deduped.filter((item) => item.level === '冲'), '冲'),
    稳: sortTier(deduped.filter((item) => item.level === '稳'), '稳'),
    保: sortTier(deduped.filter((item) => item.level === '保'), '保')
  }), [deduped])

  const counts = useMemo(() => recommendationState(offline.status, rank, grouped),
    [offline.status, rank, grouped])

  const preferenceFilters = useMemo(() => ({
    city,
    major,
    publicOnly,
    noCoop,
    only985,
    only211,
    onlyDoubleFirstClass,
    admissionLevel,
    admissionBatch,
    tuitionCap
  }), [city, major, publicOnly, noCoop, only985, only211, onlyDoubleFirstClass, admissionLevel, admissionBatch, tuitionCap])

  const activeFilterLabels = useMemo(
    () => getActiveFilterLabels(preferenceFilters),
    [preferenceFilters]
  )
  const hasActiveFilters = activeFilterLabels.length > 0

  const emptyState = useMemo(() => getRecommendationEmptyState({
    offlineStatus: offline.status,
    offlineError: offline.error,
    segStatus,
    reference,
    subject,
    score,
    rank,
    rankInput: input,
    totalMatches: counts.total,
    filteredRowCount: rows.length,
    filters: preferenceFilters,
    electives
  }), [offline.status, offline.error, segStatus, reference, subject, score, rank, input, counts.total, rows.length, preferenceFilters, electives])

  const hasTuitionCap = normalizeTuitionCap(tuitionCap) != null

  const mobileTabIndicator = useSlidingIndicator(mobileTabsRef, activeTab, [counts.chong, counts.wen, counts.bao])

  const favoritesStatus = status === 'loading'
    ? 'loading'
    : (status === 'offline' ? (favorites.length ? 'cached' : 'error') : 'ready')
  const favoritesSummary = getFavoritesSummary(favoritesStatus, volunteers)

  function toggleFavorite(item) {
    var normalized = normalizeFavoriteEntry(item, { targetYear })
    if (!normalized) return
    setFavorites(function (current) {
      var exists = current.some(function (entry) { return isSameFavorite(entry, normalized) })
      if (exists) return current.filter(function (entry) { return !isSameFavorite(entry, normalized) })
      return [...current, normalized]
    })
  }

  const handleFavorite = favoritesSummary.message ? undefined : toggleFavorite

  function removeFavorite(target, majorName) {
    setFavorites((current) => current.filter(function (item) {
      if (target && typeof target === 'object') {
        return !isSameFavorite(item, target)
      }
      if (typeof target === 'string' && majorName === undefined) {
        if (item.favoriteKey === target) return false
        return item.school !== target && item.displaySchool !== target
      }
      var display = item.displaySchool || item.school
      return !((display === target || item.school === target) && (item.major || '') === (majorName || ''))
    }))
  }

  function reorderFavorites(fromIndex, toIndex) {
    setFavorites(function (current) {
      var copy = current.filter(f => f.kind === 'group')
      var item = copy.splice(fromIndex, 1)[0]
      copy.splice(toIndex, 0, item)
      return copy.concat(current.filter(f => f.kind !== 'group'))
    })
  }

  // 收藏保存的是当时的档位，体检、首页草案预览和排序须使用当前位次与科类。
  const currentFavorites = useMemo(() => favorites.map(item => {
    if (item.kind === 'school') return { ...item, level: null }
    if (!rank) return { ...item, level: null }
    const { level } = classifyRecord(rank, item.predictedRank, rankToScoreFor(item.subject))
    return { ...item, level }
  }), [favorites, rank, rankToScoreFor])

  const currentVolunteers = useMemo(() => currentFavorites.filter(f => f.kind === 'group'), [currentFavorites])

  function sortFavorites() {
    const levelOrder = { '冲': 0, '稳': 1, '保': 2 }
    const groupIndices = []
    const otherIndices = []
    currentFavorites.forEach((item, index) => {
      if (item.kind === 'group') groupIndices.push(index)
      else otherIndices.push(index)
    })
    groupIndices.sort((i, j) => {
      const a = currentFavorites[i]
      const b = currentFavorites[j]
      return (levelOrder[a.level] ?? 9) - (levelOrder[b.level] ?? 9)
        || (a.predictedRank || 999999) - (b.predictedRank || 999999)
    })
    setFavorites(groupIndices.concat(otherIndices).map(index => favorites[index]))
  }

  function clearFavorites() {
    setFavorites(current => current.filter(f => f.kind !== 'group'))
  }
  var favoritedKeySet = useMemo(function () {
    return new Set(favorites.map(function (f) { return buildFavoriteKey(f) }).filter(Boolean))
  }, [favorites])

  function isFavorited(target, majorName) {
    if (target && typeof target === 'object') {
      var key = buildFavoriteKey(target)
      if (key && favoritedKeySet.has(key)) return true
      return favorites.some(function (entry) { return isSameFavorite(entry, target) })
    }
    if (typeof target === 'string') {
      if (majorName !== undefined) {
        return favorites.some(function (entry) {
          var display = entry.displaySchool || entry.school
          return entry.kind !== 'school' && (display === target || entry.school === target) && (entry.major || '') === (majorName || '')
        })
      }
      return favoritedKeySet.has(`school::${target}`)
    }
    return false
  }

  function handleSelectSchool(schoolName) {
    setShowFavorites(false)
    setDetailSchool(schoolMap.get(schoolName) || { school: schoolName })
  }

  const handleGoHome = useCallback(() => {
    if (!showFavorites && !detailSchool) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    setExiting(true)
    setTimeout(() => {
      setShowFavorites(false)
      setDetailSchool(null)
      setExiting(false)
    }, 160)
  }, [showFavorites, detailSchool])

  const guideToRankInput = useCallback((customMessage) => {
    const notice = typeof customMessage === 'string' && customMessage.trim()
      ? customMessage
      : '请先填写全省排位，填完后即可查看冲·稳·保智能推荐'
    setEntryGuidance(notice)
    setShowFavorites(false)
    setDetailSchool(null)

    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
    if (highlightRafRef.current) cancelAnimationFrame(highlightRafRef.current)
    setHighlightEntry(false)
    highlightRafRef.current = requestAnimationFrame(() => {
      setHighlightEntry(true)
    })
    highlightTimerRef.current = setTimeout(() => {
      setHighlightEntry(false)
    }, 2800)

    setTimeout(() => {
      const isMobileViewport = window.innerWidth <= 768
      if (isMobileViewport && !showSidebar) {
        if (mobileCandidateRef.current) {
          mobileCandidateRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }
        const mobileInput = document.getElementById('mobile-rank-input')
        if (mobileInput) {
          try {
            mobileInput.focus({ preventScroll: true })
          } catch {
            mobileInput.focus()
          }
        }
        return
      }

      const sidebarInput = document.getElementById('sidebar-rank-input')
      if (sidebarInput) {
        sidebarInput.scrollIntoView({ behavior: 'smooth', block: 'center' })
        try {
          sidebarInput.focus({ preventScroll: true })
        } catch {
          sidebarInput.focus()
        }
      }
    }, 60)
  }, [showSidebar])

  const handleJumpToSection = useCallback((section, tier) => {
    if (section === 'results' && !rank) {
      if (tier) setActiveTab(tier)
      guideToRankInput()
      return
    }
    setShowFavorites(false)
    setDetailSchool(null)
    if (tier) setActiveTab(tier)
    setTimeout(() => {
      if (section === 'results' && resultGridRef.current) {
        resultGridRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
      } else if (section === 'showcase') {
        document.getElementById('stripe-showcase')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }, 40)
  }, [rank, guideToRankInput])

  const handleResetFilters = useCallback(() => {
    setCityFilter([])
    setMajor(DEFAULT_FILTERS.major)
    setPublicOnly(DEFAULT_FILTERS.publicOnly)
    setNoCoop(DEFAULT_FILTERS.noCoop)
    setOnly985(DEFAULT_FILTERS.only985)
    setOnly211(DEFAULT_FILTERS.only211)
    setOnlyDoubleFirstClass(DEFAULT_FILTERS.onlyDoubleFirstClass)
    setAdmissionLevel(DEFAULT_FILTERS.admissionLevel)
    setAdmissionBatch(DEFAULT_FILTERS.admissionBatch)
    setTuitionCap(DEFAULT_FILTERS.tuitionCap)
  }, [])

  const handleClearMajor = useCallback(() => {
    setMajor('')
  }, [])

  const handleRelaxCoop = useCallback(() => {
    setNoCoop(false)
  }, [])

  const handleRetryData = useCallback(() => {
    if (offline.status !== 'ready') offline.reload()
    if (segStatus !== 'ready' || !reference?.year) reloadSegments()
  }, [offline, segStatus, reference, reloadSegments])

  const handleFocusRankInput = useCallback(() => {
    if (window.innerWidth <= 768) {
      setShowSidebar(true)
    }
    setTimeout(() => {
      const el = document.getElementById('sidebar-rank-input')
      if (el) {
        el.focus()
        el.select?.()
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }, 80)
  }, [])

  const handleClearRankInput = useCallback(() => {
    updateCandidate({ score: '', manualRank: '' })
    handleFocusRankInput()
  }, [updateCandidate, handleFocusRankInput])

  const handleApplyPreset = useCallback((preset) => {
    setShowFavorites(false)
    setDetailSchool(null)
    if (preset === '985_211') {
      setOnly211(true)
      setOnlyDoubleFirstClass(false)
      setOnly985(false)
      setCityFilter([])
      setMajor('')
    } else if (preset === 'guangzhou') {
      setCityFilter(['广州'])
      setPublicOnly(true)
      setNoCoop(true)
      setOnly985(false)
      setOnly211(false)
      setOnlyDoubleFirstClass(false)
    } else if (preset === 'shenzhen') {
      setCityFilter(['深圳'])
      setOnly985(false)
      setOnly211(false)
      setOnlyDoubleFirstClass(false)
    } else if (preset === 'cs_ai') {
      setMajor('计算机')
    } else if (preset === 'reset') {
      // 只重置偏好筛选；首选科类、再选科目、分数、位次属于考生硬资格，必须保留。
      handleResetFilters()
    }
    if (!rank) {
      guideToRankInput('已应用快捷筛选，请先填写全省排位以生成推荐')
      return
    }
    setTimeout(() => {
      resultGridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  }, [rank, guideToRankInput, handleResetFilters])

  const handleClearCandidateInfo = useCallback(() => {
    const cleared = clearCandidateInfo(candidate)
    controller.current.setCandidate({
      subject: cleared.subject,
      score: cleared.score,
      manualRank: cleared.manualRank,
      electives: cleared.electives
    })
  }, [candidate])

  const handleClearFilterChip = useCallback((key) => {
    if (key === 'city') {
      setCityFilter([])
      return
    }
    const next = clearFilterState(
      { city, major, publicOnly, noCoop, only985, only211, onlyDoubleFirstClass, admissionLevel, admissionBatch, tuitionCap },
      key
    )
    setMajor(next.major)
    setPublicOnly(next.publicOnly)
    setNoCoop(next.noCoop)
    setOnly985(next.only985)
    setOnly211(next.only211)
    setOnlyDoubleFirstClass(next.onlyDoubleFirstClass)
    setAdmissionLevel(next.admissionLevel)
    setAdmissionBatch(next.admissionBatch)
    setTuitionCap(next.tuitionCap)
  }, [city, major, publicOnly, noCoop, only985, only211, onlyDoubleFirstClass, admissionLevel, admissionBatch, tuitionCap])

  const handleResetActiveFilters = handleResetFilters

  const handleSwitchSubject = useCallback(() => {
    setSubjectTouched(true)
    updateCandidate({ subject: subject === 'physics' ? 'history' : 'physics' })
  }, [subject, updateCandidate])

  const handleFocusSearch = useCallback(() => {
    setShowFavorites(false)
    setDetailSchool(null)
    setTimeout(() => {
      var el = document.getElementById('school-search-input')
      if (el) {
        el.focus()
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }, 40)
  }, [])

  const detailGroups = useMemo(() => {
    const name = detailSchool?.school || detailSchool?._name
    if (!name) return []
    const groups = []
    for (const [key, members] of groupIndex) {
      const first = members[0]
      if ((first.displaySchool || first.school) === name) {
        groups.push({ ...snapshotGroup(members, { targetYear, subject, electives, rank, rankToScoreFor }), favoriteKey: key })
      }
    }
    return groups.sort((a, b) => a.groupCode.localeCompare(b.groupCode))
  }, [detailSchool, groupIndex, targetYear, subject, electives, rank, rankToScoreFor])
  const handleRequestLogin = useCallback((reasonMessage) => {
    setLoginModal({
      open: true,
      notice: typeof reasonMessage === 'string' && reasonMessage.trim()
        ? reasonMessage
        : '登录后免费解锁完整 45 志愿表、梯度风险体检与 Excel/打印导出（已选志愿将自动保留）'
    })
  }, [])

  const handleSignOut = useCallback(async () => {
    if (needsSignOutConfirm({ candidateStatus, status, favoritesCount: favorites.length })) {
      const confirmed = typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm(SIGN_OUT_CONFIRM_MESSAGE)
        : false
      if (!confirmed) return
    }
    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
    } catch (err) {
      window.alert(`退出登录失败：${err?.message || '请稍后重试'}`)
      return
    }
    setShowFavorites(false)
    setDetailSchool(null)
    setShowSidebar(false)
    setUser(null)
    setLoggedIn(false)
  }, [candidateStatus, status, favorites.length])

  const candidateSummary = useMemo(() => ({
    subject,
    subjectLabel: subjectLabels[subject] || subject,
    score: summaryScore || '',
    rank: rank || null,
    estimateBy: estimateBy || null
  }), [subject, summaryScore, rank, estimateBy])

  if (!loggedIn) {
    if (guestMode) {
      return (
        <Suspense fallback={<LazyFallback label="正在加载访客预览…" />}>
          <GuestVolunteerPreview
            targetYear={targetYear}
            presetId={guestPresetId}
            onPresetChange={setGuestPresetId}
            onRequestLogin={(action) => {
              setLoginReason(action || null)
              setGuestMode(false)
            }}
          />
        </Suspense>
      )
    }

    return (
      <Login
        loginReason={loginReason}
        onLogin={() => {
          setLoginReason(null)
          setGuestMode(false)
          setLoggedIn(true)
        }}
        onEnterGuestPreview={() => {
          setLoginReason(null)
          setGuestMode(true)
        }}
      />
    )
  }

  const subjectCounts = candidateCounts[subject] || {}
  const targetCandidateCount = subjectCounts[targetYear] ?? null
  const latestRefYear = Object.keys(subjectCounts)
    .map(Number)
    .filter(Boolean)
    .sort((a, b) => b - a)[0] || null
  const latestRefCount = latestRefYear ? subjectCounts[latestRefYear] : null

  const rankPercentile = (() => {
    const r = Number(rank || 0)
    if (!r || !targetCandidateCount) return '—'
    return `${Math.min(99.99, (r / targetCandidateCount) * 100).toFixed(2)}%`
  })()

  const activeFilterChips = buildActiveFilterChips({
    city, major, publicOnly, noCoop, only985, only211, onlyDoubleFirstClass, admissionLevel, admissionBatch, tuitionCap
  })
  const activeFilterCount = activeFilterChips.length

  return (
    <div className="app-shell">
      {(status === 'saving' || status === 'failed') && (
        <div className="stripe-toast favorites-sync" role={status === 'failed' ? 'alert' : 'status'}>
          <span>{status === 'failed' ? `志愿同步失败${draft.error ? `：${draft.error}` : ''}` : '正在同步志愿清单…'}</span>
          {status === 'failed' && <button type="button" onClick={() => controller.current?.retry?.()}>重试</button>}
        </div>
      )}
      <Sidebar
        favorites={volunteers}
        favoritesSummary={favoritesSummary}
        followCount={follows.filter(f => f.kind === 'school').length}
        onRemoveFavorite={removeFavorite}
        onOpenFavorites={function () { setShowFavorites(true); setShowSidebar(false) }}
        onSelectSchool={handleSelectSchool}
        subject={subject}
        setSubject={subject => { setSubjectTouched(true); updateCandidate({ subject }) }}
        score={score}
        setScore={score => updateCandidate({ score })}
        scoreHint={scoreHint}
        scoreInvalid={scoreState === 'invalid'}
        rank={input}
        setRank={manualRank => updateCandidate({ manualRank })}
        validRank={rank}
        matchedCount={counts.total}
        highlightEntry={highlightEntry}
        entryGuidance={entryGuidance}
        cityFilter={cityFilter}
        setCityFilter={setCityFilter}
        cityIndex={cityIndex}
        major={major}
        setMajor={setMajor}
        publicOnly={publicOnly}
        setPublicOnly={setPublicOnly}
        noCoop={noCoop}
        setNoCoop={setNoCoop}
        only985={only985}
        setOnly985={setOnly985}
        only211={only211}
        setOnly211={setOnly211}
        onlyDoubleFirstClass={onlyDoubleFirstClass}
        setOnlyDoubleFirstClass={setOnlyDoubleFirstClass}
        admissionLevel={admissionLevel}
        setAdmissionLevel={setAdmissionLevel}
        admissionBatch={admissionBatch}
        setAdmissionBatch={setAdmissionBatch}
        admissionLevelCounts={admissionDataCounts.levels}
        admissionBatchCounts={admissionDataCounts.batches}
        admissionDataNotice={admissionDataNotice}
        tuitionCap={tuitionCap}
        setTuitionCap={setTuitionCap}
        electives={electives}
        setElectives={electives => updateCandidate({ electives })}
        candidateStatus={candidateStatus}
        targetYear={targetYear}
        rankHint={hint}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={handleResetFilters}
        showSidebar={showSidebar}
        onCloseSidebar={function () { setShowSidebar(false) }}
        onClearCandidateInfo={handleClearCandidateInfo}
        onApplyAndViewResults={function () {
          if (!rank) {
            guideToRankInput()
            return
          }
          setShowSidebar(false)
          handleJumpToSection('results')
        }}
        userEmail={user?.email || ''}
        onSignOut={handleSignOut}
      />

      <div className="workspace-shell">
        {favoritesStatus === 'cached' && (
          <p role="status">云端收藏加载失败，当前显示本地缓存，修改暂不会保存。</p>
        )}
        <StripeTopNav
          favoritesCount={volunteers.length}
          favoritesSummary={favoritesSummary}
          counts={counts}
          dataStatus={offline.status}
          emptyState={emptyState}
          subject={subject}
          score={summaryScore}
          rank={rank}
          estimateBy={estimateBy}
          onOpenFavorites={function () { setShowFavorites(true); setDetailSchool(null) }}
          onGoHome={handleGoHome}
          onSelectSchool={handleSelectSchool}
          onJumpToSection={handleJumpToSection}
          onApplyPreset={handleApplyPreset}
          onFocusSearch={handleFocusSearch}
          onToggleSidebar={function () { setShowSidebar(function (v) { return !v }) }}
          showSidebar={showSidebar}
          highlightEntry={highlightEntry}
          isSubView={Boolean(showFavorites || detailSchool)}
          targetYear={targetYear}
          userEmail={user?.email || ''}
          onSignOut={handleSignOut}
        />

        <main className="workspace">
          {(showFavorites || !canExport || candidateStatus === 'unsaved') && (
            <div className="draft-status" role="status" data-warning={unsaved || status === 'offline'}>
              {candidateStatus === 'unsaved' && user && '考生信息未保存，请检查浏览器存储设置。'}
              {(showFavorites || !canExport) && draftMessages[status]}
              {(status === 'offline' || status === 'failed') && (
                <button type="button" onClick={() => controller.current.retry()}>重试</button>
              )}
            </div>
          )}
          {/* Architectural vertical guide rails inspired by stripe.com */}
          <div className="stripe-guide-rails" aria-hidden="true">
            <span /><span /><span /><span />
          </div>

          {(showFavorites || detailSchool) && (
            <div className="stripe-subview-bar">
              <button
                type="button"
                className="stripe-back-pill"
                onClick={handleGoHome}
                disabled={exiting}
              >
                <ArrowLeft size={14} />
                <span>返回推荐工作台</span>
              </button>
              <span className="stripe-subview-crumb">
                {showFavorites ? '自选志愿清单' : `院校详情 · ${detailSchool?.school || ''}`}
              </span>
            </div>
          )}

          <div
            key={showFavorites ? 'fav' : (detailSchool ? 'detail' : 'main')}
            className={'workspace-content' + (exiting ? ' exiting' : '')}
          >
            {showFavorites ? (
              <Suspense fallback={<LazyFallback label="正在加载志愿工作台…" />}>
                <FavoritesPage
                  favorites={currentVolunteers}
                  follows={follows}
                  favoritesSummary={favoritesSummary}
                  onRetry={favoritesStatus === 'error' ? () => controller.current?.retry?.() : undefined}
                  isLoggedIn={Boolean(user)}
                  canExport={canExport}
                  onRequestLogin={handleRequestLogin}
                  candidateSummary={candidateSummary}
                  onRemove={removeFavorite}
                  onReorder={reorderFavorites}
                  onClear={clearFavorites}
                  onSort={sortFavorites}
                  onSelectSchool={handleSelectSchool}
                  onFavorite={handleFavorite}
                  isFavorited={isFavorited}
                  targetYear={targetYear}
                />
              </Suspense>
            ) : detailSchool ? (
              <>
                <SchoolSearch
                  schools={schools}
                  onSelectSchool={setDetailSchool}
                  onFavorite={handleFavorite}
                  isFavorited={isFavorited}
                />
                <section className="detail-card" ref={detailRef}>
                  <div className="detail-card-head">
                    <div>
                      <p className="stripe-eyebrow">Admissions Telemetry</p>
                      <h2>院校历年投档与预测分析</h2>
                    </div>
                  </div>
                  <p className="rank-auto-hint">{hint}</p>
                  <Suspense fallback={<LazyFallback label="正在加载院校详情…" />}>
                    <SchoolDetail
                      key={detailSchool.school + ':' + subject}
                      school={schoolMap.get(detailSchool.school) || detailSchool}
                      subject={subject}
                      targetYear={targetYear}
                      rank={rank}
                      rankToScore={rankToScoreFor(subject)}
                      electives={electives}
                      groups={detailGroups}
                      onFavorite={handleFavorite}
                      isFavorited={isFavorited}
                    />
                  </Suspense>
                </section>
              </>
            ) : (
              <>
                {/* Mobile First-Screen Candidate Quick-Entry Card (visible on <= 768px) */}
                <MobileCandidateCard
                  cardRef={mobileCandidateRef}
                  subject={subject}
                  setSubject={subject => { setSubjectTouched(true); updateCandidate({ subject }) }}
                  electives={electives}
                  setElectives={electives => updateCandidate({ electives })}
                  score={score}
                  setScore={score => updateCandidate({ score })}
                  scoreInvalid={scoreState === 'invalid'}
                  scoreHint={scoreHint}
                  rankInput={input}
                  setRank={manualRank => updateCandidate({ manualRank })}
                  rank={rank}
                  rankHint={hint}
                  counts={counts}
                  activeFilterCount={activeFilterCount}
                  highlightEntry={highlightEntry}
                  entryGuidance={entryGuidance}
                  onOpenSidebar={() => setShowSidebar(true)}
                  onPrimaryAction={() => {
                    if (!rank) {
                      guideToRankInput()
                      return
                    }
                    handleJumpToSection('results')
                  }}
                />

                {/* Stripe Flowing WebGL Mesh Gradient Hero Banner */}
                <section className="stripe-hero-banner">
                  <div className="stripe-hero-bg" aria-hidden="true">
                    <div className="stripe-hero-wave-clip">
                      <StripeGradientCanvas variant="hero" />
                    </div>
                    <div className="stripe-hero-hairline stripe-hero-hairline--top" />
                    <div className="stripe-hero-hairline stripe-hero-hairline--bottom" />
                  </div>

                  <div className="stripe-hero-grid">
                    <div className="stripe-hero-copy">
                      <div className="stripe-hero-eyebrow-pill">
                        <Sparkles size={12} />
                        <span>全省排位前</span>
                        <strong className="tabular-nums">{rankPercentile}</strong>
                        <span className="stripe-pill-dot" />
                        <span>
                          {targetCandidateCount != null
                            ? `${targetYear} ${subjectLabels[subject]} ${formatNumber(targetCandidateCount)} 考生`
                            : `${targetYear} ${subjectLabels[subject]}基数待公布${latestRefCount != null ? `（${latestRefYear}参考 ${formatNumber(latestRefCount)}）` : ''}`}
                        </span>
                      </div>

                      {/* Stripe Dual-Layer Title Architecture (background solid + foreground blend) */}
                      <div className="stripe-dual-title-wrap">
                        <h1 className="stripe-hero-title stripe-hero-title--bg">
                          广东省高考志愿<br />智能推演基础设施
                        </h1>
                        <h1 className="stripe-hero-title stripe-hero-title--fg" aria-hidden="true">
                          广东省高考志愿<br />智能推演基础设施
                        </h1>
                      </div>

                      <p className="stripe-hero-lead">
                        {dataReady
                          ? '融合 2021–2024 历年投档位次与一分一段等效换算，用可视化概率分层帮你在几分钟内构建稳健的「冲 · 稳 · 保」志愿组合。'
                          : '真实录取数据尚未就绪，暂不展示推荐与梯度信息。'}
                      </p>

                      <div className="stripe-hero-actions">
                        <button
                          type="button"
                          className="stripe-cta-primary"
                          onClick={() => handleJumpToSection('results')}
                        >
                          <span>查看智能推荐</span>
                          <HoverArrow />
                        </button>
                        <button
                          type="button"
                          className="stripe-cta-secondary"
                          onClick={handleFocusSearch}
                        >
                          <span>检索目标院校</span>
                          <HoverArrow />
                        </button>
                      </div>
                    </div>

                    {/* Floating Stripe Live Telemetry Glass Card */}
                    <div className="stripe-hero-telemetry-card">
                      <div className="stripe-telemetry-head">
                        <span className="stripe-telemetry-label">实时匹配引擎</span>
                        <span className="stripe-telemetry-status">
                          {!counts.label && <span className="stripe-live-dot" />}
                          {counts.label || '实时响应'}
                        </span>
                      </div>
                      <div className="stripe-telemetry-main">
                        <span className="stripe-telemetry-caption">当前全省排位</span>
                        {rank ? (
                          <div className="stripe-telemetry-big">
                            <RollingNumber value={rank} formatter={formatNumber} />
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="stripe-telemetry-empty-cta"
                            onClick={() => guideToRankInput()}
                          >
                            <span>未填排位 · 点击填写</span>
                            <HoverArrow size={0.9} />
                          </button>
                        )}
                      </div>
                      <div className="stripe-telemetry-tiers">
                        <button type="button" className="stripe-mini-tier chong" onClick={() => handleJumpToSection('results', '冲')}>
                          <span>冲刺 · 冲</span>
                          <strong><RollingNumber value={counts.chong ?? '—'} /></strong>
                        </button>
                        <button type="button" className="stripe-mini-tier wen" onClick={() => handleJumpToSection('results', '稳')}>
                          <span>稳妥 · 稳</span>
                          <strong><RollingNumber value={counts.wen ?? '—'} /></strong>
                        </button>
                        <button type="button" className="stripe-mini-tier bao" onClick={() => handleJumpToSection('results', '保')}>
                          <span>保底 · 保</span>
                          <strong><RollingNumber value={counts.bao ?? '—'} /></strong>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Quick Command-style School Search */}
                <SchoolSearch
                  schools={schools}
                  onSelectSchool={setDetailSchool}
                  onFavorite={handleFavorite}
                  isFavorited={isFavorited}
                />

                {/* Core 3-Column Recommendation Results (Primary Functional Surface) */}
                <section className="result-section" ref={resultGridRef}>
                  <div className="stripe-section-header compact">
                    <div>
                      <p className="stripe-eyebrow">Recommendation Matrix</p>
                      <h2 className="stripe-section-title">
                        冲稳保智能推荐清单
                        {dataReady && <InfoTooltip label="推荐说明" content={RECOMMEND_INFO} />}
                        <span className={`stripe-title-count tabular-nums${emptyState ? ` is-${emptyState.type}` : ''}`}>
                          {emptyState ? emptyState.countLabel : (counts.label || `${counts.total} 所匹配院校`)}
                        </span>
                      </h2>
                    </div>
                    <p className="stripe-section-hint">
                      {dataReady
                        ? `点击任意院校卡片查看历年排位趋势与 ${targetYear} 预测曲线（基于 2021–2024 历史数据估算）`
                        : '真实录取数据尚未就绪，暂不展示预测与梯度信息。'}
                    </p>
                  </div>

                  <ActiveFilterBar
                    subject={subject}
                    subjectTouched={subjectTouched}
                    onSwitchSubject={handleSwitchSubject}
                    chips={activeFilterChips}
                    onClearChip={handleClearFilterChip}
                    onResetFilters={handleResetActiveFilters}
                  />

                  {hasTuitionCap && (
                    <p className="tuition-cap-summary" role="status">
                      已设置每学年学费上限 {formatNumber(Number(tuitionCap))} 元：预算内 {counts.total} 所院校
                      {tuitionPendingDeduped.length > 0 && `，另有 ${tuitionPendingDeduped.length} 个专业组学费待核实（未计入预算内）`}。
                    </p>
                  )}

                  {offline.status === 'ready' && uncoveredCities.length > 0 && (
                    <div className="empty-state-box" role="status" style={{ marginBottom: '16px' }}>
                      <p className="empty-text">
                        无覆盖：当前科类暂无「{uncoveredCities.join('、')}」的院校数据（当前覆盖 {cityIndex.totalCities} 个地市 · {cityIndex.totalSchools} 所院校）。请改选有覆盖的城市或切换科类。
                      </p>
                    </div>
                  )}

                  {admissionDataNotice && (
                    <div className="empty-state-box admission-data-box" role="status" style={{ marginBottom: '16px' }}>
                      <p className="empty-text">{admissionDataNotice}</p>
                    </div>
                  )}

                  {emptyState ? (
                    <RecommendationEmptyState
                      state={emptyState}
                      onResetFilters={handleResetFilters}
                      onClearMajor={handleClearMajor}
                      onRelaxCoop={handleRelaxCoop}
                      onRetryData={handleRetryData}
                      onFocusRank={guideToRankInput}
                      onClearRank={handleClearRankInput}
                      onFocusSearch={handleFocusSearch}
                    />
                  ) : !admissionDataNotice && (
                    <>
                      {/* Mobile Sliding Indicator Tabs */}
                      <div className="mobile-tabs" ref={mobileTabsRef}>
                        <div className="mobile-tabs-slider" style={mobileTabIndicator} aria-hidden="true" />
                        {['冲', '稳', '保'].map((tier) => (
                          <button
                            key={tier}
                            type="button"
                            data-active={activeTab === tier ? 'true' : 'false'}
                            className={`mobile-tab ${activeTab === tier ? 'active' : ''}`}
                            onClick={() => setActiveTab(tier)}
                          >
                            <span className={`badge ${tier}`}>{tier}</span>
                            <span className="mobile-tab-count tabular-nums">{grouped[tier].length}</span>
                          </button>
                        ))}
                      </div>

                      <p className="rank-auto-hint" role="status">{hint}</p>

                      <div className="result-grid">
                        <div className="desktop-columns">
                          <ResultColumn title="冲" items={grouped.冲} onSelectSchool={handleSelectSchool} onFavorite={handleFavorite} isFavorited={isFavorited} hasActiveFilters={hasActiveFilters} onResetFilters={handleResetFilters} />
                          <ResultColumn title="稳" items={grouped.稳} onSelectSchool={handleSelectSchool} onFavorite={handleFavorite} isFavorited={isFavorited} hasActiveFilters={hasActiveFilters} onResetFilters={handleResetFilters} />
                          <ResultColumn title="保" items={grouped.保} onSelectSchool={handleSelectSchool} onFavorite={handleFavorite} isFavorited={isFavorited} hasActiveFilters={hasActiveFilters} onResetFilters={handleResetFilters} />
                        </div>

                        <div className="mobile-column">
                          {activeTab === '冲' && <ResultColumn title="冲" items={grouped.冲} onSelectSchool={handleSelectSchool} onFavorite={handleFavorite} isFavorited={isFavorited} hasActiveFilters={hasActiveFilters} onResetFilters={handleResetFilters} />}
                          {activeTab === '稳' && <ResultColumn title="稳" items={grouped.稳} onSelectSchool={handleSelectSchool} onFavorite={handleFavorite} isFavorited={isFavorited} hasActiveFilters={hasActiveFilters} onResetFilters={handleResetFilters} />}
                          {activeTab === '保' && <ResultColumn title="保" items={grouped.保} onSelectSchool={handleSelectSchool} onFavorite={handleFavorite} isFavorited={isFavorited} hasActiveFilters={hasActiveFilters} onResetFilters={handleResetFilters} />}
                        </div>
                      </div>
                    </>
                  )}
                  {hasTuitionCap && tuitionPendingDeduped.length > 0 && (
                    <TuitionPendingSection
                      items={tuitionPendingDeduped}
                      onSelectSchool={handleSelectSchool}
                      onFavorite={handleFavorite}
                      isFavorited={isFavorited}
                    />
                  )}
                </section>

                {/* Pillar 4A: Scroll-Linked Sticky Interactive Showcase */}
                <Suspense fallback={<LazyFallback label="正在加载首页推演区…" />}>
                  <StripeShowcaseSection
                    reference={reference}
                    subject={subject}
                    score={summaryScore}
                    rank={rank}
                    city={cityFilter}
                    major={major}
                    electives={electives}
                    publicOnly={publicOnly}
                    noCoop={noCoop}
                    only985={only985}
                    only211={only211}
                    onlyDoubleFirstClass={onlyDoubleFirstClass}
                    admissionLevel={admissionLevel}
                    admissionBatch={admissionBatch}
                    tuitionCap={tuitionCap}
                    grouped={grouped}
                    statusLabel={counts.label}
                    favorites={currentVolunteers}
                    follows={follows}
                    favoritesSummary={favoritesSummary}
                    emptyState={emptyState}
                    onResetFilters={handleResetFilters}
                    onClearMajor={handleClearMajor}
                    onRelaxCoop={handleRelaxCoop}
                    onRetryData={handleRetryData}
                    onFocusRank={guideToRankInput}
                    onClearRank={handleClearRankInput}
                    onFocusSearch={handleFocusSearch}
                    onSelectSchool={handleSelectSchool}
                    onOpenFavorites={() => setShowFavorites(true)}
                    onJumpToResults={() => handleJumpToSection('results')}
                  />
                </Suspense>
              </>
            )}
          </div>
        </main>
      </div>

      {loginModal.open && (
        <Login
          mode="modal"
          notice={loginModal.notice}
          onLogin={() => {
            setLoggedIn(true)
            setLoginModal({ open: false, notice: '' })
          }}
          onClose={() => setLoginModal({ open: false, notice: '' })}
        />
      )}
    </div>
  )
}
