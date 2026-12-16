import { useEffect, useRef, useState } from 'react'
import { Search, SlidersHorizontal, BarChart3, ClipboardList, CheckCircle2, Sparkles } from 'lucide-react'
import { HoverArrow, RollingNumber } from './StripePrimitives'
import RecommendationEmptyState from './RecommendationEmptyState'
import { formatNumber } from '../utils/predict'
import { subjectLabels } from '../data'
import { formatCitySelectionSummary } from '../utils/cityFilter'
import { auditVolunteerList, MAX_VOLUNTEERS } from '../utils/volunteerAudit'

const STEPS = [
  {
    id: 'locate',
    num: '01',
    eyebrow: 'Rank Precision',
    title: '精准定位全省排位',
    desc: '请填写官方位次。目标年有对应科类的一分一段表时，也可通过单分段分数换算。',
    icon: Search,
    accent: 'indigo'
  },
  {
    id: 'filter',
    num: '02',
    eyebrow: 'Multi-Axis Constraints',
    title: '多维约束实时过滤',
    desc: '结合 3+1+2 选科硬性要求、目标城市、专业方向与 985/211/双一流标签，毫秒级收敛高匹配专业组。',
    icon: SlidersHorizontal,
    accent: 'cyan'
  },
  {
    id: 'forecast',
    num: '03',
    eyebrow: 'Probabilistic Tiering',
    title: '加权趋势与冲稳保分层',
    desc: '基于 2021–2024 历年排位加权基线与一阶趋势斜率估算目标年录取位次，辅助生成冲稳保分层参考。',
    icon: BarChart3,
    accent: 'coral'
  },
  {
    id: 'draft',
    num: '04',
    eyebrow: 'Draft Orchestration',
    title: '拖拽编排个人志愿草案',
    desc: '将心仪专业组收藏至云端同步清单，一键按冲→稳→保梯度排序，支持拖拽微调与一键导出文本方案。',
    icon: ClipboardList,
    accent: 'emerald'
  }
]

/**
 * Stripe Scroll-Linked Sticky Interactive Showcase
 * Left: scrollable 4-step narrative rail with IntersectionObserver scroll tracking
 * Right: position: sticky live dashboard stage morphing smoothly with active step
 */
export default function StripeShowcaseSection({
  subject,
  reference,
  score,
  rank,
  city,
  major,
  electives,
  publicOnly,
  noCoop,
  only985,
  only211,
  onlyDoubleFirstClass,
  admissionLevel,
  admissionBatch,
  tuitionCap,
  grouped,
  statusLabel,
  favorites = [],
  follows = [],
  favoritesSummary,
  emptyState,
  onResetFilters,
  onClearMajor,
  onRelaxCoop,
  onRetryData,
  onFocusRank,
  onClearRank,
  onFocusSearch,
  onSelectSchool,
  onOpenFavorites,
  onJumpToResults
}) {
  const [activeStep, setActiveStep] = useState(0)
  const stepRefs = useRef([])
  const manualLockRef = useRef(0)

  // Scroll-linked synchronization via IntersectionObserver
  useEffect(() => {
    const nodes = stepRefs.current.filter(Boolean)
    if (!nodes.length || typeof IntersectionObserver === 'undefined') return

    const io = new IntersectionObserver(
      (entries) => {
        if (Date.now() < manualLockRef.current) return
        let best = null
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            if (!best || entry.intersectionRatio > best.intersectionRatio) {
              best = entry
            }
          }
        })
        if (best) {
          const idx = Number(best.target.getAttribute('data-step-idx'))
          if (!Number.isNaN(idx)) setActiveStep(idx)
        }
      },
      {
        rootMargin: '-28% 0px -42% 0px',
        threshold: [0.25, 0.5, 0.75]
      }
    )

    nodes.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  const selectStep = (idx) => {
    manualLockRef.current = Date.now() + 900
    setActiveStep(idx)
  }

  const totalMatches = grouped.冲.length + grouped.稳.length + grouped.保.length
  const sampleChong = grouped.冲[0]
  const sampleWen = grouped.稳[0]
  const sampleBao = grouped.保[0]

  const activeFilters = [
    city && city.length ? `城市：${formatCitySelectionSummary(city)}` : null,
    major ? `专业：${major}` : null,
    electives.length ? `再选：${electives.join(' + ')}` : '再选：不限',
    admissionLevel && admissionLevel !== '不限' ? `学历层次：${admissionLevel}` : null,
    admissionBatch && admissionBatch !== '不限' ? `批次：${admissionBatch}` : null,
    publicOnly ? '只看公办' : null,
    noCoop ? '已排除中外合作' : null,
    only985 ? '985' : null,
    only211 ? '211' : null,
    onlyDoubleFirstClass ? '双一流' : null,
    tuitionCap && Number(tuitionCap) > 0 ? `每学年学费≤${tuitionCap}元` : null
  ].filter(Boolean)

  return (
    <section className="stripe-showcase-section" id="stripe-showcase">
      <div className="stripe-section-header">
        <div>
          <p className="stripe-eyebrow">Interactive Workflow</p>
          <h2 className="stripe-section-title">模块化推演引擎，四步完成志愿架构</h2>
          <p className="stripe-section-sub">
            随页面滚动或点击步骤，右侧实时联动你当前的分数、排位与候选院校数据。
          </p>
        </div>
        <button type="button" className="stripe-cta-secondary" onClick={onJumpToResults}>
          <span>直达推荐列表</span>
          <HoverArrow />
        </button>
      </div>

      <div className="stripe-sticky-layout">
        {/* Left column: Scroll-linked narrative steps */}
        <div className="stripe-narrative-col">
          <div className="stripe-narrative-progress-rail" aria-hidden="true">
            <div
              className="stripe-narrative-progress-fill"
              style={{ transform: `translateY(${activeStep * 100}%)` }}
            />
          </div>

          {STEPS.map((st, idx) => {
            const Icon = st.icon
            const isActive = activeStep === idx
            return (
              <button
                key={st.id}
                ref={(el) => { stepRefs.current[idx] = el }}
                data-step-idx={idx}
                type="button"
                className={`stripe-narrative-step accent-${st.accent} ${isActive ? 'is-active' : ''}`}
                onClick={() => selectStep(idx)}
                onMouseEnter={() => selectStep(idx)}
              >
                <div className="stripe-narrative-step-head">
                  <span className="stripe-step-num">{st.num}</span>
                  <span className="stripe-step-eyebrow">{st.eyebrow}</span>
                  <span className="stripe-step-icon"><Icon size={15} /></span>
                </div>
                <h3>{st.title}</h3>
                <p>{st.desc}</p>
              </button>
            )
          })}
        </div>

        {/* Right column: Sticky morphing visual stage */}
        <div className="stripe-stage-col">
          <div className="stripe-sticky-stage">
            <div className="stripe-stage-chrome">
              <div className="stripe-chrome-dots">
                <span /><span /><span />
              </div>
              <div className="stripe-chrome-url">
                <Sparkles size={12} />
                <span>gd-admissions.engine / {STEPS[activeStep].id}</span>
              </div>
              <span className="stripe-chrome-badge">LIVE</span>
            </div>

            <div className="stripe-stage-body">
              {/* Stage 0: Rank Precision */}
              <div className={`stripe-stage-pane ${activeStep === 0 ? 'is-visible' : ''}`} aria-hidden={activeStep !== 0}>
                <div className="stripe-stage-kicker">{reference.year ? '分档参考 ' + reference.year + ' 年一分一段表' : '暂无分档参考表'}</div>
                <div className="stripe-stage-kpi-grid">
                  <div className="stripe-stage-kpi">
                    <span>当前科类</span>
                    <strong>{subjectLabels[subject]}</strong>
                  </div>
                  <div className="stripe-stage-kpi">
                    <span>高考分数</span>
                    <strong>{score ? <RollingNumber value={score} /> : '—'} 分</strong>
                  </div>
                  <div className="stripe-stage-kpi highlight">
                    <span>全省排位</span>
                    <strong>{rank ? <RollingNumber value={rank} formatter={formatNumber} /> : '—'}</strong>
                  </div>
                </div>
                {rank && <div className="stripe-stage-rank-bar">
                  <div className="stripe-stage-rank-labels">
                    <span>第 1 名</span>
                    <span>当前位次锚点</span>
                    <span>第 {formatNumber(reference.maxRank)} 名</span>
                  </div>
                  <div className="stripe-rank-track">
                    <div
                      className="stripe-rank-marker"
                      style={{
                        left: `${Math.max(6, Math.min(92, (rank / reference.maxRank) * 100))}%`
                      }}
                    />
                  </div>
                </div>}
              </div>

              {/* Stage 1: Multi-Axis Filter Matrix */}
              <div className={`stripe-stage-pane ${activeStep === 1 ? 'is-visible' : ''}`} aria-hidden={activeStep !== 1}>
                <div className="stripe-stage-kicker">当前生效约束矩阵 ({activeFilters.length} 项)</div>
                <div className="stripe-stage-chip-cloud">
                  {activeFilters.map((f) => (
                    <span key={f} className="stripe-stage-chip">
                      <CheckCircle2 size={13} />
                      {f}
                    </span>
                  ))}
                </div>
                {statusLabel ? <p role="status">{statusLabel}</p> : <div className="stripe-stage-funnel">
                  <div className="stripe-funnel-row">
                    <span>过滤后匹配专业组</span>
                    <strong className="tabular-nums">
                      {emptyState && emptyState.type !== 'no_matches' ? emptyState.countLabel : `${totalMatches} 所院校`}
                    </strong>
                  </div>
                  <div className="stripe-funnel-bars">
                    <div className="stripe-funnel-seg chong" style={{ flex: Math.max(1, grouped.冲.length) }} />
                    <div className="stripe-funnel-seg wen" style={{ flex: Math.max(1, grouped.稳.length) }} />
                    <div className="stripe-funnel-seg bao" style={{ flex: Math.max(1, grouped.保.length) }} />
                  </div>
                  <div className="stripe-funnel-legend">
                    <span>冲 {grouped.冲.length}</span>
                    <span>稳 {grouped.稳.length}</span>
                    <span>保 {grouped.保.length}</span>
                  </div>
                </div>}
              </div>

              {/* Stage 2: Probabilistic Tiering Preview */}
              <div className={`stripe-stage-pane ${activeStep === 2 ? 'is-visible' : ''}`} aria-hidden={activeStep !== 2}>
                <div className="stripe-stage-kicker">
                  {totalMatches ? '冲稳保预览（点击查看趋势图）' : (statusLabel || emptyState?.stageKicker || '当前暂无分档预览')}
                </div>
                {totalMatches > 0 ? (
                  <div className="stripe-stage-tiers">
                    {[
                      { key: '冲', label: '冲刺参考', item: sampleChong },
                      { key: '稳', label: '相对稳妥参考', item: sampleWen },
                      { key: '保', label: '相对低风险参考', item: sampleBao }
                    ].map(({ key, label, item: data }) => {
                      if (!data) return null
                      const school = data.displaySchool || data.school
                      return (
                        <div
                          key={key}
                          className="stripe-stage-tier-row"
                          onClick={() => onSelectSchool(school)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => { if (e.key === 'Enter') onSelectSchool(school) }}
                        >
                          <span className={`badge ${key}`}>{key}</span>
                          <div className="stripe-stage-tier-info">
                            <strong>{school}</strong>
                            <span>{data.major} · {label}</span>
                          </div>
                          <div className="stripe-stage-tier-metric tabular-nums">
                            <strong>{formatNumber(data.predictedRank)}</strong>
                            <span>概率 {data.probability ?? 50}%</span>
                          </div>
                          <HoverArrow size={0.85} />
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <RecommendationEmptyState
                    state={emptyState}
                    compact
                    onResetFilters={onResetFilters}
                    onClearMajor={onClearMajor}
                    onRelaxCoop={onRelaxCoop}
                    onRetryData={onRetryData}
                    onFocusRank={onFocusRank}
                    onClearRank={onClearRank}
                    onFocusSearch={onFocusSearch}
                  />
                )}
              </div>

              {/* Stage 3: Draft Orchestration */}
              <div className={`stripe-stage-pane ${activeStep === 3 ? 'is-visible' : ''}`} aria-hidden={activeStep !== 3}>
                <div className="stripe-stage-kicker">我的云端志愿草案队列</div>
                {(() => {
                  const safeFavorites = Array.isArray(favorites) ? favorites : []
                  const safeFollows = Array.isArray(follows) ? follows : []
                  // 与完整志愿清单共用同一套类型识别与分档判定，杜绝首页私自赋予「稳」或虚构「综合专业组」。
                  const draftAudit = auditVolunteerList(safeFavorites, 'balanced', rank)
                  const groupEntries = draftAudit.entries.filter((entry) => entry.slot !== null)
                  const followEntries = [
                    ...safeFollows,
                    ...draftAudit.entries.filter((entry) => entry.slot === null)
                  ]
                  const summary = favoritesSummary || { count: groupEntries.length, message: null }
                  const validTierSet = new Set(['冲', '稳', '保'])

                  if (summary.message) {
                    return <div className="stripe-stage-empty" role="status">{summary.message}</div>
                  }
                  if (groupEntries.length === 0 && followEntries.length === 0) {
                    return (
                      <div className="stripe-stage-empty">
                        <p>当前尚未添加专业组。在下方推荐卡片点击 <strong>☆</strong> 即可加入志愿草案，支持拖拽排序与一键导出。</p>
                        <button type="button" className="stripe-cta-primary stripe-cta-sm" onClick={onJumpToResults}>
                          <span>浏览推荐院校</span>
                          <HoverArrow />
                        </button>
                      </div>
                    )
                  }
                  return (
                    <>
                      {(!draftAudit.canAssess || groupEntries.length === 0) && (
                        <p className="stripe-draft-status" role="status">
                          {groupEntries.length === 0
                            ? `暂无法评估：当前仅有 ${followEntries.length} 条院校收藏，尚未选择专业组（不计入 ${MAX_VOLUNTEERS} 个有效志愿）。`
                            : `暂无法评估：${draftAudit.reasons.join('；')}。`}
                        </p>
                      )}
                      {groupEntries.length > 0 ? (
                        <div className="stripe-stage-draft-list">
                          {groupEntries.slice(0, 4).map((f, idx) => {
                            const hasTier = validTierSet.has(f.level)
                            const groupLabel = f.groupCode || f.group
                            return (
                              <div key={f.favoriteKey || `${f.school}-${f.major}-${idx}`} className="stripe-stage-draft-item">
                                <span className="stripe-draft-num">{f.slot}</span>
                                <span className={`badge ${hasTier ? f.level : 'badge-neutral'}`}>
                                  {hasTier ? f.level : '暂无法评估'}
                                </span>
                                <span className="stripe-draft-name">{f.displaySchool || f.school}</span>
                                <span className="stripe-draft-major">
                                  {groupLabel ? `${groupLabel} 组` : '未选专业组'}{f.major ? ` · ${f.major}` : ''}
                                </span>
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <div className="stripe-stage-draft-list">
                          {followEntries.slice(0, 4).map((f, idx) => (
                            <div key={f.favoriteKey || `${f.school}-follow-${idx}`} className="stripe-stage-draft-item is-follow">
                              <span className="stripe-draft-num">—</span>
                              <span className="badge badge-neutral">院校收藏</span>
                              <span className="stripe-draft-name">{f.displaySchool || f.school}</span>
                              <span className="stripe-draft-major">院校收藏 · 未选专业组</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {groupEntries.length > 0 && followEntries.length > 0 && (
                        <p className="stripe-draft-follow-note">
                          另有 {followEntries.length} 条院校收藏（未选专业组，不计入 {MAX_VOLUNTEERS} 个有效志愿）
                        </p>
                      )}
                      <button type="button" className="stripe-cta-primary stripe-cta-sm" onClick={onOpenFavorites}>
                        <span>
                          {groupEntries.length > 0
                            ? `打开完整志愿清单 (${groupEntries.length}/${MAX_VOLUNTEERS})`
                            : `管理志愿清单（已选 0 组 · 关注 ${followEntries.length} 所）`}
                        </span>
                        <HoverArrow />
                      </button>
                    </>
                  )
                })()}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
