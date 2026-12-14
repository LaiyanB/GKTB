import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, ArrowLeft, RotateCcw, SlidersHorizontal, Sparkles, X } from 'lucide-react'

import { candidateCounts, subjectLabels } from './data'
import { classifyRecord, DEFAULT_TARGET_YEAR, forecastRecord, formatNumber } from './utils/predict'
import { matchesElectives } from './utils/electives'
import { adaptAdmissions } from './utils/adaptAdmissions'
import { buildRegionIndex } from './utils/regionOptions'
import {
  computeFilterRecovery,
  DEFAULT_FILTERS,
  evaluateRecommendations,
  formatRegionText,
  prepareSubjectRecords
} from './utils/filterRecovery'
import {
  buildFavoriteKey,
  isSameFavorite,
  normalizeFavoriteEntry,
  normalizeFavoritesList,
  readStoredFavorites,
  syncFavoritesIncrementally,
  writeStoredFavorites
} from './utils/favoritesSync'
import { useOfflineAdmissions } from './hooks/useOfflineAdmissions'
import { candidateResult, editCandidate, initialCandidate } from './utils/scoreReference.js'
import { useScoreSegments } from './hooks/useScoreSegments'
import Login from './components/Login'
import Sidebar from './components/Sidebar'
import ResultColumn from './components/ResultColumn'
import InfoTooltip from './components/InfoTooltip'
import FavoritesPage from './components/FavoritesPage'
import SchoolSearch, { SchoolDetail } from './components/SchoolSearch'
import StripeTopNav from './components/StripeTopNav'
import StripeGradientCanvas from './components/StripeGradientCanvas'
import StripeShowcaseSection from './components/StripeShowcaseSection'
import StripeDataViz3D from './components/StripeDataViz3D'
import { HoverArrow, RollingNumber, useSlidingIndicator } from './components/StripePrimitives'
import { supabase } from './supabase'

const RECOMMEND_INFO = (
  <span className="info-tooltip-list">
    <span className="info-tooltip-item"><strong>预测排位</strong>：按近 4 年真实最低排位（越近权重越高）与冷热趋势估算。</span>
    <span className="info-tooltip-item"><strong>录取概率</strong>：由等效分差换算的相对把握参考，不构成录取承诺。</span>
  </span>
)

export default function App() {
  const [loggedIn, setLoggedIn] = useState(false)
  const [candidate, setCandidate] = useState(initialCandidate)
  const { subject, score } = candidate
  const [province, setProvince] = useState('不限')
  const [city, setCity] = useState('不限')
  const [major, setMajor] = useState('')
  const [publicOnly, setPublicOnly] = useState(false)
  const [noCoop, setNoCoop] = useState(true)
  const [only985, setOnly985] = useState(false)
  const [only211, setOnly211] = useState(false)
  const [onlyDoubleFirstClass, setOnlyDoubleFirstClass] = useState(false)
  const [electives, setElectives] = useState([])
  const [favorites, setFavorites] = useState([])
  const [user, setUser] = useState(null)
  const [showFavorites, setShowFavorites] = useState(false)
  const [exiting, setExiting] = useState(false)
  const [showSidebar, setShowSidebar] = useState(false)
  const [detailSchool, setDetailSchool] = useState(null)
  const [schoolMap, setSchoolMap] = useState({})
  const [activeTab, setActiveTab] = useState('冲')
  const detailRef = useRef(null)
  const resultGridRef = useRef(null)
  const mobileTabsRef = useRef(null)
  const prevRank = useRef(null)
  const hydratedUserIdRef = useRef(null)
  const favoritesDirtyRef = useRef(false)
  const favoritesLoadSeqRef = useRef(0)
  const favoritesSyncQueueRef = useRef(Promise.resolve())

  // 从 Supabase 安全加载当前用户的收藏（加 hydrated 门控、区分加载失败与确认为空、按账号隔离缓存）
  async function loadUserFavorites(expectedUser) {
    const loadSeq = ++favoritesLoadSeqRef.current
    try {
      var activeUser = expectedUser || null
      if (!activeUser) {
        var { data, error } = await supabase.auth.getUser()
        if (error || !data.user) return
        activeUser = data.user
      }
      if (loadSeq !== favoritesLoadSeqRef.current) return

      var uid = activeUser.id
      // 在云端读取完成前，禁止把初始空数组或上一个账号的数据回写到当前账号
      hydratedUserIdRef.current = null
      favoritesDirtyRef.current = false
      setUser(activeUser)

      var fav = await supabase.from('favorites').select('*').eq('user_id', uid)
      if (loadSeq !== favoritesLoadSeqRef.current) return

      if (fav.error) {
        // 查询失败时绝不将云端视为“空列表”，仅用该用户本地缓存展示并禁止覆盖远端
        console.error('加载云端收藏失败，已保留云端数据不覆盖', fav.error)
        var fallbackLocal = readStoredFavorites(localStorage, uid)
        if (fallbackLocal.source === 'user' && fallbackLocal.items.length > 0) {
          setFavorites(fallbackLocal.items)
        }
        return
      }

      if (Array.isArray(fav.data) && fav.data.length > 0) {
        var normalizedServer = normalizeFavoritesList(fav.data, { targetYear })
        setFavorites(normalizedServer)
        writeStoredFavorites(localStorage, uid, normalizedServer)
        hydratedUserIdRef.current = uid
        return
      }

      // 云端确认成功且为空时，才检查该用户本地缓存或旧版缓存，并安全补写（绝不先删后写）
      var cached = readStoredFavorites(localStorage, uid)
      if (cached.items.length > 0) {
        var normalizedCached = normalizeFavoritesList(cached.items, { targetYear })
        setFavorites(normalizedCached)
        writeStoredFavorites(localStorage, uid, normalizedCached)
        hydratedUserIdRef.current = uid
        queueFavoritesSync(uid, normalizedCached)
      } else {
        setFavorites([])
        hydratedUserIdRef.current = uid
      }
    } catch (e) {
      console.error('加载收藏失败', e)
    }
  }

  function queueFavoritesSync(uid, items) {
    const snapshot = Array.isArray(items) ? items.slice() : []
    favoritesSyncQueueRef.current = favoritesSyncQueueRef.current
      .then(async function () {
        const res = await syncFavoritesIncrementally(supabase, uid, snapshot)
        if (!res.ok) {
          console.error('增量同步收藏失败（已中止后续删除以防数据丢失）', res.stage, res.error)
        }
      })
      .catch(function (err) {
        console.error('收藏同步队列异常', err)
      })
  }

  useEffect(function () {
    // 加载完成且产生明确用户编辑前，严禁覆盖 localStorage 或 Supabase
    if (!user || hydratedUserIdRef.current !== user.id) return
    writeStoredFavorites(localStorage, user.id, favorites)
    if (!favoritesDirtyRef.current) return
    favoritesDirtyRef.current = false
    queueFavoritesSync(user.id, favorites)
  }, [favorites, user])

  useEffect(function () {
    if (detailSchool && detailRef.current) {
      detailRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [detailSchool])

  useEffect(function checkSession() {
    supabase.auth.getSession().then(function (result) {
      if (result.data.session) {
        setLoggedIn(true)
        loadUserFavorites(result.data.session.user)
      }
    })

    var { data: listener } = supabase.auth.onAuthStateChange(function (event, session) {
      setLoggedIn(!!session)
      if (session) {
        loadUserFavorites(session.user)
      } else {
        favoritesLoadSeqRef.current += 1
        hydratedUserIdRef.current = null
        favoritesDirtyRef.current = false
        setUser(null)
        setFavorites([])
      }
    })

    return function () {
      if (listener && listener.subscription) listener.subscription.unsubscribe()
    }
  }, [])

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

  const targetYear = DEFAULT_TARGET_YEAR
  const offline = useOfflineAdmissions()
  const { reference, status: segStatus } = useScoreSegments(subject, targetYear)
  const updateCandidate = patch => setCandidate(state => editCandidate(state, patch, reference.exact))
  const { rank, input, hint } = candidateResult(candidate, reference, segStatus)
  const rankToScoreFor = useCallback(subj => subj === subject ? reference.equivalentScore : null,
    [subject, reference])

  useEffect(function scrollToResultsOnRankChange() {
    if (rank && prevRank.current !== rank && window.innerWidth <= 640 && resultGridRef.current) {
      resultGridRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    prevRank.current = rank
  }, [rank])

  useEffect(function loadSchoolMap() {
    fetch('/data/school-summary.json')
      .then(function (r) { return r.json() })
      .then(function (data) {
        var map = {}
        var list = Array.isArray(data.records) ? data.records : []
        list.forEach(function (s) { map[s.school] = s })
        setSchoolMap(map)
      })
      .catch(function () {})
  }, [])

  // 严格隔离真实数据与加载/失败/空库状态：绝不静默回退到示例数据参与正式推荐或志愿收藏
  const sourceRecords = useMemo(() => {
    if (offline.status !== 'ready') return []
    return adaptAdmissions(offline.records)
  }, [offline.status, offline.records])

  const regionIndex = useMemo(
    () => buildRegionIndex(sourceRecords, subject),
    [sourceRecords, subject]
  )
  const provinceOptions = regionIndex.provinceOptions
  const cityOptions = useMemo(
    () => regionIndex.getCityOptions(province),
    [regionIndex, province]
  )

  useEffect(() => {
    if (sourceRecords.length === 0) return
    if (province !== '不限' && !provinceOptions.includes(province)) {
      setProvince('不限')
      setCity('不限')
      return
    }
    if (city !== '不限' && !cityOptions.includes(city)) {
      setCity('不限')
    }
  }, [sourceRecords.length, provinceOptions, cityOptions, province, city])

  const handleProvinceChange = useCallback((nextProvince) => {
    setProvince(nextProvince)
    setCity('不限')
  }, [])

  const filters = useMemo(() => ({
    province,
    city,
    major,
    publicOnly,
    noCoop,
    only985,
    only211,
    onlyDoubleFirstClass
  }), [province, city, major, publicOnly, noCoop, only985, only211, onlyDoubleFirstClass])

  const preparedRecords = useMemo(() => {
    const toScore = rankToScoreFor(subject)
    return prepareSubjectRecords({
      records: sourceRecords,
      subject,
      rank,
      targetYear,
      rankToScore: toScore,
      electives
    })
  }, [sourceRecords, subject, rank, targetYear, rankToScoreFor, electives])

  const { grouped, counts } = useMemo(
    () => evaluateRecommendations(preparedRecords, filters),
    [preparedRecords, filters]
  )

  const recovery = useMemo(() => {
    if (!rank || offline.status !== 'ready' || counts.total > 0) {
      return { tier: 'none', currentCount: counts.total, suggestions: [] }
    }
    return computeFilterRecovery({
      preparedRecords,
      subject,
      rank,
      targetYear,
      rankToScore: rankToScoreFor(subject),
      electives,
      filters
    })
  }, [rank, offline.status, counts.total, preparedRecords, subject, targetYear, rankToScoreFor, electives, filters])

  const mobileTabIndicator = useSlidingIndicator(mobileTabsRef, activeTab, [counts.chong, counts.wen, counts.bao])

  function toggleFavorite(item) {
    var normalized = normalizeFavoriteEntry(item, { targetYear })
    if (!normalized) return
    favoritesDirtyRef.current = true
    setFavorites(function (current) {
      var exists = current.some(function (entry) { return isSameFavorite(entry, normalized) })
      if (exists) return current.filter(function (entry) { return !isSameFavorite(entry, normalized) })
      return [...current, normalized]
    })
  }

  function removeFavorite(target, majorName) {
    favoritesDirtyRef.current = true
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
    favoritesDirtyRef.current = true
    setFavorites(function (current) {
      var copy = current.slice()
      var item = copy.splice(fromIndex, 1)[0]
      copy.splice(toIndex, 0, item)
      return copy
    })
  }

  function sortFavorites() {
    favoritesDirtyRef.current = true
    setFavorites(function (current) {
      var levelOrder = { '冲': 0, '稳': 1, '保': 2 }
      var copy = current.slice()
      copy.sort(function (a, b) {
        var la = levelOrder[a.level] ?? 9
        var lb = levelOrder[b.level] ?? 9
        if (la !== lb) return la - lb
        return (a.predictedRank || 999999) - (b.predictedRank || 999999)
      })
      return copy
    })
  }

  function clearFavorites() {
    favoritesDirtyRef.current = true
    setFavorites([])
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
    var school = schoolMap[schoolName]
    setShowFavorites(false)
    if (school) {
      setDetailSchool({ ...school, _name: schoolName })
    } else {
      // Fallback when offline summary hasn't loaded a record
      var matched = sourceRecords.find(function (r) {
        return (r.displaySchool || r.school) === schoolName
      })
      if (matched) {
        var displayName = matched.displaySchool || matched.school
        setDetailSchool({
          school: displayName,
          _name: displayName,
          province: matched.province || '',
          city: matched.city || '',
          is_985: matched.is985,
          is_211: matched.is211,
          is_double_first_class: matched.isDoubleFirstClass,
          subjects: {
            [matched.subject]: Object.keys(matched.ranks || {}).reduce(function (acc, yr) {
              acc[yr] = { min_rank: matched.ranks[yr], min_score: matched.scores && matched.scores[yr] }
              return acc
            }, {})
          }
        })
      }
    }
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

  const handleJumpToSection = useCallback((section, tier) => {
    setShowFavorites(false)
    setDetailSchool(null)
    if (tier) setActiveTab(tier)
    setTimeout(() => {
      if (section === 'results' && resultGridRef.current) {
        resultGridRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
      } else if (section === 'showcase') {
        document.getElementById('stripe-showcase')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      } else if (section === 'dataviz') {
        document.getElementById('stripe-dataviz')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }, 40)
  }, [])

  const applyFilterState = useCallback((nextFilters) => {
    setProvince(nextFilters.province)
    setCity(nextFilters.city)
    setMajor(nextFilters.major)
    setPublicOnly(nextFilters.publicOnly)
    setNoCoop(nextFilters.noCoop)
    setOnly985(nextFilters.only985)
    setOnly211(nextFilters.only211)
    setOnlyDoubleFirstClass(nextFilters.onlyDoubleFirstClass)
  }, [])

  const resetOptionalFilters = useCallback(() => {
    applyFilterState(DEFAULT_FILTERS)
  }, [applyFilterState])

  const handleApplyRecovery = useCallback((suggestion) => {
    applyFilterState(suggestion.nextFilters)
    if (suggestion.counts) {
      if (suggestion.counts.chong > 0) setActiveTab('冲')
      else if (suggestion.counts.wen > 0) setActiveTab('稳')
      else if (suggestion.counts.bao > 0) setActiveTab('保')
    }
  }, [applyFilterState])

  const handleApplyPreset = useCallback((preset) => {
    setShowFavorites(false)
    setDetailSchool(null)
    if (preset === '985_211') {
      setOnly211(true)
      setOnlyDoubleFirstClass(false)
      setOnly985(false)
      setProvince('不限')
      setCity('不限')
      setMajor('')
    } else if (preset === 'guangzhou') {
      setProvince('广东')
      setCity('广州')
      setPublicOnly(true)
      setNoCoop(true)
      setOnly985(false)
      setOnly211(false)
      setOnlyDoubleFirstClass(false)
    } else if (preset === 'shenzhen') {
      setProvince('广东')
      setCity('深圳')
      setOnly985(false)
      setOnly211(false)
      setOnlyDoubleFirstClass(false)
    } else if (preset === 'cs_ai') {
      setMajor('计算机')
    } else if (preset === 'reset') {
      applyFilterState(DEFAULT_FILTERS)
      setElectives([])
    }
    setTimeout(() => {
      resultGridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  }, [applyFilterState])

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

  var detailMajors = useMemo(function () {
    if (!detailSchool || !detailSchool._name) return []
    var name = detailSchool._name
    var finalPool = sourceRecords.filter(r => (r.displaySchool || r.school) === name)
    var out = []
    for (var i = 0; i < finalPool.length; i++) {
      var r = finalPool[i]
      var f = forecastRecord(r, targetYear)
      var eligible = r.isCurrentActive && r.subject === subject && matchesElectives(r.requirement, electives)
      var c = eligible ? classifyRecord(rank, f.predictedRank, rankToScoreFor(r.subject)) : { level: null }
      out.push({
        id: r.id,
        isCurrentActive: r.isCurrentActive,
        latestYear: r.latestYear,
        subject: r.subject,
        campus: r.campus || '',
        group: r.group,
        requirement: r.requirement || '',
        major: r.major,
        direction: r.direction,
        ranks: { ...(r.ranks || {}) },
        scores: { ...(r.scores || {}) },
        predictedRank: f.predictedRank,
        hasPrediction: f.hasPrediction,
        predictedRate: f.predictedRate,
        level: c.level
      })
    }
    return out.sort(function (a, b) {
      if (a.subject !== b.subject) return a.subject === 'physics' ? -1 : 1
      return (a.predictedRank ?? Infinity) - (b.predictedRank ?? Infinity)
    })
  }, [detailSchool, sourceRecords, rank, rankToScoreFor, subject, electives])

  if (!loggedIn) return <Login onLogin={() => setLoggedIn(true)} />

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

  const regionText = formatRegionText(province, city)
  const majorTrimmed = major.trim()
  const activeFilterChips = [
    regionText
      ? {
          key: 'region',
          label: regionText,
          isDefault: false,
          onClear: () => { setProvince('不限'); setCity('不限') }
        }
      : null,
    majorTrimmed
      ? {
          key: 'major',
          label: `专业：${majorTrimmed}`,
          isDefault: false,
          onClear: () => setMajor('')
        }
      : null,
    publicOnly
      ? { key: 'publicOnly', label: '只看公办', isDefault: false, onClear: () => setPublicOnly(false) }
      : null,
    only985
      ? { key: 'only985', label: '只看 985', isDefault: false, onClear: () => setOnly985(false) }
      : null,
    only211
      ? { key: 'only211', label: '只看 211', isDefault: false, onClear: () => setOnly211(false) }
      : null,
    onlyDoubleFirstClass
      ? { key: 'onlyDoubleFirstClass', label: '只看双一流', isDefault: false, onClear: () => setOnlyDoubleFirstClass(false) }
      : null,
    noCoop
      ? { key: 'noCoop', label: '已排除中外合作', isDefault: true, onClear: () => setNoCoop(false) }
      : null
  ].filter(Boolean)
  const hasExtraFilters = Boolean(
    regionText || majorTrimmed || publicOnly || only985 || only211 || onlyDoubleFirstClass
  )

  return (
    <div className="app-shell">
      <Sidebar
        favorites={favorites}
        onRemoveFavorite={removeFavorite}
        onOpenFavorites={function () { setShowFavorites(true); setShowSidebar(false) }}
        onSelectSchool={handleSelectSchool}
        subject={subject}
        setSubject={subject => updateCandidate({ subject })}
        score={score}
        setScore={score => updateCandidate({ score })}
        rank={input}
        setRank={manualRank => updateCandidate({ manualRank })}
        province={province}
        setProvince={handleProvinceChange}
        provinceOptions={provinceOptions}
        city={city}
        setCity={setCity}
        cityOptions={cityOptions}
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
        electives={electives}
        setElectives={setElectives}
        targetYear={targetYear}
        rankHint={hint}
        showSidebar={showSidebar}
        onCloseSidebar={function () { setShowSidebar(false) }}
      />

      <div className="workspace-shell">
        <StripeTopNav
          favoritesCount={favorites.length}
          counts={counts}
          subject={subject}
          score={score}
          rank={rank}
          onOpenFavorites={function () { setShowFavorites(true); setDetailSchool(null) }}
          onGoHome={handleGoHome}
          onSelectSchool={handleSelectSchool}
          onJumpToSection={handleJumpToSection}
          onApplyPreset={handleApplyPreset}
          onFocusSearch={handleFocusSearch}
          onToggleSidebar={function () { setShowSidebar(function (v) { return !v }) }}
          isSubView={Boolean(showFavorites || detailSchool)}
          targetYear={targetYear}
        />

        <main className="workspace">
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
              <FavoritesPage
                favorites={favorites}
                onRemove={removeFavorite}
                onReorder={reorderFavorites}
                onClear={clearFavorites}
                onSort={sortFavorites}
                onSelectSchool={handleSelectSchool}
                onFavorite={toggleFavorite}
                isFavorited={isFavorited}
                targetYear={targetYear}
              />
            ) : detailSchool ? (
              <>
                <SchoolSearch
                  onSelectSchool={function (schoolObj) { setDetailSchool({ ...schoolObj, _name: schoolObj.school }) }}
                  onFavorite={toggleFavorite}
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
                  <SchoolDetail school={detailSchool} majors={detailMajors} targetYear={targetYear} onClose={function () { setDetailSchool(null) }} />
                </section>
              </>
            ) : (
              <>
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
                        融合 2021–2024 历年投档位次与一分一段等效换算，用可视化概率分层帮你在几分钟内构建稳健的「冲 · 稳 · 保」志愿组合。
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
                          onClick={() => handleJumpToSection('dataviz')}
                        >
                          <span>探索 3D 录取态势</span>
                          <HoverArrow />
                        </button>
                      </div>
                    </div>

                    {/* Floating Stripe Live Telemetry Glass Card */}
                    <div className="stripe-hero-telemetry-card">
                      <div className="stripe-telemetry-head">
                        <span className="stripe-telemetry-label">实时匹配引擎</span>
                        <span className="stripe-telemetry-status">
                          <span className="stripe-live-dot" />
                          实时响应
                        </span>
                      </div>
                      <div className="stripe-telemetry-main">
                        <span className="stripe-telemetry-caption">当前全省排位</span>
                        <div className="stripe-telemetry-big">
                          {rank ? <RollingNumber value={rank} formatter={formatNumber} /> : '—'}
                        </div>
                      </div>
                      <div className="stripe-telemetry-tiers">
                        <button type="button" className="stripe-mini-tier chong" onClick={() => handleJumpToSection('results', '冲')}>
                          <span>冲刺 · 冲</span>
                          <strong><RollingNumber value={counts.chong} /></strong>
                        </button>
                        <button type="button" className="stripe-mini-tier wen" onClick={() => handleJumpToSection('results', '稳')}>
                          <span>稳妥 · 稳</span>
                          <strong><RollingNumber value={counts.wen} /></strong>
                        </button>
                        <button type="button" className="stripe-mini-tier bao" onClick={() => handleJumpToSection('results', '保')}>
                          <span>保底 · 保</span>
                          <strong><RollingNumber value={counts.bao} /></strong>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Quick Command-style School Search */}
                <SchoolSearch
                  onSelectSchool={function (schoolObj) { setDetailSchool({ ...schoolObj, _name: schoolObj.school }) }}
                  onFavorite={toggleFavorite}
                  isFavorited={isFavorited}
                />

                {/* Core 3-Column Recommendation Results (Primary Functional Surface) */}
                <section className="result-section" ref={resultGridRef}>
                  <div className="stripe-section-header compact">
                    <div>
                      <p className="stripe-eyebrow">Recommendation Matrix</p>
                      <h2 className="stripe-section-title">
                        冲稳保智能推荐清单
                        <InfoTooltip label="推荐说明" content={RECOMMEND_INFO} />
                        <span className="stripe-title-count tabular-nums">{counts.total} 所匹配院校</span>
                      </h2>
                    </div>
                    <p className="stripe-section-hint">点击任意院校卡片查看历年排位趋势与 {targetYear} 预测曲线（基于 2021–2024 历史数据估算）</p>
                  </div>

                  {activeFilterChips.length > 0 && (
                    <div className="active-filter-bar" role="region" aria-label="当前生效筛选条件">
                      <span className="active-filter-label">生效条件</span>
                      <div className="active-filter-chips">
                        {activeFilterChips.map((chip) => (
                          <span
                            key={chip.key}
                            className={`active-filter-chip ${chip.isDefault ? 'is-default' : 'is-active'}`}
                          >
                            <span>{chip.label}</span>
                            <button
                              type="button"
                              className="active-filter-chip-close"
                              onClick={chip.onClear}
                              aria-label={`取消${chip.label}`}
                              title={`取消${chip.label}`}
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                        {hasExtraFilters && (
                          <button
                            type="button"
                            className="active-filter-reset"
                            onClick={resetOptionalFilters}
                          >
                            <RotateCcw size={12} />
                            <span>重置全部</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Mobile Sliding Indicator Tabs */}
                  {(!rank || offline.status !== 'ready' || counts.total > 0) && (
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
                  )}

                  {offline.status !== 'ready' && (
                    <div className="empty-state-box" role="status" style={{ marginBottom: '16px' }}>
                      <p className="empty-text">
                        {offline.status === 'loading' && '正在加载真实录取数据，暂不生成推荐…'}
                        {offline.status === 'empty' && '当前数据库暂无可用录取记录，已暂停推荐（不使用示例数据填充）。'}
                        {offline.status === 'fallback' && `真实录取数据加载失败（${offline.error || '网络或服务异常'}），已暂停推荐以避免误导。`}
                      </p>
                    </div>
                  )}

                  <p className="rank-auto-hint" role="status">{!rank && '请先填写有效位次。'}{hint}</p>
                  {rank && offline.status === 'ready' && counts.total === 0 && (
                    <div className="recovery-empty-card" role="status" aria-live="polite">
                      <div className="recovery-empty-head">
                        <div className="recovery-empty-icon">
                          {recovery.suggestions.length > 0 ? <SlidersHorizontal size={18} /> : <AlertCircle size={18} />}
                        </div>
                        <div>
                          <h3>
                            {recovery.suggestions.length > 0
                              ? '当前筛选条件下暂无匹配院校'
                              : '当前排位附近暂无匹配档位院校'}
                          </h3>
                          <p>
                            {recovery.suggestions.length > 0
                              ? (recovery.tier === 'single'
                                ? '已按真实数据逐项试算全部单条件放宽方案，以下调整可直接出校：'
                                : '单个条件放宽后仍为 0 所，已为你实算验证以下组合救场方案：')
                              : '已验证重置全部可选筛选后仍无落入「冲 / 稳 / 保」分档区间（等效分差 -30 至 +15 分）的院校，请核对科类、再选科目或全省排位，也可通过上方「院校搜索」直查具体高校历年数据。'}
                          </p>
                        </div>
                      </div>

                      {recovery.suggestions.length > 0 && (
                        <div className="recovery-actions">
                          {recovery.suggestions.map((s) => (
                            <button
                              key={s.key}
                              type="button"
                              className="recovery-btn"
                              onClick={() => handleApplyRecovery(s)}
                            >
                              <span className="recovery-btn-label">{s.label}</span>
                              <span className="recovery-btn-count tabular-nums">· 可看 {s.restoredCount} 所</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {rank && offline.status === 'ready' && counts.total > 0 && <div className="result-grid">
                    <div className="desktop-columns">
                      <ResultColumn title="冲" items={grouped.冲} onSelectSchool={handleSelectSchool} onFavorite={toggleFavorite} isFavorited={isFavorited} />
                      <ResultColumn title="稳" items={grouped.稳} onSelectSchool={handleSelectSchool} onFavorite={toggleFavorite} isFavorited={isFavorited} />
                      <ResultColumn title="保" items={grouped.保} onSelectSchool={handleSelectSchool} onFavorite={toggleFavorite} isFavorited={isFavorited} />
                    </div>

                    <div className="mobile-column">
                      {activeTab === '冲' && <ResultColumn title="冲" items={grouped.冲} onSelectSchool={handleSelectSchool} onFavorite={toggleFavorite} isFavorited={isFavorited} />}
                      {activeTab === '稳' && <ResultColumn title="稳" items={grouped.稳} onSelectSchool={handleSelectSchool} onFavorite={toggleFavorite} isFavorited={isFavorited} />}
                      {activeTab === '保' && <ResultColumn title="保" items={grouped.保} onSelectSchool={handleSelectSchool} onFavorite={toggleFavorite} isFavorited={isFavorited} />}
                    </div>
                  </div>}
                </section>

                {/* Pillar 4A: Scroll-Linked Sticky Interactive Showcase */}
                <StripeShowcaseSection
                  reference={reference}
                  subject={subject}
                  score={score}
                  rank={rank}
                  province={province}
                  city={city}
                  major={major}
                  electives={electives}
                  publicOnly={publicOnly}
                  noCoop={noCoop}
                  only985={only985}
                  only211={only211}
                  onlyDoubleFirstClass={onlyDoubleFirstClass}
                  grouped={grouped}
                  favorites={favorites}
                  onSelectSchool={handleSelectSchool}
                  onOpenFavorites={() => setShowFavorites(true)}
                  onJumpToResults={() => handleJumpToSection('results')}
                />

                {/* Pillar 4B: Interactive Draggable 3D Globe & Telemetry Band */}
                <StripeDataViz3D
                  counts={counts}
                  rank={rank}
                  subject={subject}
                  onJumpToTier={(tier) => handleJumpToSection('results', tier)}
                />
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
