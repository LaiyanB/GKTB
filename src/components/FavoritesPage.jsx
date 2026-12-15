import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileSpreadsheet,
  GripVertical,
  Lock,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Trash2
} from 'lucide-react'
import { DEFAULT_TARGET_YEAR, formatNumber } from '../utils/predict'
import {
  auditVolunteerList,
  buildVolunteerCsv,
  MAX_VOLUNTEERS,
  STRATEGY_PROFILES
} from '../utils/volunteerAudit'
import { HoverArrow } from './StripePrimitives'

const STRATEGY_STORAGE_KEY = 'gd-volunteer-strategy-v1'
export const LOGIN_UNLOCK_MESSAGE = '登录后免费解锁完整 45 志愿表、梯度风险体检与 Excel/打印导出（已选志愿将自动保留）'

function readSavedStrategy() {
  try {
    const saved = window?.localStorage?.getItem(STRATEGY_STORAGE_KEY)
    return saved && STRATEGY_PROFILES[saved] ? saved : 'balanced'
  } catch {
    return 'balanced'
  }
}

function getLatestYearAndRank(item) {
  if (!item || !item.ranks) return { year: null, rank: null }
  const years = Array.isArray(item.dataYears) && item.dataYears.length > 0
    ? item.dataYears.map(Number).filter(Boolean).sort((a, b) => b - a)
    : Object.keys(item.ranks).map(Number).filter(Boolean).sort((a, b) => b - a)
  const latestYear = years[0] ?? null
  const latestRank = latestYear != null ? item.ranks[latestYear] : null
  return { year: latestYear, rank: latestRank }
}

function formatDateCompact(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return { compact: `${y}${m}${d}`, hyphenated: `${y}-${m}-${d}` }
}

function RemovalDialog({ item, count, onCancel, onConfirm }) {
  const dialogRef = useRef(null)
  useEffect(() => {
    dialogRef.current.showModal()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className="fav-removal-dialog"
      aria-labelledby="fav-removal-title"
      aria-describedby="fav-removal-description"
      onClose={(event) => {
        if (event.currentTarget.returnValue === 'confirm') onConfirm()
        else onCancel()
      }}
    >
      <h3 id="fav-removal-title">{item ? '移出这条志愿？' : '清空全部志愿？'}</h3>
      <p id="fav-removal-description">
        {item
          ? [item.displaySchool || item.school, item.group && `${item.group} 组`, item.major].filter(Boolean).join(' · ')
          : <>将删除工作台中的全部 <strong>{count}</strong> 条志愿，清空后无法撤销。</>}
      </p>
      <form method="dialog" className="fav-actions">
        <button type="submit" className="fav-action-btn" value="cancel">
          取消
        </button>
        <button type="submit" className="fav-action-btn confirm-removal" value="confirm">
          {item ? '确认移出' : '确认清空'}
        </button>
      </form>
    </dialog>
  )
}

export default function FavoritesPage({
  favorites = [],
  isLoggedIn,
  isGuest,
  onRequestLogin,
  candidateSummary = null,
  onRemove,
  onReorder,
  onClear,
  onSort,
  onSelectSchool,
  onFavorite,
  isFavorited,
  targetYear = DEFAULT_TARGET_YEAR
}) {
  const [dragIndex, setDragIndex] = useState(null)
  const [overIndex, setOverIndex] = useState(null)
  const [toast, setToast] = useState('')
  const [strategy, setStrategy] = useState(readSavedStrategy)
  const [exportOpen, setExportOpen] = useState(false)
  const [removal, setRemoval] = useState(null)

  const exportMenuRef = useRef(null)
  const toastTimerRef = useRef(null)

  const safeFavorites = Array.isArray(favorites) ? favorites : []
  const effectiveLoggedIn = typeof isLoggedIn === 'boolean'
    ? isLoggedIn
    : (typeof isGuest === 'boolean' ? !isGuest : false)

  const audit = useMemo(
    () => auditVolunteerList(safeFavorites, strategy),
    [safeFavorites, strategy]
  )

  const showToast = useCallback((msg) => {
    setToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(''), 2400)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!exportOpen) return undefined
    function handleOutsideClick(e) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportOpen(false)
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') setExportOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [exportOpen])

  const handleSelectStrategy = useCallback((nextKey) => {
    if (!STRATEGY_PROFILES[nextKey]) return
    setStrategy(nextKey)
    try {
      window?.localStorage?.setItem(STRATEGY_STORAGE_KEY, nextKey)
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [])

  const requireLogin = useCallback(() => {
    if (effectiveLoggedIn) return true
    if (onRequestLogin) {
      onRequestLogin(LOGIN_UNLOCK_MESSAGE)
    } else {
      showToast('请先登录后使用该功能')
    }
    return false
  }, [effectiveLoggedIn, onRequestLogin, showToast])

  const handleCopyList = useCallback(() => {
    setExportOpen(false)
    if (!requireLogin()) return
    const text = safeFavorites.map(function (f, i) {
      const name = f.displaySchool || f.school
      const detail = f.kind === 'school'
        ? '院校收藏'
        : (f.major ? (f.group ? `${f.group}组 · ${f.major}` : f.major) : '')
      return `${i + 1}. ${name}${detail ? ` · ${detail}` : ''}${f.city ? `  ${f.city}` : ''}`
    }).join('\n')
    navigator.clipboard.writeText(text).then(
      function () { showToast(`已复制 ${safeFavorites.length} 个志愿名单到剪贴板`) },
      function () { showToast('复制失败，请手动选择复制') }
    )
  }, [safeFavorites, requireLogin, showToast])

  const handleExportCsv = useCallback(() => {
    setExportOpen(false)
    if (!requireLogin()) return
    const csv = buildVolunteerCsv(safeFavorites, targetYear)
    const { compact } = formatDateCompact()
    const filename = `粤志愿-志愿草表-${compact}.csv`
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', filename)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    showToast(`已导出 ${safeFavorites.length} 条志愿至 ${filename}`)
  }, [safeFavorites, targetYear, requireLogin, showToast])

  const handlePrintSheet = useCallback(() => {
    setExportOpen(false)
    if (!requireLogin()) return
    setTimeout(() => {
      window.print()
    }, 60)
  }, [requireLogin])

  const handleFixOrder = useCallback(() => {
    if (onSort) {
      onSort()
      showToast('已按 冲 → 稳 → 保 及预测位次一键修正排序')
    }
  }, [onSort, showToast])

  const handleDragStart = useCallback(function (e, index) {
    setDragIndex(index)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(index))
  }, [])

  const handleDragOver = useCallback(function (e, index) {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setOverIndex(index)
  }, [])

  const handleDrop = useCallback(function (e, dropIndex) {
    e.preventDefault()
    setOverIndex(null)
    if (dragIndex === null || dragIndex === dropIndex) return
    onReorder(dragIndex, dropIndex)
    setDragIndex(null)
  }, [dragIndex, onReorder])

  const handleDragEnd = useCallback(function () {
    setDragIndex(null)
    setOverIndex(null)
  }, [])

  if (safeFavorites.length === 0) {
    return (
      <section className="fav-page">
        <div className="fav-header">
          <div>
            <p className="stripe-eyebrow">Volunteer Workbench · 45 Slots</p>
            <h2>广东 45 志愿工作台</h2>
          </div>
        </div>
        <div className="fav-empty">
          <div className="fav-empty-icon">☆</div>
          <h3>还没有添加志愿</h3>
          <p>在推荐结果中点击院校卡片右上角的 ☆ 即可加入自选清单，支持 45 志愿梯度体检、拖拽重排与表格导出。</p>
        </div>
      </section>
    )
  }

  const isOverLimit = audit.total > MAX_VOLUNTEERS
  const chongWidth = isOverLimit ? 0 : (audit.counts.chong / MAX_VOLUNTEERS) * 100
  const wenWidth = isOverLimit ? 0 : (audit.counts.wen / MAX_VOLUNTEERS) * 100
  const baoWidth = isOverLimit ? 0 : (audit.counts.bao / MAX_VOLUNTEERS) * 100
  const otherWidth = isOverLimit ? 0 : (audit.counts.other / MAX_VOLUNTEERS) * 100
  const visibleIssues = audit.issues.slice(0, 3)
  const { hyphenated: printDate } = formatDateCompact()

  return (
    <section className="fav-page">
      {removal && removal.list === safeFavorites && (
        <RemovalDialog
          item={removal.item}
          count={safeFavorites.length}
          onCancel={() => setRemoval(null)}
          onConfirm={() => {
            setRemoval(null)
            if (removal.item) onRemove(removal.item)
            else onClear()
          }}
        />
      )}
      {toast && (
        <div className="stripe-toast" role="status">
          <Check size={14} />
          <span>{toast}</span>
        </div>
      )}

      <div className="fav-header">
        <div>
          <p className="stripe-eyebrow">Volunteer Workbench · 45 Slots</p>
          <h2>广东 45 志愿工作台</h2>
        </div>
      </div>

      {/* 紧凑单卡状态台：第 1 行容量与三色进度 + 策略切换；第 2 行按需梯度体检 */}
      <div className={'fav-workbench-card' + (isOverLimit ? ' is-over-limit' : '')}>
        <div className="fav-wb-top">
          <div className="fav-wb-capacity">
            <div className="fav-wb-count-row">
              <span className={'fav-wb-count' + (isOverLimit ? ' over' : '')}>
                已选 <strong className="tabular-nums">{audit.total}</strong> / {MAX_VOLUNTEERS} 个志愿
              </span>
              <div className="fav-wb-tier-pills tabular-nums">
                <span className="fav-tier-pill chong">冲 {audit.counts.chong}</span>
                <span className="fav-tier-pill wen">稳 {audit.counts.wen}</span>
                <span className="fav-tier-pill bao">保 {audit.counts.bao}</span>
              </div>
            </div>
            <div
              className={'fav-progress-track' + (isOverLimit ? ' over' : '')}
              role="progressbar"
              aria-valuenow={audit.total}
              aria-valuemin={0}
              aria-valuemax={MAX_VOLUNTEERS}
              aria-label={`已选 ${audit.total} 个志愿，上限 ${MAX_VOLUNTEERS} 个`}
            >
              {isOverLimit ? (
                <span className="fav-progress-seg over" style={{ width: '100%' }} />
              ) : (
                <>
                  {chongWidth > 0 && <span className="fav-progress-seg chong" style={{ width: `${chongWidth}%` }} />}
                  {wenWidth > 0 && <span className="fav-progress-seg wen" style={{ width: `${wenWidth}%` }} />}
                  {baoWidth > 0 && <span className="fav-progress-seg bao" style={{ width: `${baoWidth}%` }} />}
                  {otherWidth > 0 && <span className="fav-progress-seg other" style={{ width: `${otherWidth}%` }} />}
                </>
              )}
            </div>
          </div>

          <div className="fav-strategy-switch" role="group" aria-label="志愿梯度策略参考">
            {Object.values(STRATEGY_PROFILES).map((item) => {
              const active = strategy === item.key
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={active}
                  className={'fav-strategy-btn' + (active ? ' active' : '')}
                  onClick={() => handleSelectStrategy(item.key)}
                  title={item.description}
                >
                  <span>{item.label}</span>
                  <span className="fav-strategy-ratio tabular-nums">({item.shortRatio})</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="fav-wb-audit">
          {effectiveLoggedIn ? (
            audit.healthy ? (
              <div className="fav-audit-ok" role="status">
                <ShieldCheck size={14} aria-hidden="true" />
                <span>✓ 当前志愿梯度结构合理</span>
              </div>
            ) : (
              <ul className="fav-audit-list" aria-label="梯度体检提醒">
                {visibleIssues.map((issue) => (
                  <li key={issue.id} className={'fav-audit-item ' + issue.severity}>
                    <ShieldAlert size={14} aria-hidden="true" />
                    <span className="fav-audit-msg">{issue.message}</span>
                    {issue.fixable && onSort && (
                      <button
                        type="button"
                        className="fav-audit-fix-btn"
                        onClick={handleFixOrder}
                      >
                        一键修正排序
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )
          ) : (
            <div className="fav-audit-guest" role="status">
              <div className="fav-audit-guest-text">
                <Lock size={13} aria-hidden="true" />
                <span>
                  {audit.issues.length > 0
                    ? `检测到 ${audit.issues.length} 项可优化风险 · 登录后免费查看完整梯度体检`
                    : '登录后解锁完整 45 志愿表、梯度体检与云端同步'}
                </span>
              </div>
              <button
                type="button"
                className="fav-audit-login-btn"
                onClick={requireLogin}
              >
                立即登录
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 工具栏保持 3 个主按钮：自动排序 | 导出志愿表 ▾ | 全部清空 */}
      <div className="fav-actions">
        <button type="button" className="fav-action-btn" onClick={handleFixOrder}>
          <ArrowUpDown size={14} />
          <span>自动排序（冲→稳→保）</span>
        </button>

        <div className="fav-export-wrap" ref={exportMenuRef}>
          <button
            type="button"
            className={'fav-action-btn' + (exportOpen ? ' active' : '')}
            aria-haspopup="menu"
            aria-expanded={exportOpen}
            onClick={() => setExportOpen((v) => !v)}
          >
            <Download size={14} />
            <span>导出志愿表</span>
            <ChevronDown size={14} className={'fav-export-caret' + (exportOpen ? ' open' : '')} />
          </button>

          {exportOpen && (
            <div className="fav-export-menu" role="menu" aria-label="导出志愿表选项">
              <button type="button" role="menuitem" className="fav-export-item" onClick={handleCopyList}>
                <Copy size={14} />
                <span>复制文字清单</span>
                {!effectiveLoggedIn && <Lock size={12} className="fav-export-lock" aria-hidden="true" />}
              </button>
              <button type="button" role="menuitem" className="fav-export-item" onClick={handleExportCsv}>
                <FileSpreadsheet size={14} />
                <span>导出 Excel 表格 (.csv)</span>
                {!effectiveLoggedIn && <Lock size={12} className="fav-export-lock" aria-hidden="true" />}
              </button>
              <button type="button" role="menuitem" className="fav-export-item" onClick={handlePrintSheet}>
                <Printer size={14} />
                <span>打印 / 导出 PDF 草表</span>
                {!effectiveLoggedIn && <Lock size={12} className="fav-export-lock" aria-hidden="true" />}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className="fav-action-btn danger"
          onClick={() => setRemoval({ list: safeFavorites })}
        >
          <Trash2 size={14} />
          <span>全部清空</span>
        </button>
      </div>

      <div className="fav-grid">
        {safeFavorites.map(function (item, index) {
          var displayName = item.displaySchool || item.school
          var favorited = isFavorited ? isFavorited(item) : false
          var { year: latestYear, rank: latestRank } = getLatestYearAndRank(item)

          return (
            <div
              key={item.favoriteKey || `${displayName}-${item.group || ''}-${item.major || ''}-${index}`}
              className={'fav-card' + (dragIndex === index ? ' dragging' : '') + (overIndex === index && dragIndex !== index ? ' drag-over' : '')}
              draggable
              onDragStart={function (e) { handleDragStart(e, index) }}
              onDragOver={function (e) { handleDragOver(e, index) }}
              onDrop={function (e) { handleDrop(e, index) }}
              onDragEnd={handleDragEnd}
            >
              <div className="fav-card-top">
                <span className="fav-drag-handle" aria-hidden="true"><GripVertical size={14} /></span>
                <span className="fav-card-index tabular-nums">{index + 1}</span>
                <div className="fav-card-badges">
                  {item.kind === 'school'
                    ? <span className="badge 稳">院校</span>
                    : <span className={'badge ' + (item.level || '稳')}>{item.level || '?'}</span>}
                  {item.is985 && <span className="tag-985">985</span>}
                  {item.is211 && <span className="tag-211">211</span>}
                  {item.isDoubleFirstClass && <span className="tag-df">双一流</span>}
                </div>
                <div className="fav-card-spacer" />
                {onFavorite && (
                  <button
                    type="button"
                    className={'fav-btn-sm' + (favorited ? ' favorited' : '')}
                    onClick={function (e) {
                      e.stopPropagation()
                      if (favorited) setRemoval({ list: safeFavorites, item })
                      else onFavorite(item)
                    }}
                    title={favorited ? '取消收藏' : '加入自选'}
                  >{favorited ? '★' : '☆'}</button>
                )}
                <button
                  type="button"
                  className="fav-card-remove"
                  onClick={function (e) { e.stopPropagation(); setRemoval({ list: safeFavorites, item }) }}
                  aria-label={`移出第 ${index + 1} 条志愿：${displayName}`}
                  title="移出清单"
                >×</button>
              </div>

              <h3
                className="fav-card-school"
                onClick={function () { if (onSelectSchool) onSelectSchool(displayName) }}
              >
                <span>{displayName}</span>
                <HoverArrow size={0.85} />
              </h3>

              <p className="fav-card-major">
                {item.kind === 'school'
                  ? '院校收藏'
                  : `${item.group ? `${item.group} 组 · ` : ''}${item.major || '综合专业组'}`}
                {item.city ? ` · ${item.city}` : ''}
              </p>

              <div className="fav-card-ranks tabular-nums">
                <div><span>{latestYear != null ? latestYear : '往年'} 排位</span><strong>{latestRank ? formatNumber(latestRank) : '—'}</strong></div>
                <div><span>{item.targetYear || targetYear} 预测</span><strong>{item.predictedRank ? formatNumber(item.predictedRank) : '—'}</strong></div>
              </div>

              <div className="fav-card-reorder">
                <button
                  type="button"
                  className="reorder-btn"
                  disabled={index === 0}
                  title="上移"
                  onClick={function (e) { e.stopPropagation(); onReorder(index, index - 1) }}
                ><ChevronUp size={14} /> 上移</button>
                <button
                  type="button"
                  className="reorder-btn"
                  disabled={index === safeFavorites.length - 1}
                  title="下移"
                  onClick={function (e) { e.stopPropagation(); onReorder(index, index + 1) }}
                ><ChevronDown size={14} /> 下移</button>
              </div>
            </div>
          )
        })}
      </div>

      {/* 仅在 @media print 展示的 A4 干净打印草表 */}
      <div className="fav-print-sheet" aria-hidden="true">
        <div className="fav-print-head">
          <h1>广东省 {targetYear} 年本科平行志愿填报草表</h1>
          <div className="fav-print-meta">
            <span>科类：{candidateSummary?.subjectLabel || '—'}</span>
            <span>分数：{candidateSummary?.score ? `${candidateSummary.score} 分` : '—'}</span>
            <span>全省排位：{candidateSummary?.rank ? formatNumber(candidateSummary.rank) : '—'}</span>
            <span>志愿数量：{safeFavorites.length} / {MAX_VOLUNTEERS}</span>
            <span>导出日期：{printDate}</span>
          </div>
        </div>
        <table className="fav-print-table">
          <thead>
            <tr>
              <th>序号</th>
              <th>冲稳保</th>
              <th>院校名称</th>
              <th>专业组</th>
              <th>专业名称</th>
              <th>往年最低排位</th>
              <th>{targetYear}预测排位</th>
            </tr>
          </thead>
          <tbody>
            {safeFavorites.map((item, index) => {
              const displayName = item.displaySchool || item.school
              const { rank: latestRank } = getLatestYearAndRank(item)
              return (
                <tr key={`print-${item.favoriteKey || displayName}-${index}`}>
                  <td>{index + 1}</td>
                  <td>{item.kind === 'school' ? '院校' : (item.level || '—')}</td>
                  <td>{displayName}</td>
                  <td>{item.group || '—'}</td>
                  <td>{item.kind === 'school' ? '院校收藏' : (item.major || '综合专业组')}</td>
                  <td>{latestRank ? formatNumber(latestRank) : '—'}</td>
                  <td>{item.predictedRank ? formatNumber(item.predictedRank) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
