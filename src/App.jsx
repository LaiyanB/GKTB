import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Sparkles } from 'lucide-react'

import { candidateCounts, subjectLabels } from './data'
import { classifyRecord, DEFAULT_TARGET_YEAR, forecastRecord, formatNumber, pickSchoolRepresentative, sortTier } from './utils/predict'
import { matchesElectives } from './utils/electives'
import { adaptAdmissions } from './utils/adaptAdmissions'
import {
  clearGuestFavorites,
  favoriteSyncRowKey,
  formatFavoritesCopyText,
  GUEST_MAX_FAVORITES,
  mergeGuestFavorites,
  readGuestFavorites,
  readStoredFavorites,
  syncFavoritesIncrementally,
  writeGuestFavorites,
  writeStoredFavorites
} from './utils/favoritesSync'
import { useOfflineAdmissions } from './hooks/useOfflineAdmissions'
import { candidateResult, editCandidate, initialCandidate } from './utils/scoreReference.js'
import { useScoreSegments } from './hooks/useScoreSegments'
import Login from './components/Login'
import Sidebar from './components/Sidebar'
import ResultColumn from './components/ResultColumn'
import FavoritesPage from './components/FavoritesPage'
import SchoolSearch, { SchoolDetail } from './components/SchoolSearch'
import StripeTopNav from './components/StripeTopNav'
import StripeGradientCanvas from './components/StripeGradientCanvas'
import StripeShowcaseSection from './components/StripeShowcaseSection'
import StripeDataViz3D from './components/StripeDataViz3D'
import { HoverArrow, RollingNumber, useSlidingIndicator } from './components/StripePrimitives'
import { supabase } from './supabase'

const LOGIN_NOTICE_GUEST_LIMIT = '游客最多暂存 5 个志愿，登录后即可解锁完整 45 志愿表并永久云端同步（已选志愿将自动保留）'
const LOGIN_NOTICE_COPY = '登录后即可导出/复制志愿名单并云端备份'
const LOGIN_NOTICE_BANNER = '登录后即可将本机暂存的志愿永久同步至云端，换设备不丢失'

function getBrowserStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch (_) {
    return null
  }
}

function buildFavoriteEntry(item) {
  return {
    school: item.school,
    major: item.major || '',
    group: item.group || '',
    city: item.city || '',
    level: item.level,
    note: item.note,
    is985: item.is985,
    is211: item.is211,
    isDoubleFirstClass: item.isDoubleFirstClass,
    dataYears: item.dataYears,
    ranks: item.ranks,
    predictedRank: item.predictedRank
  }
}

export default function App() {
  const [candidate, setCandidate] = useState(initialCandidate)
  const { subject, score } = candidate
  const [city, setCity] = useState('不限')
  const [major, setMajor] = useState('')
  const [publicOnly, setPublicOnly] = useState(false)
  const [noCoop, setNoCoop] = useState(true)
  const [only985, setOnly985] = useState(false)
  const [only211, setOnly211] = useState(false)
  const [onlyDoubleFirstClass, setOnlyDoubleFirstClass] = useState(false)
  const [electives, setElectives] = useState([])
  const [favorites, setFavorites] = useState(() => readGuestFavorites(getBrowserStorage()))
  const [user, setUser] = useState(null)
  const [loginModal, setLoginModal] = useState({ open: false, notice: '' })
  const [appToast, setAppToast] = useState('')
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
  const lastHandledUidRef = useRef(null)
  const favoritesDirtyRef = useRef(false)
  const guestDirtyRef = useRef(false)
  const favoritesLoadSeqRef = useRef(0)
  const favoritesSyncQueueRef = useRef(Promise.resolve())
  const pendingIntentRef = useRef(null)
  const signedInFromModalRef = useRef(false)
  const toastTimerRef = useRef(null)

  const showAppToast = useCallback((msg, duration = 3600) => {
    setAppToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => {
      setAppToast('')
      toastTimerRef.current = null
    }, duration)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const openLoginModal = useCallback((notice = '', intent = null) => {
    pendingIntentRef.current = intent
    setLoginModal({ open: true, notice })
  }, [])

  const closeLoginModal = useCallback(() => {
    pendingIntentRef.current = null
    setLoginModal({ open: false, notice: '' })
  }, [])

  function queueFavoritesSync(uid, items) {
    const snapshot = Array.isArray(items) ? items.slice() : []
    const nextTask = favoritesSyncQueueRef.current
      .then(async function () {
        const res = await syncFavoritesIncrementally(supabase, uid, snapshot)
        if (!res.ok) {
          console.error('增量同步收藏失败（已中止后续删除以防数据丢失）', res.stage, res.error)
        }
        return res
      })
      .catch(function (err) {
        console.error('收藏同步队列异常', err)
        return { ok: false, error: err }
      })
    favoritesSyncQueueRef.current = nextTask
    return nextTask
  }

  // 从 Supabase 安全加载当前用户的收藏（加 hydrated 门控、区分加载失败与确认为空、无损合并游客本地收藏）
  async function loadUserFavorites(expectedUser) {
    const loadSeq = ++favoritesLoadSeqRef.current
    const storage = getBrowserStorage()
    try {
      var activeUser = expectedUser || null
      if (!activeUser) {
        var { data, error } = await supabase.auth.getUser()
        if (error || !data.user) return
        activeUser = data.user
      }
      if (loadSeq !== favoritesLoadSeqRef.current) return

      var uid = activeUser.id
      lastHandledUidRef.current = uid
      // 在云端读取完成前，禁止把初始空数组或上一个账号的数据回写到当前账号
      hydratedUserIdRef.current = null
      favoritesDirtyRef.current = false
      guestDirtyRef.current = false
      setUser(activeUser)
      setLoginModal({ open: false, notice: '' })

      var fav = await supabase.from('favorites').select('*').eq('user_id', uid)
      if (loadSeq !== favoritesLoadSeqRef.current) return

      if (fav.error) {
        // 查询失败时绝不将云端视为“空列表”，也不清空游客本地收藏，仅用该用户本地缓存展示并禁止覆盖远端
        console.error('加载云端收藏失败，已保留云端数据不覆盖', fav.error)
        var fallbackLocal = readStoredFavorites(storage, uid)
        if (fallbackLocal.source === 'user' && fallbackLocal.items.length > 0) {
          setFavorites(fallbackLocal.items)
        }
        return
      }

      var baseItems = []
      var baseNeedsSync = false
      if (Array.isArray(fav.data) && fav.data.length > 0) {
        baseItems = fav.data
      } else {
        // 云端确认成功且为空时，检查该用户本地缓存或旧版缓存，并安全补写（绝不先删后写）
        var cached = readStoredFavorites(storage, uid)
        if (cached.items.length > 0) {
          baseItems = cached.items
          baseNeedsSync = true
        }
      }

      // 读取游客本地暂存并按 favoriteSyncRowKey 去重合并（保留云端已有项顺序，游客新增项追加在后）
      var guestItems = readGuestFavorites(storage)
      var mergeResult = mergeGuestFavorites(baseItems, guestItems)
      var finalItems = mergeResult.merged
      var guestAddedCount = mergeResult.addedCount

      // 衔接登录前触发的原意图（如收藏第 6 个志愿或复制名单）
      var intent = pendingIntentRef.current
      pendingIntentRef.current = null
      var fromModal = signedInFromModalRef.current
      signedInFromModalRef.current = false

      var pendingFavSchool = ''
      if (intent && intent.type === 'favorite' && intent.item && intent.item.school) {
        var pendingEntry = buildFavoriteEntry(intent.item)
        var pendingKey = favoriteSyncRowKey(pendingEntry)
        var alreadyInFinal = finalItems.some(function (entry) {
          return favoriteSyncRowKey(entry) === pendingKey
        })
        if (!alreadyInFinal) {
          finalItems = finalItems.concat([pendingEntry])
          pendingFavSchool = pendingEntry.school
        }
      }

      setFavorites(finalItems)
      writeStoredFavorites(storage, uid, finalItems)
      hydratedUserIdRef.current = uid

      var shouldSync = baseNeedsSync || guestAddedCount > 0 || Boolean(pendingFavSchool)
      var syncOk = true

      if (shouldSync) {
        var syncRes = await queueFavoritesSync(uid, finalItems)
        if (loadSeq !== favoritesLoadSeqRef.current) return
        syncOk = Boolean(syncRes && syncRes.ok)
      }

      // 仅在云端同步确认成功后清空 favorites:guest，避免重复合并或同步失败丢数据
      if (syncOk && guestItems.length > 0) {
        clearGuestFavorites(storage)
      }

      if (!syncOk) {
        if (guestItems.length > 0 || pendingFavSchool) {
          showAppToast('登录成功，但云端同步暂未完成，本地志愿已保留')
        }
        return
      }

      // 顺滑衔接复制名单意图
      if (intent && intent.type === 'copy') {
        var copyText = formatFavoritesCopyText(finalItems)
        if (copyText && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(copyText).then(
            function () {
              if (guestAddedCount > 0) {
                showAppToast(`登录成功，已同步本地 ${guestAddedCount} 个志愿并复制 ${finalItems.length} 个志愿名单`)
              } else {
                showAppToast(`登录成功，已复制 ${finalItems.length} 个志愿名单到剪贴板`)
              }
            },
            function () {
              if (guestAddedCount > 0) {
                showAppToast(`登录成功，已将本地 ${guestAddedCount} 个志愿同步至云端，请再次点击「复制名单」`)
              } else {
                showAppToast('登录成功，请再次点击「复制名单」导出')
              }
            }
          )
        } else {
          showAppToast(guestAddedCount > 0
            ? `登录成功，已将本地 ${guestAddedCount} 个志愿同步至云端`
            : '登录成功，志愿已云端同步')
        }
        return
      }

      if (guestAddedCount > 0 && pendingFavSchool) {
        showAppToast(`登录成功，已将本地 ${guestAddedCount} 个志愿同步至云端，并已收藏「${pendingFavSchool}」`)
      } else if (guestAddedCount > 0) {
        showAppToast(`登录成功，已将本地 ${guestAddedCount} 个志愿同步至云端`)
      } else if (guestItems.length > 0 && pendingFavSchool) {
        showAppToast(`登录成功，本地志愿已在云端保存，并已收藏「${pendingFavSchool}」`)
      } else if (guestItems.length > 0) {
        showAppToast(`登录成功，本地 ${guestItems.length} 个志愿已在云端保存`)
      } else if (pendingFavSchool) {
        showAppToast(`登录成功，已将「${pendingFavSchool}」同步至云端`)
      } else if (fromModal) {
        showAppToast('登录成功，志愿将自动同步至云端')
      }
    } catch (e) {
      console.error('加载收藏失败', e)
    }
  }

  useEffect(function () {
    const storage = getBrowserStorage()
    if (user) {
      // 加载完成且产生明确用户编辑前，严禁覆盖 localStorage 或 Supabase
      if (hydratedUserIdRef.current !== user.id) return
      writeStoredFavorites(storage, user.id, favorites)
      if (!favoritesDirtyRef.current) return
      favoritesDirtyRef.current = false
      queueFavoritesSync(user.id, favorites)
      return
    }
    if (!guestDirtyRef.current) return
    guestDirtyRef.current = false
    writeGuestFavorites(storage, favorites)
  }, [favorites, user])

  useEffect(function () {
    if (detailSchool && detailRef.current) {
      detailRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [detailSchool])

  useEffect(function checkSession() {
    supabase.auth.getSession().then(function (result) {
      var session = result && result.data ? result.data.session : null
      if (session && session.user && session.user.id !== lastHandledUidRef.current) {
        loadUserFavorites(session.user)
      }
    })

    var { data: listener } = supabase.auth.onAuthStateChange(function (event, session) {
      if (session && session.user) {
        if (event === 'TOKEN_REFRESHED' && hydratedUserIdRef.current === session.user.id) {
          setUser(session.user)
          return
        }
        if (session.user.id !== lastHandledUidRef.current) {
          loadUserFavorites(session.user)
        }
      } else if (event === 'SIGNED_OUT' || lastHandledUidRef.current !== null) {
        favoritesLoadSeqRef.current += 1
        lastHandledUidRef.current = null
        hydratedUserIdRef.current = null
        favoritesDirtyRef.current = false
        guestDirtyRef.current = false
        setUser(null)
        setFavorites(readGuestFavorites(getBrowserStorage()))
      }
    })

    return function () {
      if (listener && listener.subscription) listener.subscription.unsubscribe()
    }
  }, [])

  const handleLoginSuccess = useCallback((loggedUser) => {
    signedInFromModalRef.current = true
    setLoginModal({ open: false, notice: '' })
    if (loggedUser && loggedUser.id && loggedUser.id !== lastHandledUidRef.current) {
      loadUserFavorites(loggedUser)
    }
  }, [])

  const handleSignOut = useCallback(async () => {
    try {
      const { error } = await supabase.auth.signOut()
      if (error) {
        console.error('退出登录失败', error)
        showAppToast('退出登录失败，请稍后重试')
        return
      }
      favoritesLoadSeqRef.current += 1
      lastHandledUidRef.current = null
      hydratedUserIdRef.current = null
      favoritesDirtyRef.current = false
      guestDirtyRef.current = false
      pendingIntentRef.current = null
      signedInFromModalRef.current = false
      setUser(null)
      // 绝不删除云端数据，也不清空 favorites:${uid}，恢复展示当前游客本地暂存
      setFavorites(readGuestFavorites(getBrowserStorage()))
      showAppToast('已退出登录，当前为游客模式')
    } catch (err) {
      console.error('退出登录异常', err)
      showAppToast('退出登录失败，请稍后重试')
    }
  }, [showAppToast])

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

  const rows = useMemo(() => {
    if (!rank) return []
    const toScore = rankToScoreFor(subject)
    return sourceRecords
      .filter((item) => item.isCurrentActive !== false)
      .filter((item) => item.subject === subject)
      .filter((item) => city === '不限' || item.city === city)
      .filter((item) => !major || item.direction.includes(major) || item.major.includes(major))
      .filter((item) => matchesElectives(item.requirement, electives))
      .filter((item) => !publicOnly || item.type === '公办')
      .filter((item) => !noCoop || !item.coop)
      .filter((item) => !only985 || item.is985)
      .filter((item) => !only211 || item.is211)
      .filter((item) => !onlyDoubleFirstClass || item.isDoubleFirstClass)
      .map((item) => ({ ...item, ...forecastRecord(item, targetYear) }))
      .map((item) => ({ ...item, ...classifyRecord(rank, item.predictedRank, toScore) }))
      .sort((a, b) => (a.predictedRank ?? Infinity) - (b.predictedRank ?? Infinity))
  }, [sourceRecords, subject, city, major, electives, publicOnly, noCoop, only985, only211, onlyDoubleFirstClass, rank, rankToScoreFor])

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
      if (representative) results.push(representative)
    })
    return results.sort(function (a, b) {
      return (a.predictedRank ?? Infinity) - (b.predictedRank ?? Infinity)
    })
  }, [rows])

  const grouped = useMemo(() => ({
    冲: sortTier(deduped.filter((item) => item.level === '冲'), '冲'),
    稳: sortTier(deduped.filter((item) => item.level === '稳'), '稳'),
    保: sortTier(deduped.filter((item) => item.level === '保'), '保')
  }), [deduped])

  const counts = useMemo(() => ({
    total: grouped.冲.length + grouped.稳.length + grouped.保.length,
    chong: grouped.冲.length,
    wen: grouped.稳.length,
    bao: grouped.保.length
  }), [grouped])

  const mobileTabIndicator = useSlidingIndicator(mobileTabsRef, activeTab, [counts.chong, counts.wen, counts.bao])

  function markFavoritesDirty() {
    if (user) {
      favoritesDirtyRef.current = true
    } else {
      guestDirtyRef.current = true
    }
  }

  function toggleFavorite(item) {
    var targetKey = favoriteSyncRowKey(item)
    var exists = favorites.some(function (entry) { return favoriteSyncRowKey(entry) === targetKey })
    if (!exists && !user && favorites.length >= GUEST_MAX_FAVORITES) {
      openLoginModal(LOGIN_NOTICE_GUEST_LIMIT, { type: 'favorite', item: item })
      return
    }
    markFavoritesDirty()
    setFavorites(function (current) {
      var has = current.some(function (entry) { return favoriteSyncRowKey(entry) === targetKey })
      if (has) return current.filter(function (entry) { return favoriteSyncRowKey(entry) !== targetKey })
      if (!user && current.length >= GUEST_MAX_FAVORITES) return current
      return [...current, buildFavoriteEntry(item)]
    })
  }

  function removeFavorite(schoolName, majorName) {
    markFavoritesDirty()
    setFavorites((current) => current.filter(function (item) {
      if (majorName !== undefined) return !(item.school === schoolName && (item.major || '') === (majorName || ''))
      return item.school !== schoolName
    }))
  }

  function reorderFavorites(fromIndex, toIndex) {
    markFavoritesDirty()
    setFavorites(function (current) {
      var copy = current.slice()
      var item = copy.splice(fromIndex, 1)[0]
      copy.splice(toIndex, 0, item)
      return copy
    })
  }

  function sortFavorites() {
    markFavoritesDirty()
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
    markFavoritesDirty()
    setFavorites([])
  }

  var favoritedSet = useMemo(function () {
    return new Set(favorites.map(function (f) { return f.school + '|' + (f.major || '') }))
  }, [favorites])

  function isFavorited(schoolName, majorName) {
    if (majorName !== undefined) return favoritedSet.has(schoolName + '|' + majorName)
    for (var entry of favoritedSet) {
      if (entry.startsWith(schoolName + '|')) return true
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

  const handleApplyPreset = useCallback((preset) => {
    setShowFavorites(false)
    setDetailSchool(null)
    if (preset === '985_211') {
      setOnly211(true)
      setOnlyDoubleFirstClass(false)
      setOnly985(false)
      setCity('不限')
      setMajor('')
    } else if (preset === 'guangzhou') {
      setCity('广州')
      setPublicOnly(true)
      setNoCoop(true)
      setOnly985(false)
      setOnly211(false)
      setOnlyDoubleFirstClass(false)
    } else if (preset === 'shenzhen') {
      setCity('深圳')
      setOnly985(false)
      setOnly211(false)
      setOnlyDoubleFirstClass(false)
    } else if (preset === 'cs_ai') {
      setMajor('计算机')
    } else if (preset === 'reset') {
      setCity('不限')
      setMajor('')
      setPublicOnly(false)
      setNoCoop(true)
      setOnly985(false)
      setOnly211(false)
      setOnlyDoubleFirstClass(false)
      setElectives([])
    }
    setTimeout(() => {
      resultGridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  }, [])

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

  const handleRequestLogin = useCallback((reason) => {
    if (reason === 'copy') {
      openLoginModal(LOGIN_NOTICE_COPY, { type: 'copy' })
    } else if (reason === 'banner') {
      openLoginModal(LOGIN_NOTICE_BANNER, null)
    } else {
      openLoginModal('', null)
    }
  }, [openLoginModal])

  const isGuest = !user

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

  return (
    <div className="app-shell">
      <Sidebar
        favorites={favorites}
        isGuest={isGuest}
        guestMax={GUEST_MAX_FAVORITES}
        onOpenLogin={() => handleRequestLogin('banner')}
        onRemoveFavorite={removeFavorite}
        onOpenFavorites={function () { setShowFavorites(true); setShowSidebar(false) }}
        onSelectSchool={handleSelectSchool}
        subject={subject}
        setSubject={subject => updateCandidate({ subject })}
        score={score}
        setScore={score => updateCandidate({ score })}
        rank={input}
        setRank={manualRank => updateCandidate({ manualRank })}
        city={city}
        setCity={setCity}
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
          user={user}
          onOpenLogin={() => handleRequestLogin('nav')}
          onSignOut={handleSignOut}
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
                isGuest={isGuest}
                guestMax={GUEST_MAX_FAVORITES}
                onRequestLogin={handleRequestLogin}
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
                        <span className="stripe-title-count tabular-nums">{counts.total} 所匹配院校</span>
                      </h2>
                    </div>
                    <p className="stripe-section-hint">点击任意院校卡片查看历年排位趋势与 {targetYear} 预测曲线（基于 2021–2024 历史数据估算）</p>
                  </div>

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
                  {rank && offline.status === 'ready' && <div className="result-grid">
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

      {loginModal.open && (
        <Login
          mode="modal"
          notice={loginModal.notice}
          onLogin={handleLoginSuccess}
          onClose={closeLoginModal}
        />
      )}

      {appToast && (
        <div className="stripe-toast" role="status">
          <Check size={14} />
          <span>{appToast}</span>
        </div>
      )}
    </div>
  )
}
