import {
  AlertTriangle,
  Compass,
  FilterX,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal
} from 'lucide-react'

const ICON_BY_TYPE = {
  loading: LoaderCircle,
  system_error: AlertTriangle,
  input_out_of_range: AlertTriangle,
  input_required: Compass,
  no_matches: FilterX
}

export default function RecommendationEmptyState({
  state,
  compact = false,
  onResetFilters,
  onClearMajor,
  onRelaxCoop,
  onRetryData,
  onFocusRank,
  onClearRank,
  onFocusSearch
}) {
  if (!state) return null

  const Icon = ICON_BY_TYPE[state.type] || FilterX
  const role = state.type === 'system_error' || state.type === 'input_out_of_range' ? 'alert' : 'status'

  return (
    <div
      className={`empty-state-panel state-${state.type}${compact ? ' is-compact' : ''}`}
      data-empty-type={state.type}
      role={role}
    >
      <div className="empty-state-head">
        <span className={`empty-state-icon state-${state.type}`} aria-hidden="true">
          <Icon size={compact ? 16 : 20} className={state.type === 'loading' ? 'spin-icon' : ''} />
        </span>
        <div className="empty-state-copy">
          <div className="empty-state-title-row">
            <span className={`empty-state-badge state-${state.type}`}>{state.badge}</span>
            <h3 className="empty-state-title">{state.title}</h3>
          </div>
          <p className="empty-state-desc">{state.description}</p>
          {state.guidance && <p className="empty-state-guidance">{state.guidance}</p>}
        </div>
      </div>

      {!compact && state.type === 'no_matches' && state.activeFilters?.length > 0 && (
        <div className="empty-state-chips" aria-label="当前生效的筛选条件">
          <span className="empty-state-chips-label">当前筛选：</span>
          {state.activeFilters.map((label) => (
            <span key={label} className="empty-state-chip">{label}</span>
          ))}
        </div>
      )}

      <div className="empty-state-actions">
        {state.type === 'system_error' && (
          <>
            {onRetryData && (
              <button type="button" className="empty-action-btn primary" onClick={onRetryData}>
                <RefreshCw size={14} />
                <span>重新加载数据</span>
              </button>
            )}
            {onFocusSearch && (
              <button type="button" className="empty-action-btn secondary" onClick={onFocusSearch}>
                <Search size={14} />
                <span>前往院校搜索</span>
              </button>
            )}
          </>
        )}

        {state.type === 'input_out_of_range' && (
          <>
            {onFocusRank && (
              <button type="button" className="empty-action-btn primary" onClick={onFocusRank}>
                <SlidersHorizontal size={14} />
                <span>修改考生排位</span>
              </button>
            )}
            {onClearRank && (
              <button type="button" className="empty-action-btn secondary" onClick={onClearRank}>
                <RotateCcw size={14} />
                <span>清空重填</span>
              </button>
            )}
          </>
        )}

        {state.type === 'input_required' && onFocusRank && (
          <button type="button" className="empty-action-btn primary" onClick={onFocusRank}>
            <SlidersHorizontal size={14} />
            <span>去填写全省排位</span>
          </button>
        )}

        {state.type === 'no_matches' && state.hasActiveFilters && (
          <>
            {onResetFilters && (
              <button
                type="button"
                className="empty-action-btn primary"
                data-action="empty-reset-filters"
                onClick={onResetFilters}
              >
                <RotateCcw size={14} />
                <span>重置全部筛选</span>
              </button>
            )}
            {state.hasMajorKeyword && onClearMajor && (
              <button type="button" className="empty-action-btn secondary" onClick={onClearMajor}>
                <span>仅清空「{state.majorKeyword}」</span>
              </button>
            )}
          </>
        )}

        {state.type === 'no_matches' && !state.hasActiveFilters && (
          <>
            {state.canRelaxCoop && onRelaxCoop && (
              <button type="button" className="empty-action-btn primary" onClick={onRelaxCoop}>
                <span>包含中外合作再试</span>
              </button>
            )}
            {onFocusRank && (
              <button type="button" className="empty-action-btn secondary" onClick={onFocusRank}>
                <SlidersHorizontal size={14} />
                <span>核对全省排位</span>
              </button>
            )}
            {onFocusSearch && (
              <button type="button" className="empty-action-btn secondary" onClick={onFocusSearch}>
                <Search size={14} />
                <span>前往院校搜索</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
