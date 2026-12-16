import { useRef } from 'react'
import { AlertCircle, SlidersHorizontal, Sparkles } from 'lucide-react'
import { ELECTIVE_OPTIONS } from '../data'
import { formatNumber } from '../utils/predict'
import { HoverArrow, useSlidingIndicator } from './StripePrimitives'

export default function MobileCandidateCard({
  cardRef,
  subject,
  setSubject,
  electives,
  setElectives,
  score,
  setScore,
  scoreInvalid = false,
  scoreHint = '',
  rankInput,
  setRank,
  rank,
  rankHint,
  counts,
  activeFilterCount = 0,
  highlightEntry = false,
  entryGuidance = '',
  onOpenSidebar,
  onPrimaryAction
}) {
  const segRef = useRef(null)
  const segIndicator = useSlidingIndicator(segRef, subject)

  function handleKeyDown(e) {
    if (e.key === 'Enter' && rank) {
      e.currentTarget.blur()
      if (onPrimaryAction) onPrimaryAction()
    }
  }

  return (
    <section
      ref={cardRef}
      id="mobile-candidate-entry"
      className={
        'mobile-candidate-card' +
        (!rank ? ' needs-rank' : ' has-rank') +
        (highlightEntry ? ' is-highlighted' : '')
      }
      aria-label="考生参数快速入口"
    >
      <div className="mobile-candidate-head">
        <div className="mobile-candidate-title-group">
          <span className="mobile-candidate-badge">
            <Sparkles size={12} aria-hidden="true" />
            <span>考生参数</span>
          </span>
          <span className={'mobile-candidate-status' + (rank ? ' is-ready' : '')}>
            {rank
              ? `${subject === 'physics' ? '物理' : '历史'} · ${formatNumber(rank)}名`
              : '待填排位'}
          </span>
        </div>

        <button
          type="button"
          className="mobile-candidate-filter-btn"
          onClick={onOpenSidebar}
        >
          <SlidersHorizontal size={13} aria-hidden="true" />
          <span>更多筛选{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>
      </div>

      {entryGuidance && !rank && (
        <div className="mobile-entry-guidance" role="alert">
          <AlertCircle size={14} aria-hidden="true" />
          <span>{entryGuidance}</span>
        </div>
      )}

      <div className="mobile-candidate-row">
        <div className="stripe-segmented mobile-candidate-seg" ref={segRef} role="radiogroup" aria-label="首选科类">
          <div className="stripe-segmented-thumb" style={segIndicator} aria-hidden="true" />
          <button
            type="button"
            data-active={subject === 'physics' ? 'true' : 'false'}
            className={`stripe-segmented-btn ${subject === 'physics' ? 'is-active' : ''}`}
            onClick={() => setSubject('physics')}
          >
            物理类
          </button>
          <button
            type="button"
            data-active={subject === 'history' ? 'true' : 'false'}
            className={`stripe-segmented-btn ${subject === 'history' ? 'is-active' : ''}`}
            onClick={() => setSubject('history')}
          >
            历史类
          </button>
        </div>

        <div className="mobile-elective-strip" aria-label="再选科目">
          <span className="mobile-elective-label">再选({electives.length}/2)</span>
          <div className="elective-checks mobile-elective-checks">
            {ELECTIVE_OPTIONS.map((subj) => {
              const checked = electives.includes(subj)
              const disabled = !checked && electives.length >= 2
              return (
                <label
                  key={subj}
                  className={'elective-check' + (checked ? ' active' : '') + (disabled ? ' disabled' : '')}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => {
                      if (checked) {
                        setElectives(electives.filter((s) => s !== subj))
                      } else if (electives.length < 2) {
                        setElectives([...electives, subj])
                      }
                    }}
                  />
                  {subj}
                </label>
              )
            })}
          </div>
        </div>
      </div>

      <div className="mobile-candidate-inputs">
        <div className="mobile-input-field">
          <label htmlFor="mobile-score-input">高考分数 <span className="label-sub">选填</span></label>
          <input
            id="mobile-score-input"
            type="number"
            inputMode="numeric"
            min="0"
            max="750"
            aria-describedby="mobile-score-range-hint"
            aria-invalid={scoreInvalid ? 'true' : undefined}
            placeholder="如 580"
            value={score}
            onChange={(e) => setScore(e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </div>
        <div className={'mobile-input-field' + (!rank ? ' is-required' : '') + (highlightEntry && !rank ? ' is-focus-pulse' : '')}>
          <label htmlFor="mobile-rank-input">
            全省排位 <span className="mobile-req-tag">必填</span>
          </label>
          <input
            id="mobile-rank-input"
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            placeholder="如 45000"
            value={rankInput}
            onChange={(e) => setRank(e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </div>
      </div>

      <p
        id="mobile-score-range-hint"
        className={'score-range-hint' + (scoreInvalid ? ' is-invalid' : '')}
        role={scoreInvalid ? 'alert' : undefined}
      >
        {scoreHint || '广东高考分数有效范围：0–750 分'}
      </p>

      {rankHint && <p className="mobile-candidate-hint" role="status">{rankHint}</p>}

      <button
        type="button"
        className="stripe-cta-primary mobile-candidate-cta"
        onClick={onPrimaryAction}
      >
        {rank ? (
          <span>查看智能推荐（冲 {counts.chong} · 稳 {counts.wen} · 保 {counts.bao}）</span>
        ) : (
          <span>填排位看推荐</span>
        )}
        <HoverArrow />
      </button>
    </section>
  )
}
