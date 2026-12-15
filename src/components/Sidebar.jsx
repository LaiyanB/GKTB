import { useRef, useCallback, useState } from 'react'
import { AlertCircle, Bookmark, RotateCcw, X } from 'lucide-react'
import { candidateCounts, ELECTIVE_OPTIONS, majorPlaceholder, subjectLabels } from '../data'
import { ADMISSION_BATCHES, ADMISSION_LEVELS } from '../utils/admissionLevels'
import { DEFAULT_TARGET_YEAR, formatNumber } from '../utils/predict'
import { HoverArrow, RollingNumber, useSlidingIndicator } from './StripePrimitives'
import CityFilter from './CityFilter'

function ClearCandidateDialog({ onCancel, onConfirm }) {
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div
        className="modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="clear-candidate-title"
        aria-describedby="clear-candidate-desc"
      >
        <h3 id="clear-candidate-title">清空考生信息？</h3>
        <p id="clear-candidate-desc" className="modal-hint">
          将清空首选科类、再选科目、高考分数和全省排位，需重新填写后才能生成推荐。
        </p>
        <div className="modal-actions">
          <button type="button" className="stripe-cta-secondary" onClick={onCancel} autoFocus>取消</button>
          <button type="button" className="stripe-cta-primary" onClick={onConfirm}>
            <span>确认清空</span>
            <HoverArrow />
          </button>
        </div>
      </div>
    </div>
  )
}

export default function Sidebar(props) {
  var touchStartX = useRef(0)
  var touchStartY = useRef(0)
  var swiping = useRef(false)
  var segRef = useRef(null)
  var segIndicator = useSlidingIndicator(segRef, props.subject)
  var [clearConfirmOpen, setClearConfirmOpen] = useState(false)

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

        {props.userEmail && (
          <section className="panel sidebar-account" aria-label="当前登录账号">
            <div className="sidebar-account-info">
              <span className="sidebar-account-label">当前登录账号</span>
              <span className="sidebar-account-email" title={props.userEmail}>{props.userEmail}</span>
            </div>
            <button type="button" className="sidebar-account-signout" onClick={props.onSignOut}>退出登录</button>
          </section>
        )}

        <section className={'panel' + (props.highlightEntry ? ' is-highlighted' : '')}>
          <div className="panel-title"><span>01</span><h2>考生信息</h2></div>

          {props.entryGuidance && !props.validRank && (
            <div className="mobile-entry-guidance sidebar-entry-guidance" role="alert">
              <AlertCircle size={13} aria-hidden="true" />
              <span>{props.entryGuidance}</span>
            </div>
          )}

          {props.candidateStatus !== 'empty' && (
            <p className="rank-auto-hint" role="status">
              {props.candidateStatus === 'saved' ? '考生信息已保存至本机当前账号' : '考生信息未保存'}
            </p>
          )}
          <label>首选科类 <span className="subject-current-tag">当前：{subjectLabels[props.subject]}</span></label>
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
          <p className="subject-switch-hint">当前按「{subjectLabels[props.subject]}」推荐；科类不符请先切换，再填写排位。</p>

          <label>再选科目 <span className="label-sub">({props.electives.length}/2)</span></label>
          <div className="elective-checks">
            {ELECTIVE_OPTIONS.map(function (subj) {
              var checked = props.electives.includes(subj)
              var disabled = !checked && props.electives.length >= 2
              return (
                <label key={subj} className={'elective-check' + (checked ? ' active' : '') + (disabled ? ' disabled' : '')}>
                  <input
                    type="checkbox"
                    aria-label={subj}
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
                aria-describedby="score-range-hint"
                aria-invalid={props.scoreInvalid ? 'true' : undefined}
                placeholder="如 580"
                value={props.score}
                onChange={event => props.setScore(event.target.value)}
              />
              <p
                id="score-range-hint"
                className={'score-range-hint' + (props.scoreInvalid ? ' is-invalid' : '')}
                role={props.scoreInvalid ? 'alert' : undefined}
              >
                {props.scoreHint || '广东高考分数有效范围：0–750 分'}
              </p>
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

          <button
            type="button"
            className="candidate-clear-btn"
            onClick={function () { setClearConfirmOpen(true) }}
          >
            清空考生信息
          </button>
        </section>

        <section className="panel panel-filters">
          <div className="panel-title panel-title-between">
            <div className="panel-title-main">
              <span>02</span>
              <h2>多维筛选</h2>
            </div>
            <button
              type="button"
              className={'sidebar-reset-btn' + (props.hasActiveFilters ? ' is-active' : '')}
              onClick={props.onResetFilters}
              disabled={!props.hasActiveFilters}
              data-action="sidebar-reset-filters"
              title={props.hasActiveFilters ? '重置城市、专业关键词与院校类型筛选（保留科类、选科与排位）' : '当前已是默认筛选条件'}
            >
              <RotateCcw size={12} />
              <span>重置全部筛选</span>
            </button>
          </div>

          <label>目标城市</label>
          <CityFilter cityIndex={props.cityIndex} value={props.cityFilter} onChange={props.setCityFilter} />

          <label htmlFor="admission-level-filter">学历层次</label>
          <select
            id="admission-level-filter"
            value={props.admissionLevel}
            onChange={(event) => props.setAdmissionLevel(event.target.value)}
          >
            {ADMISSION_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level === '专科' && !(props.admissionLevelCounts && props.admissionLevelCounts['专科'])
                  ? '专科（暂无数据）'
                  : level}
              </option>
            ))}
          </select>

          <label htmlFor="admission-batch-filter">录取批次</label>
          <select
            id="admission-batch-filter"
            value={props.admissionBatch}
            onChange={(event) => props.setAdmissionBatch(event.target.value)}
          >
            {ADMISSION_BATCHES.map((batch) => (
              <option key={batch} value={batch}>
                {batch !== '不限' && !(props.admissionBatchCounts && props.admissionBatchCounts[batch])
                  ? `${batch}（暂无数据）`
                  : batch}
              </option>
            ))}
          </select>
          {props.admissionDataNotice && (
            <p className="admission-data-hint" role="status">{props.admissionDataNotice}</p>
          )}

          <label htmlFor="major-keyword-input">专业方向</label>
          <div className="major-input-wrap">
            <input
              id="major-keyword-input"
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
                title="清除专业关键词"
                aria-label="清除专业关键词"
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

          <label htmlFor="tuition-cap-input">每学年学费上限</label>
          <div className="tuition-cap-row">
            <input
              id="tuition-cap-input"
              type="number"
              min="0"
              step="500"
              inputMode="numeric"
              placeholder="不限"
              value={props.tuitionCap}
              onChange={(event) => props.setTuitionCap(event.target.value)}
            />
            <span className="tuition-cap-unit">元/学年</span>
          </div>
          <p className="tuition-cap-hint">
            留空表示不限。学费来自 2021–2024 年广东省普通高校招生专业目录（物理版），学费未知的专业组标「待核实」，不计入预算内。
          </p>
        </section>

        <section className="panel panel-fav">
          <div className="panel-title"><span>03</span><h2>志愿清单</h2></div>
          <div className="sidebar-fav-summary">
            <Bookmark size={15} />
            <span role="status">
              {props.favoritesSummary?.message
                || <>志愿 <strong className="tabular-nums">{props.favoritesSummary ? props.favoritesSummary.count : (props.favorites ? props.favorites.length : 0)}</strong> 组 · 关注 {props.followCount || 0} 所</>}
            </span>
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

      {clearConfirmOpen && (
        <ClearCandidateDialog
          onCancel={function () { setClearConfirmOpen(false) }}
          onConfirm={function () {
            setClearConfirmOpen(false)
            if (props.onClearCandidateInfo) props.onClearCandidateInfo()
          }}
        />
      )}
    </>
  )
}
