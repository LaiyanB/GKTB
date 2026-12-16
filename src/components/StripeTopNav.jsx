import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Compass,
  SlidersHorizontal,
  GraduationCap,
  ShieldCheck,
  TrendingUp,
  BookmarkCheck,
  Search,
  Building2,
  MapPin,
  Layers,
  Award,
  Menu
} from 'lucide-react'
import { HoverArrow, MorphChevron } from './StripePrimitives'
import { DEFAULT_TARGET_YEAR } from '../utils/predict'
import { TIER_RISK_FOOTNOTE, TIER_RISK_UNAVAILABLE, TIER_SHORT_DESC } from '../utils/tierCopy'

const NAV_ITEMS = [
  { id: 'recommend', label: '智能推荐', width: 560 },
  { id: 'filters', label: '快捷筛选', width: 520 },
  { id: 'strategy', label: '志愿策略', width: 490 },
  { id: 'schools', label: '热门院校', width: 460 }
]

const HOT_SCHOOLS = [
  { name: '中山大学', tag: '985 · 广州', desc: '综合研究型顶尖高校' },
  { name: '华南理工大学', tag: '985 · 广州', desc: '工科与计算机强校' },
  { name: '深圳大学', tag: '公办 · 深圳', desc: '大湾区高成长新锐名校' },
  { name: '暨南大学', tag: '211 · 广州', desc: '商科、新闻与医学优势' },
  { name: '广东工业大学', tag: '公办 · 广州', desc: '工科就业口碑突出' },
  { name: '广州大学', tag: '公办 · 广州', desc: '稳妥梯度热门选择' }
]

export default function StripeTopNav({
  favoritesSummary,
  favoritesCount = 0,
  counts,
  emptyState,
  subject,
  score,
  rank,
  estimateBy,
  onOpenFavorites,
  onGoHome,
  onSelectSchool,
  onJumpToSection,
  onApplyPreset,
  onFocusSearch,
  onToggleSidebar,
  showSidebar = false,
  highlightEntry = false,
  isSubView,
  targetYear = DEFAULT_TARGET_YEAR,
  dataStatus = 'ready',
  userEmail = '',
  onSignOut
}) {
  const riskCopyReady = dataStatus === 'ready'
  const favoritesLabel = favoritesSummary?.message ?? favoritesSummary?.count ?? favoritesCount
  const [activeIdx, setActiveIdx] = useState(null)
  const [prevIdx, setPrevIdx] = useState(null)
  const [direction, setDirection] = useState('following')
  const [popupMetrics, setPopupMetrics] = useState({ width: 540, height: 240, x: 0, arrowX: 60 })

  const navWrapRef = useRef(null)
  const triggerRefs = useRef([])
  const panelRefs = useRef({})
  const closeTimerRef = useRef(null)
  const openedAtRef = useRef(0)

  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }

  const openMenu = useCallback((idx) => {
    clearCloseTimer()
    setActiveIdx((current) => {
      if (current === null) openedAtRef.current = Date.now()
      if (current !== null && current !== idx) {
        setPrevIdx(current)
        setDirection(idx > current ? 'following' : 'preceding')
      }
      return idx
    })
  }, [])

  const scheduleClose = useCallback(() => {
    clearCloseTimer()
    closeTimerRef.current = setTimeout(() => {
      setActiveIdx(null)
      setPrevIdx(null)
    }, 150)
  }, [])

  const closeImmediately = useCallback(() => {
    clearCloseTimer()
    setActiveIdx(null)
    setPrevIdx(null)
  }, [])

  // Keep root --sticky-nav-height in sync with the actual rendered header height across viewports
  useLayoutEffect(() => {
    const headerEl = navWrapRef.current
    if (!headerEl || typeof document === 'undefined') return

    const syncStickyHeaderHeight = () => {
      const height = Math.ceil(headerEl.getBoundingClientRect().height)
      if (height > 0) {
        document.documentElement.style.setProperty('--sticky-nav-height', `${height}px`)
      }
    }

    syncStickyHeaderHeight()

    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncStickyHeaderHeight)
      ro.observe(headerEl)
    }
    window.addEventListener('resize', syncStickyHeaderHeight)

    return () => {
      if (ro) ro.disconnect()
      window.removeEventListener('resize', syncStickyHeaderHeight)
      document.documentElement.style.removeProperty('--sticky-nav-height')
    }
  }, [])

  // Escape key closes morphing dropdown
  useEffect(() => {
    if (activeIdx === null) return
    const onKeyDown = (e) => {
      if (e.key === 'Escape') closeImmediately()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeIdx, closeImmediately])

  // Dynamically measure reused popup width, height, and anchor X position
  useLayoutEffect(() => {
    if (activeIdx === null) return
    const wrapEl = navWrapRef.current
    const triggerEl = triggerRefs.current[activeIdx]
    const item = NAV_ITEMS[activeIdx]
    const panelEl = panelRefs.current[item.id]
    if (!wrapEl || !triggerEl || !panelEl) return

    const wrapRect = wrapEl.getBoundingClientRect()
    const trigRect = triggerEl.getBoundingClientRect()
    const targetWidth = Math.min(item.width, Math.max(320, wrapRect.width - 24))
    const panelHeight = panelEl.offsetHeight || 220

    const triggerCenter = trigRect.left - wrapRect.left + trigRect.width / 2
    let left = triggerCenter - targetWidth / 2
    const maxLeft = Math.max(12, wrapRect.width - targetWidth - 12)
    left = Math.max(12, Math.min(left, maxLeft))

    const arrowX = Math.max(24, Math.min(targetWidth - 24, triggerCenter - left))
    setPopupMetrics({ width: targetWidth, height: panelHeight, x: left, arrowX })
  }, [activeIdx, counts, favoritesLabel, subject, dataStatus])

  const handleAction = (fn) => {
    closeImmediately()
    if (fn) fn()
  }

  return (
    <>
      {/* Stripe frosted backdrop dim overlay while dropdown is open */}
      <div
        className={`stripe-nav-overlay ${activeIdx !== null ? 'is-open' : ''}`}
        onClick={closeImmediately}
        aria-hidden="true"
      />

      <header className="stripe-topnav" ref={navWrapRef}>
        <div className="stripe-topnav-inner">
          <div className="stripe-topnav-left">
            <button
              type="button"
              className={
                'stripe-mobile-menu-btn' +
                (!rank ? ' needs-input' : '') +
                (highlightEntry ? ' is-highlighted' : '')
              }
              onClick={onToggleSidebar}
              aria-label="展开参数控制台（填分与筛选）"
              aria-expanded={showSidebar}
            >
              <Menu size={15} aria-hidden="true" />
              <span className="stripe-mobile-menu-label">{rank ? '参数' : '填参数'}</span>
            </button>

            <button type="button" className="stripe-brand-btn" onClick={onGoHome}>
              <span className="stripe-brand-mark">粤</span>
              <span className="stripe-brand-title">粤志愿</span>
              <span className="stripe-brand-pill">{targetYear} 广东</span>
            </button>

            {/* Desktop hover triggers sharing ONE reused morphing container */}
            <nav className="stripe-nav-triggers" aria-label="主导航">
              {NAV_ITEMS.map((item, idx) => {
                const isOpen = activeIdx === idx
                return (
                  <button
                    key={item.id}
                    ref={(el) => { triggerRefs.current[idx] = el }}
                    type="button"
                    className={`stripe-nav-trigger ${isOpen ? 'is-active' : ''}`}
                    aria-expanded={isOpen}
                    aria-controls="stripe-morph-popup"
                    onMouseEnter={() => openMenu(idx)}
                    onMouseLeave={scheduleClose}
                    onFocus={() => openMenu(idx)}
                    onClick={() => {
                      if (isOpen && Date.now() - openedAtRef.current > 250) {
                        closeImmediately()
                      } else {
                        openMenu(idx)
                      }
                    }}
                  >
                    <span>{item.label}</span>
                    <MorphChevron open={isOpen} />
                  </button>
                )
              })}
            </nav>
          </div>

          <div className="stripe-topnav-right">
            <div className="stripe-nav-telemetry" title={estimateBy === 'rank' ? '当前考生排位（按位次估算）' : '当前考生排位'}>
              <span className="stripe-live-dot" />
              <span>{subject === 'physics' ? '物理' : '历史'} · {score || '—'}分</span>
              <span className="stripe-nav-telemetry-sep">/</span>
              <strong className="tabular-nums">{rank ? rank.toLocaleString('zh-CN') + ' 名' : '—'}</strong>
              {estimateBy === 'rank' && <span className="stripe-nav-telemetry-basis">按位次估算</span>}
            </div>

            {userEmail && (
              <div className="stripe-account" aria-label="当前登录账号">
                <span className="stripe-account-email" title={userEmail}>{userEmail}</span>
                <button
                  type="button"
                  className="stripe-account-signout"
                  onClick={() => handleAction(onSignOut)}
                >
                  退出登录
                </button>
              </div>
            )}

            <button
              type="button"
              className="stripe-nav-search-btn"
              onClick={() => handleAction(onFocusSearch)}
              title="搜索院校 (快捷键 /)"
            >
              <Search size={14} />
              <span>搜索院校</span>
              <kbd>/</kbd>
            </button>

            <button
              type="button"
              className="stripe-cta-primary stripe-cta-sm"
              onClick={() => handleAction(onOpenFavorites)}
            >
              <span>志愿清单{favoritesLabel ? ` (${favoritesLabel})` : ''}</span>
              <HoverArrow />
            </button>
          </div>
        </div>

        {/* Single reused floating dropdown container with dynamic width/height/X morphing */}
        <div
          id="stripe-morph-popup"
          className={`stripe-nav-popup ${activeIdx !== null ? 'is-open' : ''}`}
          data-direction={direction}
          aria-hidden={activeIdx === null}
          style={{
            width: `${popupMetrics.width}px`,
            height: `${popupMetrics.height}px`,
            transform: `translate3d(${popupMetrics.x}px, 0, 0)`
          }}
          onMouseEnter={clearCloseTimer}
          onMouseLeave={scheduleClose}
          role="region"
          aria-label="导航快捷菜单"
        >
          <div
            className="stripe-nav-caret"
            style={{ transform: `translate3d(${popupMetrics.arrowX - 7}px, 0, 0) rotate(45deg)` }}
          />

          <div className="stripe-nav-viewport">
            {/* Panel 0: 智能推荐 */}
            <div
              ref={(el) => { panelRefs.current.recommend = el }}
              className={`stripe-nav-panel ${activeIdx === 0 ? 'is-active' : prevIdx === 0 ? 'is-exiting' : ''}`}
              data-panel-dir={direction}
              aria-hidden={activeIdx !== 0}
            >
              <div className="stripe-nav-panel-head">
                <span className="stripe-nav-eyebrow">Smart Recommendation Tiers</span>
                <span className="stripe-nav-meta">
                  {!riskCopyReady
                    ? (counts.label || TIER_RISK_UNAVAILABLE)
                    : (emptyState && emptyState.type !== 'no_matches'
                      ? emptyState.countLabel
                      : (counts.label || `实时匹配 ${counts.total} 所候选院校`))}
                </span>
              </div>
              <div className="stripe-nav-grid-2">
                <button
                  type="button"
                  className="stripe-nav-card accent-chong"
                  onClick={() => handleAction(() => onJumpToSection('results', '冲'))}
                >
                  <div className="stripe-nav-card-icon"><TrendingUp size={16} /></div>
                  <div>
                    <div className="stripe-nav-card-title">
                      冲刺梯队 · 冲 <span className="stripe-count-pill">{counts.chong ?? '—'}</span>
                      <HoverArrow size={0.9} />
                    </div>
                    <p>{riskCopyReady ? TIER_SHORT_DESC.冲 : TIER_RISK_UNAVAILABLE}</p>
                  </div>
                </button>
                <button
                  type="button"
                  className="stripe-nav-card accent-wen"
                  onClick={() => handleAction(() => onJumpToSection('results', '稳'))}
                >
                  <div className="stripe-nav-card-icon"><Compass size={16} /></div>
                  <div>
                    <div className="stripe-nav-card-title">
                      稳妥梯队 · 稳 <span className="stripe-count-pill">{counts.wen ?? '—'}</span>
                      <HoverArrow size={0.9} />
                    </div>
                    <p>{riskCopyReady ? TIER_SHORT_DESC.稳 : TIER_RISK_UNAVAILABLE}</p>
                  </div>
                </button>
                <button
                  type="button"
                  className="stripe-nav-card accent-bao"
                  onClick={() => handleAction(() => onJumpToSection('results', '保'))}
                >
                  <div className="stripe-nav-card-icon"><ShieldCheck size={16} /></div>
                  <div>
                    <div className="stripe-nav-card-title">
                      保底梯队 · 保 <span className="stripe-count-pill">{counts.bao ?? '—'}</span>
                      <HoverArrow size={0.9} />
                    </div>
                    <p>{riskCopyReady ? TIER_SHORT_DESC.保 : TIER_RISK_UNAVAILABLE}</p>
                  </div>
                </button>
                <button
                  type="button"
                  className="stripe-nav-card accent-indigo"
                  onClick={() => handleAction(onFocusSearch)}
                >
                  <div className="stripe-nav-card-icon"><Search size={16} /></div>
                  <div>
                    <div className="stripe-nav-card-title">
                      快速检索院校
                      <HoverArrow size={0.9} />
                    </div>
                    <p>按校名直达历年投档位次与专业预测</p>
                  </div>
                </button>
              </div>
              {riskCopyReady && (
                <p className="stripe-nav-risk-note">{TIER_RISK_FOOTNOTE}</p>
              )}
              {isSubView && (
                <div className="stripe-nav-footer">
                  <button type="button" className="stripe-nav-footer-link" onClick={() => handleAction(onGoHome)}>
                    <span>返回主工作台总览</span>
                    <HoverArrow size={0.9} />
                  </button>
                </div>
              )}
            </div>

            {/* Panel 1: 快捷筛选 */}
            <div
              ref={(el) => { panelRefs.current.filters = el }}
              className={`stripe-nav-panel ${activeIdx === 1 ? 'is-active' : prevIdx === 1 ? 'is-exiting' : ''}`}
              data-panel-dir={direction}
              aria-hidden={activeIdx !== 1}
            >
              <div className="stripe-nav-panel-head">
                <span className="stripe-nav-eyebrow">One-Click Filter Presets</span>
                <span className="stripe-nav-meta">点击立即更新推荐池</span>
              </div>
              <div className="stripe-nav-grid-2">
                <button
                  type="button"
                  className="stripe-nav-card accent-indigo"
                  onClick={() => handleAction(() => onApplyPreset('985_211'))}
                >
                  <div className="stripe-nav-card-icon"><Award size={16} /></div>
                  <div>
                    <div className="stripe-nav-card-title">双一流 / 211 重点<HoverArrow size={0.9} /></div>
                    <p>聚焦高水平研究型大学与强势学科</p>
                  </div>
                </button>
                <button
                  type="button"
                  className="stripe-nav-card accent-wen"
                  onClick={() => handleAction(() => onApplyPreset('guangzhou'))}
                >
                  <div className="stripe-nav-card-icon"><MapPin size={16} /></div>
                  <div>
                    <div className="stripe-nav-card-title">聚焦广州市公办<HoverArrow size={0.9} /></div>
                    <p>筛选广州地区公办院校，排除中外合作</p>
                  </div>
                </button>
                <button
                  type="button"
                  className="stripe-nav-card accent-bao"
                  onClick={() => handleAction(() => onApplyPreset('shenzhen'))}
                >
                  <div className="stripe-nav-card-icon"><Building2 size={16} /></div>
                  <div>
                    <div className="stripe-nav-card-title">聚焦深圳市高校<HoverArrow size={0.9} /></div>
                    <p>面向大湾区科创与产业高地院校</p>
                  </div>
                </button>
                <button
                  type="button"
                  className="stripe-nav-card accent-chong"
                  onClick={() => handleAction(() => onApplyPreset('cs_ai'))}
                >
                  <div className="stripe-nav-card-icon"><SlidersHorizontal size={16} /></div>
                  <div>
                    <div className="stripe-nav-card-title">计算机 / 软件方向<HoverArrow size={0.9} /></div>
                    <p>一键锁定热门工科与人工智能专业组</p>
                  </div>
                </button>
              </div>
              <div className="stripe-nav-footer">
                <button type="button" className="stripe-nav-footer-link" onClick={() => handleAction(() => onApplyPreset('reset'))}>
                  <span>重置全部筛选条件</span>
                  <HoverArrow size={0.9} />
                </button>
              </div>
            </div>

            {/* Panel 2: 志愿策略 */}
            <div
              ref={(el) => { panelRefs.current.strategy = el }}
              className={`stripe-nav-panel ${activeIdx === 2 ? 'is-active' : prevIdx === 2 ? 'is-exiting' : ''}`}
              data-panel-dir={direction}
              aria-hidden={activeIdx !== 2}
            >
              <div className="stripe-nav-panel-head">
                <span className="stripe-nav-eyebrow">Application Strategy Workflow</span>
                <span className="stripe-nav-meta">广东 3+1+2 平行志愿模型</span>
              </div>
              <div className="stripe-nav-list">
                <button
                  type="button"
                  className="stripe-nav-card accent-indigo"
                  onClick={() => handleAction(() => onJumpToSection('showcase'))}
                >
                  <div className="stripe-nav-card-icon"><Layers size={16} /></div>
                  <div>
                    <div className="stripe-nav-card-title">四步滚动式交互推演<HoverArrow size={0.9} /></div>
                    <p>实时联动考生排位、选科约束、概率分层与草案队列</p>
                  </div>
                </button>
                <button
                  type="button"
                  className="stripe-nav-card accent-bao"
                  onClick={() => handleAction(onOpenFavorites)}
                >
                  <div className="stripe-nav-card-icon"><BookmarkCheck size={16} /></div>
                  <div>
                    <div className="stripe-nav-card-title">
                      管理自选志愿清单 ({favoritesLabel})
                      <HoverArrow size={0.9} />
                    </div>
                    <p>支持拖拽重排、一键冲→稳→保排序与复制导出</p>
                  </div>
                </button>
              </div>
            </div>

            {/* Panel 3: 热门院校 */}
            <div
              ref={(el) => { panelRefs.current.schools = el }}
              className={`stripe-nav-panel ${activeIdx === 3 ? 'is-active' : prevIdx === 3 ? 'is-exiting' : ''}`}
              data-panel-dir={direction}
              aria-hidden={activeIdx !== 3}
            >
              <div className="stripe-nav-panel-head">
                <span className="stripe-nav-eyebrow">Quick School Lookup</span>
                <span className="stripe-nav-meta">直达历年排位曲线</span>
              </div>
              <div className="stripe-nav-grid-2">
                {HOT_SCHOOLS.map((sch) => (
                  <button
                    key={sch.name}
                    type="button"
                    className="stripe-nav-school-row"
                    onClick={() => handleAction(() => onSelectSchool(sch.name))}
                  >
                    <div className="stripe-nav-school-icon"><GraduationCap size={14} /></div>
                    <div className="stripe-nav-school-info">
                      <span className="stripe-nav-school-name">
                        {sch.name} <HoverArrow size={0.85} />
                      </span>
                      <span className="stripe-nav-school-sub">{sch.tag} · {sch.desc}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </header>
    </>
  )
}
