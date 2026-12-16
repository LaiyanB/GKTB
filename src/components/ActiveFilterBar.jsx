import { RotateCcw, X } from 'lucide-react'
import { subjectLabels } from '../data'

export default function ActiveFilterBar({
  subject,
  subjectTouched,
  onSwitchSubject,
  chips,
  onClearChip,
  onResetFilters
}) {
  const otherSubject = subject === 'physics' ? 'history' : 'physics'
  const otherLabel = subjectLabels[otherSubject] || otherSubject
  return (
    <div className="active-filter-bar" role="region" aria-label="当前科类与已生效筛选">
      <div className={'active-filter-subject' + (subjectTouched ? '' : ' is-default')}>
        <span className="active-filter-subject-label">当前科类</span>
        <strong className="active-filter-subject-value" aria-live="polite">
          {subjectLabels[subject] || subject}
        </strong>
        {!subjectTouched && <span className="active-filter-subject-badge">默认</span>}
        <span className="active-filter-subject-hint">
          {subjectTouched
            ? '推荐结果只按当前科类计算。'
            : '尚未手动选择科类：默认按「物理类」展示，历史类考生请先切换。'}
        </span>
        <button type="button" className="active-filter-subject-switch" onClick={onSwitchSubject}>
          切换为{otherLabel}
        </button>
      </div>
      <div className="active-filter-row">
        <span className="active-filter-label">已生效筛选</span>
        {chips.length === 0 ? (
          <span className="active-filter-empty">暂无（当前显示全部院校）</span>
        ) : (
          <>
            <div className="active-filter-chips">
              {chips.map((chip) => (
                <span key={chip.key} className="active-filter-chip">
                  <span>{chip.label}</span>
                  <button
                    type="button"
                    className="active-filter-chip-close"
                    aria-label={`取消${chip.label}`}
                    title={`取消${chip.label}`}
                    onClick={() => onClearChip(chip.key)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
            <button type="button" className="active-filter-reset" onClick={onResetFilters}>
              <RotateCcw size={12} />
              <span>重置全部</span>
            </button>
          </>
        )}
      </div>
    </div>
  )
}
