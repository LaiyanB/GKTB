import React, { useEffect, useMemo, useRef, useState, useDeferredValue } from 'react'
import { Search, X } from 'lucide-react'
import { DEFAULT_TARGET_YEAR, formatNumber, forecastSchool } from '../utils/predict'
import { searchSchools, summarizeRequirements } from '../utils/schoolSearch'
import { SCHOOL_SEARCH_LISTBOX_ID, schoolSearchOptionId, resolveSchoolSearchKeyAction } from '../utils/schoolSearchKeyboard'
import { HoverArrow } from './StripePrimitives'


function SchoolBadges({ school }) {
  const tags = []
  if (school.is_985) tags.push('985')
  if (school.is_211) tags.push('211')
  if (school.is_double_first_class) tags.push('双一流')
  if (!tags.length) return null
  return (
    <div className="sch-badges">
      {tags.map(function (t) { return <span key={t} className="sch-badge">{t}</span> })}
    </div>
  )
}

/* ── Stripe-styled animated SVG rank chart ── */
export function SchoolRankChart({ subjectData, subject, targetYear = DEFAULT_TARGET_YEAR }) {
  const prediction = useMemo(() => forecastSchool(subjectData, subject, targetYear), [subjectData, subject, targetYear])
  const [step, setStep] = useState(0)
  const [showPrediction, setShowPrediction] = useState(false)
  const gradId = useRef(`stripe-chart-area-${Math.random().toString(36).slice(2, 8)}`)

  useEffect(() => {
    setStep(0)
    setShowPrediction(false)
    if (!prediction) return
    const n = prediction.years.length
    if (n === 0) return
    const totalSteps = n * 2 - 1
    let timers = []
    for (let s = 1; s <= totalSteps; s++) {
      timers.push(setTimeout(() => setStep(s), s * 180))
    }
    timers.push(setTimeout(() => setShowPrediction(true), (totalSteps + 1) * 180 + 180))
    return () => timers.forEach(clearTimeout)
  }, [prediction])

  if (!prediction) {
    return <p className="sch-empty">暂无排位数据，无法生成图表</p>
  }

  const { years, ranks, predictedRank, residuals } = prediction
  const predYear = prediction.targetYear || targetYear
  if (years.length === 0) {
    return <p className="sch-empty">暂无排位数据，无法生成图表</p>
  }

  const VIEW = { W: 640, H: 360, L: 88, R: 54, T: 34, B: 48 }
  const PLOT = { W: VIEW.W - VIEW.L - VIEW.R, H: VIEW.H - VIEW.T - VIEW.B }
  const X_OFFSET = VIEW.L
  const Y_OFFSET = VIEW.T
  const INNER_PAD = 34

  // 动态按真实年份间隔构造横轴（缺失年份如 2025 保留真实时间间隔，不把 2026 误标成 2025）
  const minYear = Math.min(...years, predYear - 1)
  const YEAR_SLOTS = []
  for (let y = minYear; y <= predYear; y += 1) {
    YEAR_SLOTS.push(y)
  }
  const slotSpan = Math.max(YEAR_SLOTS.length - 1, 1)
  const ALL_X = YEAR_SLOTS.map((_, i) =>
    X_OFFSET + INNER_PAD + (i / slotSpan) * (PLOT.W - INNER_PAD * 2)
  )

  const allRanks = [...ranks, predictedRank]
  const rawMin = Math.min(...allRanks)
  const rawMax = Math.max(...allRanks)
  const pad = Math.max(Math.round((rawMax - rawMin) * 0.18), 500)
  const paddedMin = Math.max(0, rawMin - pad)
  const paddedMax = rawMax + pad
  const range = paddedMax - paddedMin || 1

  const toY = (r) => Y_OFFSET + (1 - (r - paddedMin) / range) * PLOT.H

  const dots = years.map((y, idx) => {
    const rank = ranks[idx]
    const residual = residuals[idx]
    const slotIndex = YEAR_SLOTS.indexOf(y)
    const visible = step >= idx * 2 + 1
    return {
      year: y,
      rank,
      residual,
      x: ALL_X[slotIndex >= 0 ? slotIndex : 0],
      y: toY(rank),
      visible,
    }
  })

  const predX = ALL_X[YEAR_SLOTS.length - 1]
  const predY = toY(predictedRank)

  const yTickCount = 5
  const rawStep = (paddedMax - paddedMin) / yTickCount
  const magnitude = rawStep > 0 ? Math.pow(10, Math.floor(Math.log10(rawStep))) : 1
  const yStep = Math.max(1, Math.round(rawStep / magnitude)) * magnitude
  const yTicks = []
  for (let v = Math.ceil(paddedMin / yStep) * yStep; v <= paddedMax; v += yStep) {
    yTicks.push(v)
  }

  const segments = []
  for (let i = 0; i < dots.length - 1; i++) {
    segments.push({
      x1: dots[i].x, y1: dots[i].y,
      x2: dots[i + 1].x, y2: dots[i + 1].y,
      visible: step >= (i + 1) * 2,
    })
  }

  // Soft indigo area fill under visible historical points
  const areaPoints = dots.length >= 2
    ? `M ${dots[0].x} ${Y_OFFSET + PLOT.H} ` +
      dots.map((d) => `L ${d.x} ${d.y}`).join(' ') +
      ` L ${dots[dots.length - 1].x} ${Y_OFFSET + PLOT.H} Z`
    : ''

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${VIEW.W} ${VIEW.H}`} className="rank-chart" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={gradId.current} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#533afd" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#533afd" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* axes */}
        <line x1={X_OFFSET} y1={Y_OFFSET} x2={X_OFFSET} y2={Y_OFFSET + PLOT.H} stroke="#e2e8f0" strokeWidth="1" />
        <line x1={X_OFFSET} y1={Y_OFFSET + PLOT.H} x2={X_OFFSET + PLOT.W} y2={Y_OFFSET + PLOT.H} stroke="#e2e8f0" strokeWidth="1" />

        {/* Y grid lines + labels */}
        {yTicks.map((v) => {
          const y = toY(v)
          return (
            <g key={v}>
              <line x1={X_OFFSET} y1={y} x2={X_OFFSET + PLOT.W} y2={y} stroke="#eef2f7" strokeWidth="1" strokeDasharray="4,4" />
              <text x={X_OFFSET - 10} y={y + 4} textAnchor="end" className="chart-axis-label">{formatNumber(v)}</text>
            </g>
          )
        })}

        {/* Area glow under historical line */}
        {areaPoints && step >= dots.length * 2 - 1 && (
          <path d={areaPoints} fill={`url(#${gradId.current})`} className="chart-area-fill" />
        )}

        {/* X labels */}
        {YEAR_SLOTS.map((year, i) => {
          const x = ALL_X[i]
          const isPred = year === predYear
          return (
            <text key={year} x={x} y={Y_OFFSET + PLOT.H + 22} textAnchor="middle" className={'chart-year-label' + (isPred ? ' pred' : '')}>
              {year}{isPred ? ' 预测' : ''}
            </text>
          )
        })}

        {/* historical line segments */}
        {segments.map((seg, i) => (
          <line
            key={'seg-' + i}
            x1={seg.x1} y1={seg.y1}
            x2={seg.x2} y2={seg.y2}
            stroke="#533afd" strokeWidth="2.5" strokeLinecap="round"
            className={seg.visible ? 'chart-seg visible' : 'chart-seg'}
          />
        ))}

        {/* prediction segment */}
        {showPrediction && dots.length > 0 && (
          <line
            x1={dots[dots.length - 1].x} y1={dots[dots.length - 1].y}
            x2={predX} y2={predY}
            stroke="#e5484d" strokeWidth="2.25" strokeDasharray="5,4" strokeLinecap="round"
            className="chart-pred-seg"
          />
        )}

        {/* historical data points */}
        {dots.map((d, i) => (
          <g key={'dot-' + i} className={d.visible ? 'chart-point visible' : 'chart-point'}>
            <circle cx={d.x} cy={d.y} r="5.5" fill="#533afd" stroke="#fff" strokeWidth="2.5" />
            <text x={d.x} y={d.y - 12} textAnchor="middle" className="chart-rank-label">
              {formatNumber(d.rank)}
            </text>
          </g>
        ))}

        {/* prediction point with Stripe coral glow */}
        {showPrediction && (
          <g className="chart-pred-point">
            <circle cx={predX} cy={predY} r="15" fill="none" stroke="#e5484d" strokeWidth="1.5" className="pred-point-glow" />
            <circle cx={predX} cy={predY} r="6.5" fill="#e5484d" stroke="#fff" strokeWidth="2.5" />
            <g className="pred-callout">
              <rect
                x={Math.min(VIEW.W - 114, predX - 54)}
                y={Math.max(4, predY - 38)}
                width="108"
                height="24"
                rx="6"
                fill="#0a2540"
              />
              <text
                x={Math.min(VIEW.W - 60, predX)}
                y={Math.max(20, predY - 22)}
                textAnchor="middle"
                fill="#fff"
                fontSize="11"
                fontWeight="600"
              >
                预测 {formatNumber(predictedRank)} 名
              </text>
            </g>
          </g>
        )}

        <text
          x={16}
          y={Y_OFFSET + PLOT.H / 2}
          textAnchor="middle"
          className="chart-axis-title"
          transform={`rotate(-90, 16, ${Y_OFFSET + PLOT.H / 2})`}
        >
          最低投档排位
        </text>
      </svg>

      <div className="chart-table-wrap">
        <table className="sch-table">
          <thead>
            <tr>
              <th>年份</th>
              <th>最低分</th>
              <th>最低排位</th>
            </tr>
          </thead>
          <tbody>
            {years.slice().reverse().map(y => {
              var d = subjectData[String(y)]
              return (
                <tr key={y}>
                  <td className="tabular-nums">{y}</td>
                  <td className="tabular-nums">{d && d.min_score ? d.min_score : '-'}</td>
                  <td className="tabular-nums">{d && d.min_rank ? formatNumber(d.min_rank) : '-'}</td>
                </tr>
              )
            })}
            <tr className="pred-row">
              <td>{predYear} (预测)</td>
              <td>-</td>
              <td className="tabular-nums"><strong>{formatNumber(predictedRank)}</strong></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

export { SchoolBadges }

function latestSubjectEntry(subjectObj) {
  if (!subjectObj) return null
  var years = Object.keys(subjectObj).map(Number).filter(Boolean).sort(function (a, b) { return b - a })
  if (years.length === 0) return null
  return { year: years[0], data: subjectObj[String(years[0])] }
}

function SchoolResultItem({ school, index, activeIndex, onSelect, onFavorite, isFavorited, onHover, matchType }) {
  var schoolFavPayload = { ...school, kind: 'school', displaySchool: school.school }
  var favorited = isFavorited ? isFavorited(schoolFavPayload) : false
  var subjKeys = Object.keys(school.subjects || {})
  var hasPhy = subjKeys.indexOf('physics') !== -1
  var hasHis = subjKeys.indexOf('history') !== -1
  var physicsEntry = hasPhy && latestSubjectEntry(school.subjects.physics)
  var historyEntry = hasHis && latestSubjectEntry(school.subjects.history)
  var requirementText = summarizeRequirements(school.requirements)
  var active = index === activeIndex

  return (
    <li
      id={schoolSearchOptionId(index)}
      role="option"
      aria-selected={active}
      className={'sch-result-item' + (active ? ' is-active' : '')}
      onMouseEnter={function () { if (onHover) onHover(index) }}
      onClick={function () { onSelect(school) }}
    >
      <div className="sch-result-top">
        <button
          type="button"
          className="sch-result-title-wrap sch-result-open"
          onClick={function (e) { e.stopPropagation(); onSelect(school) }}
        >
          <strong>{school.school}</strong>
          <HoverArrow size={0.85} />
        </button>
        <div className="sch-result-top-right">
          {onFavorite && (
            <button
              type="button"
              className={'fav-btn-sm fav-action' + (favorited ? ' favorited' : '')}
              onClick={function (e) { e.stopPropagation(); onFavorite(schoolFavPayload) }}
              aria-pressed={favorited}
              aria-label={(favorited ? '取消关注 ' : '关注 ') + school.school}
              title={favorited ? '取消院校关注' : '关注院校，不占志愿名额。点击校名选择专业组'}
            >
              {favorited ? '★ 已关注' : '☆ 关注'}
            </button>
          )}
          <span className="sch-city">{school.province}{school.city ? ' · ' + school.city : ''}</span>
        </div>
      </div>
      <div className="sch-result-tags">
        <SchoolBadges school={school} />
        {school.school_type && <span className="sch-badge sch-badge-type">{school.school_type}</span>}
        {school.batch && <span className="sch-badge sch-badge-batch">{school.batch}</span>}
        {matchType === 'city' && <span className="sch-badge sch-badge-city-match">城市匹配</span>}
      </div>
      <div className="sch-result-lines tabular-nums">
        <span className="sch-line">点击校名选专业组 →</span>
        {physicsEntry && (
          <span className="sch-line"><span className="sch-line-year">{physicsEntry.year}</span> 物理 {physicsEntry.data.min_score || '-'}分 / {physicsEntry.data.min_rank ? formatNumber(physicsEntry.data.min_rank) : '-'}名</span>
        )}
        {historyEntry && (
          <span className="sch-line"><span className="sch-line-year">{historyEntry.year}</span> 历史 {historyEntry.data.min_score || '-'}分 / {historyEntry.data.min_rank ? formatNumber(historyEntry.data.min_rank) : '-'}名</span>
        )}
      </div>
      {(school.data_year || school.tuition_range || requirementText) && (
        <div className="sch-result-meta tabular-nums">
          {school.data_year && <span>数据年份 <strong>{school.data_year}</strong></span>}
          {school.tuition_range && <span>学费区间 <strong>{school.tuition_range}</strong></span>}
          {requirementText && <span>选科要求 {requirementText}</span>}
        </div>
      )}
    </li>
  )
}

export default function SchoolSearch({ schools, onSelectSchool, onFavorite, isFavorited }) {
  var [query, setQuery] = useState('')
  var inputRef = useRef(null)
  var [activeIndex, setActiveIndex] = useState(-1)
  var [dismissed, setDismissed] = useState(false)
  var deferredQuery = useDeferredValue(query)

  var results = useMemo(function () {
    return searchSchools(schools || [], deferredQuery)
  }, [deferredQuery, schools])

  var listboxOpen = results.length > 0 && !dismissed
  var safeActiveIndex = activeIndex >= 0 && activeIndex < results.length ? activeIndex : -1

  useEffect(function () {
    setActiveIndex(-1)
    setDismissed(false)
  }, [deferredQuery])

  useEffect(function () {
    if (safeActiveIndex < 0) return
    var option = document.getElementById(schoolSearchOptionId(safeActiveIndex))
    if (option && option.scrollIntoView) option.scrollIntoView({ block: 'nearest' })
  }, [safeActiveIndex])

  function handleSelect(school) {
    setQuery('')
    setActiveIndex(-1)
    setDismissed(false)
    if (onSelectSchool) onSelectSchool(school)
  }

  function handleInputKeyDown(e) {
    var action = resolveSchoolSearchKeyAction(e.key, {
      expanded: listboxOpen,
      activeIndex: safeActiveIndex,
      optionCount: results.length
    })
    if (action.type === 'none') return
    e.preventDefault()
    if (action.type === 'move') {
      setActiveIndex(action.index)
      setDismissed(false)
    } else if (action.type === 'select') {
      var chosen = results[action.index]
      if (chosen) handleSelect(chosen.school || chosen)
    } else if (action.type === 'close') {
      setActiveIndex(-1)
      setDismissed(true)
    }
  }

  return (
    <div className="sch-command-bar">
      <div className="sch-search-wrap">
        <Search size={17} className="sch-search-icon" aria-hidden="true" />
        <input
          id="school-search-input"
          ref={inputRef}
          className="sch-input"
          type="text"
          role="combobox"
          aria-expanded={listboxOpen}
          aria-controls={SCHOOL_SEARCH_LISTBOX_ID}
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-activedescendant={listboxOpen && safeActiveIndex >= 0 ? schoolSearchOptionId(safeActiveIndex) : undefined}
          autoComplete="off"
          placeholder="快速检索全国在粤招生院校（按 / 快捷聚焦，例如：中山大学、华南理工、深圳大学；也可输入城市：湛江）…"
          value={query}
          onChange={function (e) { setQuery(e.target.value); setActiveIndex(-1); setDismissed(false) }}
          onKeyDown={handleInputKeyDown}
        />
        {query ? (
          <button type="button" className="sch-clear-btn" onClick={() => setQuery('')} aria-label="清除搜索">
            <X size={15} />
          </button>
        ) : (
          <kbd className="sch-kbd">/</kbd>
        )}

        {!schools && query && <div className="sch-results" role="status"><p className="sch-loading">正在检索院校索引…</p></div>}

        {schools?.length === 0 && query && (
          <div className="sch-results" role="status"><p className="sch-empty">院校索引加载失败，请刷新后再试。</p></div>
        )}

        {schools?.length > 0 && deferredQuery && results.length === 0 && (
          <div className="sch-results" role="status">
            <p className="sch-empty">未找到匹配「{deferredQuery}」的院校</p>
          </div>
        )}

        {listboxOpen && (
          <ul
            id={SCHOOL_SEARCH_LISTBOX_ID}
            className="sch-results"
            role="listbox"
            aria-label="院校检索候选"
          >
            {results.map(function (r, i) {
              return (
                <SchoolResultItem
                  key={r.school.school}
                  school={r.school}
                  matchType={r.matchType}
                  index={i}
                  activeIndex={safeActiveIndex}
                  onSelect={handleSelect}
                  onFavorite={onFavorite}
                  isFavorited={isFavorited}
                  onHover={setActiveIndex}
                />
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
