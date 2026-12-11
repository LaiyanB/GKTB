import { useState } from 'react'
import ResultCard from './ResultCard'
import { RESULT_CARD_LIMIT, RESULT_CARD_INITIAL_LIMIT, getVisibleItems } from '../utils/resultLimits'
import { ChevronDown, ChevronUp } from 'lucide-react'

const TIER_DESC = {
  冲: '高于当前排位 · 搏取跃升',
  稳: '吻合预测位次 · 核心匹配',
  保: '低于当前排位 · 稳健兜底'
}

export default function ResultColumn({ title, items, onSelectSchool, onFavorite, isFavorited }) {
  const [expanded, setExpanded] = useState(false)
  const limit = expanded ? RESULT_CARD_LIMIT : RESULT_CARD_INITIAL_LIMIT
  const { visibleItems, hiddenCount } = getVisibleItems(items, limit)
  const hasMore = items.length > RESULT_CARD_INITIAL_LIMIT

  return (
    <section className={`result-column column-${title}`}>
      <div className="column-title">
        <div className="column-title-left">
          <span className={`badge ${title}`}>{title}</span>
          <span className="column-desc">{TIER_DESC[title] || ''}</span>
        </div>
        <strong className="column-count tabular-nums">{items.length}</strong>
      </div>

      {items.length === 0 && (
        <div className="empty-state-box">
          <p className="empty-text">暂无匹配结果，可尝试放宽左侧筛选条件</p>
        </div>
      )}

      {!expanded && hiddenCount > 0 && (
        <p className="limit-note">当前展示前 {visibleItems.length} 条，另有 {hiddenCount} 条待展开</p>
      )}
      {expanded && hiddenCount > 0 && (
        <p className="limit-note">已展示前 {visibleItems.length} 条，另有 {hiddenCount} 条建议继续缩小筛选范围。</p>
      )}

      <div className="result-card-list">
        {visibleItems.map((item) => (
          <ResultCard
            key={item.id}
            item={item}
            onSelectSchool={onSelectSchool}
            onFavorite={onFavorite}
            isFavorited={isFavorited}
          />
        ))}
      </div>

      {hasMore && (
        <button type="button" className="expand-btn" onClick={() => setExpanded(!expanded)}>
          {expanded
            ? <><ChevronUp size={15} /><span>收起列表</span></>
            : <><ChevronDown size={15} /><span>展开更多（共 {items.length} 条）</span></>}
        </button>
      )}
    </section>
  )
}
