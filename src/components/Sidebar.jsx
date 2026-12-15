import { useRef, useCallback } from 'react'
import { AlertCircle, Bookmark, X } from 'lucide-react'
import { candidateCounts, cityOptions, ELECTIVE_OPTIONS, majorPlaceholder, subjectLabels } from '../data'
import { DEFAULT_TARGET_YEAR, formatNumber } from '../utils/predict'
import { HoverArrow, RollingNumber, useSlidingIndicator } from './StripePrimitives'

export default function Sidebar(props) {
  var touchStartX = useRef(0)
  var touchStartY = useRef(0)
  var swiping = useRef(false)
  var segRef = useRef(null)
  var segIndicator = useSlidingIndicator(segRef, props.subject)

  var handleTouchStart = useCallback(function (e) {
    touchStartX.current = e.touches[0].clientX
    touchStartY.current = e.touches[0].clientY
    swiping.current = false
  }, [])

  var handleTouchMove = useCallback(function (e) {
    var dx = e.touches[0].clientX - touchStartX.current
    var dy = Math.abs(e.touches[0].clientY - touchStartY.current)
    if (dx < -30 && dy < 60) {
      swiping.current = true
    }
  }, [])

  var handleTouchEnd = useCallback(function () {
    if (swiping.current && props.onCloseSidebar) {
      props.onCloseSidebar()
    }
    swiping.current = false
  }, [props.onCloseSidebar])

  return (
    <>
      <div
        className={'sidebar-backdrop' + (props.showSidebar ? ' visible' : '')}
        onClick={props.onCloseSidebar}
      />
      <aside
        className={'sidebar' + (props.showSidebar ? ' open' : '')}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div className="sidebar-header">
          <div className="title-block">
            <div className="seal small">粤</div>
            <div>
              <p className="eyebrow">Control Console</p>
              <h1>参数控制台</h1>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-close-btn"
            onClick={props.onCloseSidebar}
            aria-label="关闭侧栏"
          >
            <X size={16} />
          </button>
        </div>

        <section className={'panel' + (props.highlightEntry ? ' is-highlighted' : '')}>
          <div className="panel-title"><span>01</span><h2>考生信息</h2></div>

          {props.entryGuidance && !props.validRank && (
            <div className="mobile-entry-guidance sidebar-entry-guidance" role="alert">
              <AlertCircle size={13} aria-hidden="true" />
              <span>{props.entryGuidance}</span>
            </div>
          )}

          <label>首选科类</label>
          <div className="stripe-segmented" ref={segRef} role="radiogroup" aria-label="科类选择">
            <div className="stripe-segmented-thumb" style={segIndicator} aria-hidden="true" />
            <button
              type="button"
              data-active={props.subject === 'physics' ? 'true' : 'false'}
              className={`stripe-segmented-btn ${props.subject === 'physics' ? 'is-active' : ''}`}
              onClick={() => props.setSubject('physics')}
            >
              物理类
            </button>
            <button
              type="button"
              data-active={props.subject === 'history' ? 'true' : 'false'}
              className={`stripe-segmented-btn ${props.subject === 'history' ? 'is-active' : ''}`}
              onClick={() => props.setSubject('history')}
            >
              历史类
            </button>
          </div>

          <label>再选科目 <span className="label-sub">({props.electives.length}/2)</span></label>
          <div className="elective-checks">
            {ELECTIVE_OPTIONS.map(function (subj) {
              var checked = props.electives.includes(subj)
              var disabled = !checked && props.electives.length >= 2
              return (
                <label key={subj} className={'elective-check' + (checked ? ' active' : '') + (disabled ? ' disabled' : '')}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={function () {
                      if (checked) {
                        props.setElectives(props.electives.filter(function (s) { return s !== subj }))
                      } else if (props.electives.length < 2) {
                        props.setElectives([].concat(props.electives, [subj]))
                      }
                    }}
                  />
                  {subj}
                </label>
              )
            })}
          </div>
          {props.electives.length < 2 &&
            <p className="elective-hint">3+1+2 规则：再选科目最多选 2 科</p>}

          <div className="sidebar-score-row">
            <div>
              <label htmlFor="sidebar-score-input">高考分数</label>
              <input
                id="sidebar-score-input"
                type="number"
                inputMode="numeric"
                min="0"
                max="750"
                placeholder="如 580"
                value={props.score}
                onChange={event => props.setScore(event.target.value)}
              />
            </div>
            <div className={(!props.validRank ? 'sidebar-rank-required' : '') + (props.highlightEntry && !props.validRank ? ' is-focus-pulse' : '')}>
              <label htmlFor="sidebar-rank-input">全省排位</label>
              <input
                id="sidebar-rank-input"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                placeholder="如 45000"
                value={props.rank}
                onChange={event => props.setRank(event.target.value)}
              />
            </div>
          </div>
          <p className="rank-auto-hint" role="status">{props.rankHint}</p>

          {(() => {
            const ty = props.targetYear || DEFAULT_TARGET_YEAR
            const subjectCounts = candidateCounts[props.subject] || {}
            const targetCount = subjectCounts[ty]
            const refYears = Object.keys(subjectCounts).map(Number).filter(Boolean).sort((a, b) => b - a)
            const latestRefYear = refYears[0]
            const latestRefCount = latestRefYear ? subjectCounts[latestRefYear] : null
            return (
              <div className="mini-metric">
                <span>{ty} {subjectLabels[props.subject]}基数</span>
                {targetCount != null ? (
                  <strong><RollingNumber value={targetCount} formatter={formatNumber} /></strong>
                ) : (
                  <strong>
                    待公布{latestRefCount != null ? `（${latestRefYear}参考 ${formatNumber(latestRefCount)}）` : ''}
                  </strong>
                )}
              </div>
            )
          })()}
        </section>

        <section className="panel">
          <div className="panel-title"><span>02</span><h2>多维筛选</h2></div>

          <label>目标城市</label>
          <select value={props.city} onChange={(event) => props.setCity(event.target.value)}>
            {cityOptions.map((item) => <option key={item}>{item}</option>)}
          </select>

          <label>专业方向</label>
          <div className="major-input-wrap">
            <input
              type="text"
              placeholder={majorPlaceholder}
              value={props.major}
              onChange={(event) => props.setMajor(event.target.value)}
            />
            {props.major && (
              <button
                type="button"
                className="major-clear-btn"
                onClick={() => props.setMajor('')}
                title="清除"
              >×</button>
            )}
          </div>

          <div className="checks">
            <label className={props.publicOnly ? 'is-checked' : ''}>
              <input type="checkbox" checked={props.publicOnly} onChange={(event) => props.setPublicOnly(event.target.checked)} />
              <span>只看公办院校</span>
            </label>
            <label className={props.noCoop ? 'is-checked' : ''}>
              <input type="checkbox" checked={props.noCoop} onChange={(event) => props.setNoCoop(event.target.checked)} />
              <span>排除中外合作</span>
            </label>
            <label className={props.only985 ? 'is-checked' : ''}>
              <input type="checkbox" checked={props.only985} onChange={(event) => props.setOnly985(event.target.checked)} />
              <span>只看 985 工程</span>
            </label>
            <label className={props.only211 ? 'is-checked' : ''}>
              <input type="checkbox" checked={props.only211} onChange={(event) => props.setOnly211(event.target.checked)} />
              <span>只看 211 工程</span>
            </label>
            <label className={props.onlyDoubleFirstClass ? 'is-checked' : ''}>
              <input type="checkbox" checked={props.onlyDoubleFirstClass} onChange={(event) => props.setOnlyDoubleFirstClass(event.target.checked)} />
              <span>只看双一流</span>
            </label>
          </div>
        </section>

        <section className="panel panel-fav">
          <div className="panel-title"><span>03</span><h2>志愿清单</h2></div>
          <div className="sidebar-fav-summary">
            <Bookmark size={15} />
            <span>已收藏 <strong className="tabular-nums">{props.favorites ? props.favorites.length : 0}</strong> 个志愿</span>
          </div>
          <button type="button" className="stripe-cta-primary stripe-cta-sm fav-open-btn" onClick={props.onOpenFavorites}>
            <span>管理志愿清单</span>
            <HoverArrow />
          </button>
        </section>

        <div className="sidebar-mobile-footer">
          <button
            type="button"
            className="stripe-cta-primary sidebar-mobile-apply-btn"
            onClick={() => {
              if (props.onApplyAndViewResults) {
                props.onApplyAndViewResults()
              } else if (props.onCloseSidebar) {
                props.onCloseSidebar()
              }
            }}
          >
            <span>
              {props.validRank
                ? `应用并查看推荐${props.matchedCount != null ? `（${props.matchedCount} 所）` : ''}`
                : '请先填写全省排位'}
            </span>
            <HoverArrow />
          </button>
        </div>
      </aside>
    </>
  )
}
