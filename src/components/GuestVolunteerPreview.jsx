import { useEffect, useMemo, useState } from 'react'
import {
  Bookmark,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Cloud,
  Database,
  Eye,
  GraduationCap,
  Info,
  Lock,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Wallet
} from 'lucide-react'
import {
  evaluateGuestPreviewPreset,
  GUEST_PREVIEW_DISCLOSURE,
  GUEST_PREVIEW_PRESETS
} from '../utils/guestPreviewSample'
import { DEFAULT_TARGET_YEAR, formatNumber } from '../utils/predict'
import { useScoreSegments } from '../hooks/useScoreSegments'
import StripeGradientCanvas from './StripeGradientCanvas'
import { HoverArrow } from './StripePrimitives'

function formatScoreDiff(diff) {
  if (diff == null || !Number.isFinite(Number(diff))) return '—'
  const n = Number(diff)
  return n > 0 ? `+${n} 分` : `${n} 分`
}

function GuestVolunteerCard({ item, targetYear, onGateAction }) {
  const [expanded, setExpanded] = useState(false)
  const latestYear = item.dataYears && item.dataYears.length > 0 ? item.dataYears[0] : null
  const latestRank = latestYear != null ? item.ranks?.[latestYear] : null
  const latestScore = latestYear != null ? item.scores?.[latestYear] : null
  const latestPlan = latestYear != null ? item.planCounts?.[latestYear] : null
  const prob = Math.max(5, Math.min(98, Number(item.probability || 50)))
  const historyYears = (item.dataYears || []).slice().sort((a, b) => b - a)

  return (
    <article className={`guest-card tier-${item.level}`}>
      <div className="guest-card-head">
        <div className="guest-card-head-left">
          <span className={`badge ${item.level}`}>{item.level}</span>
          <span className="guest-diff-pill tabular-nums" title="院校预测等效分 − 考生等效分（基于 2024 年一分一段表）">
            等效分差 {formatScoreDiff(item.scoreDiff)}
          </span>
        </div>
        <button
          type="button"
          className="guest-fav-btn"
          onClick={() => onGateAction({
            type: 'favorite',
            label: '收藏该志愿',
            detail: `${item.school} · ${item.group}组 · ${item.major}`
          })}
          title="登录后可收藏并云端同步"
          aria-label={`收藏 ${item.school} ${item.major}`}
        >
          <span>☆</span>
          <span>收藏</span>
        </button>
      </div>

      <h3 className="guest-card-school">{item.displaySchool || item.school}</h3>

      <div className="school-tags">
        {item.is985 && <span className="tag-tier-985">985</span>}
        {item.is211 && <span className="tag-tier-211">211</span>}
        {item.isDoubleFirstClass && <span className="tag-tier-df">双一流</span>}
        {item.type && <span className="tag-city">{item.type}</span>}
        {item.city && <span className="tag-city">{item.city}</span>}
        {item.dataYears?.length > 0 && (
          <span className="tag-years tabular-nums">{item.dataYears.slice().sort((a, b) => a - b).join('/')}</span>
        )}
      </div>

      <p className="guest-card-major">
        <strong>{item.group} 组</strong> · {item.major}
      </p>

      <div className="guest-card-attrs">
        <div className="guest-attr-row">
          <BookOpen size={13} aria-hidden="true" />
          <span className="guest-attr-label">选科</span>
          <strong className="guest-attr-value">{item.requirement}</strong>
        </div>
        <div className="guest-attr-row">
          <Wallet size={13} aria-hidden="true" />
          <span className="guest-attr-label">学费</span>
          <strong className="guest-attr-value tabular-nums">{item.tuition || '未收录（以院校章程为准）'}</strong>
        </div>
        {latestPlan != null && (
          <div className="guest-attr-row">
            <GraduationCap size={13} aria-hidden="true" />
            <span className="guest-attr-label">{latestYear} 计划</span>
            <strong className="guest-attr-value tabular-nums">{latestPlan} 人</strong>
          </div>
        )}
      </div>

      <div className="rank-grid">
        <div>
          <span>{latestYear ? `${latestYear} 最低分 / 排位` : '最近历史'}</span>
          <strong className="tabular-nums">
            {latestScore ? `${latestScore}分 / ` : ''}{formatNumber(latestRank)}
          </strong>
        </div>
        <div>
          <span>{targetYear} 预测排位</span>
          <strong className="tabular-nums">{formatNumber(item.predictedRank)}</strong>
        </div>
      </div>

      <div className={`probability-line prob-${item.level}`}>
        <div className="probability-meta">
          <span>估算录取概率（风险{item.risk}）</span>
          <strong className="tabular-nums">{item.probability}%</strong>
        </div>
        <div className="probability-bar-track" aria-hidden="true">
          <div className={`probability-bar-fill fill-${item.level}`} style={{ width: `${prob}%` }} />
        </div>
      </div>

      <div className="guest-card-footer">
        <button
          type="button"
          className="guest-detail-toggle"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          <span>{expanded ? '收起历年明细' : '查看 2021–2024 明细'}</span>
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>

        <button
          type="button"
          className="guest-save-inline"
          onClick={() => onGateAction({
            type: 'save',
            label: '加入并保存志愿表',
            detail: `${item.school} · ${item.group}组 · ${item.major}`
          })}
        >
          <Save size={13} />
          <span>加入志愿表</span>
        </button>
      </div>

      {expanded && (
        <div className="guest-history-panel">
          <div className="guest-history-table">
            <div className="guest-history-head">
              <span>年份</span>
              <span>最低分</span>
              <span>最低排位</span>
            </div>
            {historyYears.map((yr) => (
              <div key={yr} className="guest-history-row tabular-nums">
                <span>{yr} 年</span>
                <span>{item.scores?.[yr] ? `${item.scores[yr]} 分` : '—'}</span>
                <span>{formatNumber(item.ranks?.[yr])} 名</span>
              </div>
            ))}
          </div>
          {item.note && <p className="guest-history-note">{item.note}</p>}
        </div>
      )}
    </article>
  )
}

export default function GuestVolunteerPreview({
  targetYear = DEFAULT_TARGET_YEAR,
  presetId: controlledPresetId,
  onPresetChange,
  onRequestLogin
}) {
  const [internalPresetId, setInternalPresetId] = useState(GUEST_PREVIEW_PRESETS[0].id)
  const presetId = controlledPresetId || internalPresetId
  const setPresetId = (nextId) => {
    setInternalPresetId(nextId)
    if (onPresetChange) onPresetChange(nextId)
  }
  const [activeTier, setActiveTier] = useState('全部')
  const [pendingAction, setPendingAction] = useState(null)

  const preset = useMemo(
    () => GUEST_PREVIEW_PRESETS.find((p) => p.id === presetId) || GUEST_PREVIEW_PRESETS[0],
    [presetId]
  )

  const { reference, status: segStatus } = useScoreSegments(preset.subject, targetYear)

  const evaluated = useMemo(
    () => evaluateGuestPreviewPreset(preset, reference, targetYear),
    [preset, reference, targetYear]
  )

  const { grouped, sampleDraft } = evaluated
  const totalCount = grouped.冲.length + grouped.稳.length + grouped.保.length

  useEffect(() => {
    if (!pendingAction) return
    function onKeyDown(e) {
      if (e.key === 'Escape') setPendingAction(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pendingAction])

  function handleConfirmLogin() {
    const action = pendingAction
    setPendingAction(null)
    onRequestLogin(action)
  }

  const visibleTiers = activeTier === '全部' ? ['冲', '稳', '保'] : [activeTier]

  return (
    <div className="guest-page">
      <header className="guest-topnav">
        <div className="guest-topnav-inner">
          <div className="guest-brand">
            <span className="stripe-brand-mark">粤</span>
            <span className="stripe-brand-title">粤志愿</span>
            <span className="guest-mode-pill">
              <Eye size={12} />
              <span>游客只读示例</span>
            </span>
            <span className="guest-unofficial-pill">非官方参考</span>
          </div>

          <div className="guest-topnav-actions">
            <button
              type="button"
              className="guest-nav-action-btn"
              onClick={() => setPendingAction({
                type: 'save',
                label: '保存志愿方案',
                detail: `${preset.label}（冲 ${grouped.冲.length} / 稳 ${grouped.稳.length} / 保 ${grouped.保.length}）`
              })}
            >
              <Save size={14} />
              <span>保存方案</span>
            </button>
            <button
              type="button"
              className="guest-nav-action-btn"
              onClick={() => setPendingAction({
                type: 'sync',
                label: '开启云端同步',
                detail: '登录后支持多设备云端同步个人收藏与志愿排序'
              })}
            >
              <Cloud size={14} />
              <span>云端同步</span>
            </button>
            <button
              type="button"
              className="stripe-cta-primary stripe-cta-sm"
              onClick={() => onRequestLogin({
                type: 'login',
                label: '登录使用完整工作台',
                detail: '登录后可输入个人分数/位次、检索全库院校并保存同步志愿清单'
              })}
            >
              <span>立即登录</span>
              <HoverArrow />
            </button>
          </div>
        </div>
      </header>

      <main className="guest-main">
        {/* Hero & Unofficial Read-only Banner */}
        <section className="guest-hero">
          <div className="guest-hero-bg" aria-hidden="true">
            <StripeGradientCanvas variant="hero" />
          </div>

          <div className="guest-hero-inner">
            <div className="guest-hero-badges">
              <span className="guest-hero-tag">
                <Sparkles size={12} />
                <span>免账号只读预览 · {GUEST_PREVIEW_DISCLOSURE.historicalYearsLabel}广东本科批历史数据</span>
              </span>
              <span className="guest-hero-tag warn">
                <ShieldAlert size={12} />
                <span>非官方工具 · 仅供参考</span>
              </span>
            </div>

            <h1>模拟志愿示例（只读试算）</h1>
            <p className="guest-hero-lead">
              无需注册或登录，即可查看真实历史投档数据下的广东「冲 · 稳 · 保」模拟志愿效果。
              支持切换物理类 / 历史类样例并查看年份、选科、学费与分档依据；需要<strong>收藏、保存或云端同步</strong>时再登录。
            </p>

            <div className="guest-notice-banner" role="note">
              <ShieldAlert size={16} className="guest-notice-icon" aria-hidden="true" />
              <div>
                <strong>非官方声明与只读说明：</strong>
                <span>{GUEST_PREVIEW_DISCLOSURE.unofficialNotice} 当前为只读预览态，不会写入任何本地缓存或云端数据。</span>
              </div>
            </div>
          </div>
        </section>

        {/* Transparent Disclosure Grid: Data Years, Source, Electives/Tuition, Tier Rules */}
        <section className="guest-disclosure-section" aria-label="数据口径与来源说明">
          <div className="guest-disclosure-grid">
            <div className="guest-info-card">
              <div className="guest-info-head">
                <Calendar size={15} />
                <h2>数据年份说明</h2>
              </div>
              <ul>
                <li><strong>历史录取线：</strong>{GUEST_PREVIEW_DISCLOSURE.historicalYearsLabel}（广东本科批专业级）</li>
                <li><strong>一分一段表：</strong>{GUEST_PREVIEW_DISCLOSURE.scoreSegmentYearsLabel}</li>
                <li><strong>目标推演年：</strong>{targetYear} 年（按历史位次加权与趋势斜率估算）</li>
              </ul>
            </div>

            <div className="guest-info-card">
              <div className="guest-info-head">
                <Database size={15} />
                <h2>数据来源与非官方声明</h2>
              </div>
              <p>{GUEST_PREVIEW_DISCLOSURE.dataSource}。</p>
              <p className="guest-info-sub">
                本工具为<strong>非官方</strong>第三方志愿推演参考，学费与招生计划均以各高校当年正式招生章程及广东省教育考试院公告为准。
              </p>
            </div>

            <div className="guest-info-card guest-info-card--wide">
              <div className="guest-info-head">
                <Info size={15} />
                <h2>冲稳保分档口径（等效分差法）</h2>
              </div>
              <p className="guest-tier-formula">{GUEST_PREVIEW_DISCLOSURE.tierFormula}</p>
              <div className="guest-tier-rules">
                {GUEST_PREVIEW_DISCLOSURE.tierRules.map((rule) => (
                  <div key={rule.level} className={`guest-tier-rule tier-${rule.level}`}>
                    <div className="guest-tier-rule-top">
                      <span className={`badge ${rule.level}`}>{rule.level}</span>
                      <strong className="tabular-nums">{rule.rangeLabel}</strong>
                      <span className="guest-tier-prob">{rule.probLabel}</span>
                    </div>
                    <p>{rule.desc}</p>
                  </div>
                ))}
              </div>
              <p className="guest-info-footnote">{GUEST_PREVIEW_DISCLOSURE.excludedRule}</p>
            </div>
          </div>
        </section>

        {/* Preset Candidate Switcher (Read-Only) */}
        <section className="guest-preset-section" aria-label="模拟考生样例切换">
          <div className="guest-preset-card">
            <div className="guest-preset-top">
              <div>
                <p className="stripe-eyebrow">Read-Only Sample Profile</p>
                <h2>选择模拟考生档案（只读）</h2>
                <p className="guest-preset-desc">{preset.description}</p>
              </div>
              <div className="guest-preset-tabs" role="tablist" aria-label="切换科类示例">
                {GUEST_PREVIEW_PRESETS.map((p) => {
                  const active = p.id === preset.id
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`guest-preset-tab ${active ? 'is-active' : ''}`}
                      onClick={() => {
                        setPresetId(p.id)
                        setActiveTier('全部')
                      }}
                    >
                      <strong>{p.shortLabel}</strong>
                      <span>{p.electiveSummary}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="guest-profile-metrics">
              <div className="guest-metric-item">
                <span>科类</span>
                <strong>{preset.subjectLabel}</strong>
              </div>
              <div className="guest-metric-item">
                <span>示例高考分</span>
                <strong className="tabular-nums">{preset.score} 分</strong>
              </div>
              <div className="guest-metric-item">
                <span>{preset.rankRefYear} 年全省位次</span>
                <strong className="tabular-nums">第 {formatNumber(preset.rank)} 名</strong>
              </div>
              <div className="guest-metric-item">
                <span>3+1+2 选科</span>
                <strong>{preset.electiveSummary}</strong>
              </div>
              <div className="guest-metric-item">
                <span>分档参考表</span>
                <strong className="tabular-nums">
                  {reference.year ? `${reference.year} 年历史分段表` : (segStatus === 'loading' ? '加载中…' : '未就绪')}
                </strong>
              </div>
              <button
                type="button"
                className="guest-custom-btn"
                onClick={() => setPendingAction({
                  type: 'custom',
                  label: '输入个人分数并全库筛选',
                  detail: '登录后可自定义分数、位次、城市、专业方向并筛选完整院校库'
                })}
              >
                <SlidersHorizontal size={14} />
                <span>输入我的分数 / 位次</span>
              </button>
            </div>
          </div>
        </section>

        {/* Read-only Volunteer Matrix */}
        <section className="guest-matrix-section" aria-label="模拟志愿推荐结果">
          <div className="guest-matrix-head">
            <div>
              <p className="stripe-eyebrow">Simulated Recommendation Matrix</p>
              <h2 className="stripe-section-title">
                冲稳保模拟志愿清单
                <span className="stripe-title-count tabular-nums">{totalCount} 条核验样例</span>
              </h2>
            </div>

            <div className="guest-tier-filters" role="group" aria-label="按档位筛选">
              {[
                { key: '全部', count: totalCount },
                { key: '冲', count: grouped.冲.length },
                { key: '稳', count: grouped.稳.length },
                { key: '保', count: grouped.保.length }
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  className={`guest-tier-filter-btn ${activeTier === tab.key ? 'is-active' : ''}`}
                  onClick={() => setActiveTier(tab.key)}
                >
                  {tab.key !== '全部' && <span className={`badge ${tab.key}`}>{tab.key}</span>}
                  <span>{tab.key === '全部' ? '全部梯队' : `${tab.key}梯队`}</span>
                  <strong className="tabular-nums">{tab.count}</strong>
                </button>
              ))}
            </div>
          </div>

          {segStatus === 'loading' && (
            <div className="empty-state-box" role="status">
              <p className="empty-text">正在加载 2024 年广东省一分一段参考表以计算冲稳保分档…</p>
            </div>
          )}

          {segStatus === 'fallback' && (
            <div className="empty-state-box" role="status">
              <p className="empty-text">一分一段参考表加载失败，暂时无法计算冲稳保分档，请刷新重试。</p>
            </div>
          )}

          {segStatus === 'ready' && (
            <div className={`guest-columns ${activeTier === '全部' ? 'is-three-col' : 'is-single-col'}`}>
              {visibleTiers.map((tier) => (
                <div key={tier} className="guest-column">
                  <div className="column-head">
                    <div className="column-head-left">
                      <span className={`badge ${tier}`}>{tier}</span>
                      <h3>
                        {tier === '冲' && '冲刺梯队'}
                        {tier === '稳' && '稳妥梯队'}
                        {tier === '保' && '保底梯队'}
                      </h3>
                    </div>
                    <span className="column-count tabular-nums">{grouped[tier].length} 项</span>
                  </div>

                  <div className="guest-column-cards">
                    {grouped[tier].map((item) => (
                      <GuestVolunteerCard
                        key={item.id}
                        item={item}
                        targetYear={targetYear}
                        onGateAction={setPendingAction}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Read-only Simulated Volunteer Draft Table Preview */}
        <section className="guest-draft-section" aria-label="模拟志愿表组合示例">
          <div className="guest-draft-card">
            <div className="guest-draft-head">
              <div>
                <p className="stripe-eyebrow">Read-Only Draft Preview</p>
                <h2>模拟志愿表组合预览（冲 2 · 稳 2 · 保 2）</h2>
                <p className="guest-draft-sub">
                  以下展示由当前示例自动编排的 6 条梯度志愿结构（只读）。登录后可自由增删、拖拽调序、导出并跨设备云端同步。
                </p>
              </div>
              <div className="guest-draft-actions">
                <button
                  type="button"
                  className="stripe-cta-secondary stripe-cta-sm"
                  onClick={() => setPendingAction({
                    type: 'favorite',
                    label: '收藏全部示例志愿',
                    detail: `${preset.label} · 共 ${sampleDraft.length} 条模拟志愿`
                  })}
                >
                  <Bookmark size={14} />
                  <span>收藏全部示例</span>
                </button>
                <button
                  type="button"
                  className="stripe-cta-secondary stripe-cta-sm"
                  onClick={() => setPendingAction({
                    type: 'save',
                    label: '保存模拟志愿方案',
                    detail: `${preset.label} 志愿表草案`
                  })}
                >
                  <Save size={14} />
                  <span>保存志愿方案</span>
                </button>
                <button
                  type="button"
                  className="stripe-cta-primary stripe-cta-sm"
                  onClick={() => setPendingAction({
                    type: 'sync',
                    label: '开启云端同步',
                    detail: '将志愿表同步至个人账号，随时在电脑和手机继续调整'
                  })}
                >
                  <Cloud size={14} />
                  <span>同步到云端</span>
                  <HoverArrow />
                </button>
              </div>
            </div>

            {sampleDraft.length > 0 && (
              <div className="guest-draft-table-wrap">
                <table className="guest-draft-table">
                  <thead>
                    <tr>
                      <th>志愿序</th>
                      <th>档位</th>
                      <th>院校与专业组</th>
                      <th>选科要求</th>
                      <th>学费</th>
                      <th>2024 最低分 / 排位</th>
                      <th>{targetYear} 预测排位</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sampleDraft.map((item, idx) => (
                      <tr key={item.id}>
                        <td className="tabular-nums"><strong>志愿 {idx + 1}</strong></td>
                        <td><span className={`badge ${item.level}`}>{item.level}</span></td>
                        <td>
                          <strong>{item.school}</strong>
                          <div className="guest-draft-major-sub">{item.group}组 · {item.major}（{item.city}）</div>
                        </td>
                        <td>{item.requirement}</td>
                        <td className="tabular-nums">{item.tuition}</td>
                        <td className="tabular-nums">
                          {item.scores?.[2024] ? `${item.scores[2024]}分 / ` : ''}{formatNumber(item.ranks?.[2024])}
                        </td>
                        <td className="tabular-nums">
                          <strong>{formatNumber(item.predictedRank)}</strong>
                          <span className="guest-draft-prob">（约 {item.probability}%）</span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => setPendingAction({
                              type: 'favorite',
                              label: '收藏该志愿',
                              detail: `${item.school} · ${item.group}组 · ${item.major}`
                            })}
                          >
                            ☆ 收藏
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Login Guidance Modal triggered only when guest clicks save / favorite / sync / custom */}
      {pendingAction && (
        <div
          className="modal-backdrop"
          onClick={() => setPendingAction(null)}
        >
          <div
            className="modal guest-login-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="guest-gate-title"
          >
            <div className="guest-gate-badge">
              <Lock size={14} />
              <span>需要登录账号</span>
            </div>
            <h3 id="guest-gate-title">登录后即可{pendingAction.label}</h3>
            {pendingAction.detail && (
              <p className="guest-gate-target">
                <span>目标内容：</span>
                <strong>{pendingAction.detail}</strong>
              </p>
            )}
            <p className="modal-hint">
              当前为免账号只读模拟志愿示例，未登录状态下不会保存、收藏或向云端写入任何数据。
              使用邮箱验证码或密码登录后，即可解锁全库院校筛选、自选志愿收藏与跨设备云端同步。
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="stripe-cta-secondary"
                onClick={() => setPendingAction(null)}
              >
                继续只读预览
              </button>
              <button
                type="button"
                className="stripe-cta-primary"
                onClick={handleConfirmLogin}
              >
                <span>立即去登录</span>
                <HoverArrow />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
