import { useEffect, useRef, useState } from 'react'
import { HelpCircle, SlidersHorizontal, X } from 'lucide-react'
import { ELECTIVE_OPTIONS } from '../data'

const RANK_HELP_TEXT = '查看高考查分短信或『粤省事』小程序成绩单中的『总分排位』即为全省排位'

export default function QuickLocatorBar({
  subject,
  onSubjectChange,
  electives,
  onElectivesChange,
  rank,
  onRankChange,
  isDemoProfile,
  onOpenSidebar,
  rankInputRef
}) {
  const helpWrapRef = useRef(null)
  const [helpPinned, setHelpPinned] = useState(false)
  const [helpHover, setHelpHover] = useState(false)

  const showHelp = helpPinned || helpHover

  useEffect(() => {
    if (!helpPinned) return
    function onPointerDown(e) {
      if (helpWrapRef.current && !helpWrapRef.current.contains(e.target)) {
        setHelpPinned(false)
      }
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') setHelpPinned(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [helpPinned])

  function handleToggleElective(subj) {
    const checked = electives.includes(subj)
    if (checked) {
      onElectivesChange(electives.filter((item) => item !== subj))
    } else if (electives.length < 2) {
      onElectivesChange([...electives, subj])
    }
  }

  return (
    <section
      id="quick-locator-bar"
      className={`quick-locator-bar ${isDemoProfile ? 'is-demo' : ''}`}
      aria-label="快速选科与排位定位"
    >
      <div className="quick-locator-field quick-locator-subject">
        <span className="quick-locator-label">首选科类</span>
        <div
          className="stripe-segmented quick-locator-segmented"
          data-subject={subject}
          role="radiogroup"
          aria-label="首选科类"
        >
          <div className="stripe-segmented-thumb quick-locator-thumb" aria-hidden="true" />
          <button
            type="button"
            role="radio"
            aria-checked={subject === 'physics'}
            data-active={subject === 'physics' ? 'true' : 'false'}
            className={`stripe-segmented-btn ${subject === 'physics' ? 'is-active' : ''}`}
            onClick={() => onSubjectChange('physics')}
          >
            物理类
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={subject === 'history'}
            data-active={subject === 'history' ? 'true' : 'false'}
            className={`stripe-segmented-btn ${subject === 'history' ? 'is-active' : ''}`}
            onClick={() => onSubjectChange('history')}
          >
            历史类
          </button>
        </div>
      </div>

      <div className="quick-locator-field quick-locator-electives">
        <span className="quick-locator-label">
          再选科目 <span className="label-sub">({electives.length}/2)</span>
        </span>
        <div className="quick-locator-chips" role="group" aria-label="再选科目（最多选 2 科）">
          {ELECTIVE_OPTIONS.map((subj) => {
            const checked = electives.includes(subj)
            const disabled = !checked && electives.length >= 2
            return (
              <button
                key={subj}
                type="button"
                aria-pressed={checked}
                disabled={disabled}
                className={`quick-elective-chip ${checked ? 'active' : ''} ${disabled ? 'disabled' : ''}`}
                onClick={() => handleToggleElective(subj)}
              >
                {subj}
              </button>
            )
          })}
        </div>
      </div>

      <div className="quick-locator-field quick-locator-rank">
        <div className="quick-locator-label-row">
          <label htmlFor="quick-locator-rank-input" className="quick-locator-label">
            全省排位
          </label>
          <div
            ref={helpWrapRef}
            className="quick-help-wrap"
            onMouseEnter={() => setHelpHover(true)}
            onMouseLeave={() => setHelpHover(false)}
          >
            <button
              type="button"
              className={`quick-help-trigger ${showHelp ? 'is-open' : ''}`}
              aria-label="怎么查排位"
              aria-expanded={showHelp}
              aria-describedby={showHelp ? 'quick-rank-help-tip' : undefined}
              onClick={() => setHelpPinned((v) => !v)}
              onFocus={() => setHelpHover(true)}
              onBlur={() => setHelpHover(false)}
            >
              <HelpCircle size={13} />
              <span>怎么查排位</span>
            </button>
            {showHelp && (
              <div id="quick-rank-help-tip" role="tooltip" className="quick-help-popover">
                {RANK_HELP_TEXT}
              </div>
            )}
          </div>
        </div>

        <div className="quick-rank-row">
          <div className="quick-rank-input-wrap">
            <input
              id="quick-locator-rank-input"
              ref={rankInputRef}
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              placeholder="输入全省排位，如 38000"
              value={rank}
              onChange={(e) => onRankChange(e.target.value)}
            />
            {rank !== '' && (
              <button
                type="button"
                className="quick-rank-clear"
                aria-label="清空排位"
                title="清空排位"
                onClick={() => onRankChange('')}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {onOpenSidebar && (
            <button
              type="button"
              className="quick-more-filters-btn"
              onClick={onOpenSidebar}
              aria-label="更多筛选条件"
            >
              <SlidersHorizontal size={14} />
              <span>更多筛选</span>
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
