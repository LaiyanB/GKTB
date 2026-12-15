import { useState } from 'react'
import ResultCard from './ResultCard'
import InfoTooltip from './InfoTooltip'
import { RESULT_CARD_LIMIT, RESULT_CARD_INITIAL_LIMIT, getVisibleItems } from '../utils/resultLimits'
import { ChevronDown, ChevronUp } from 'lucide-react'

const TIER_DESC = {
  冲: '高于当前排位 · 冲刺参考',
  稳: '吻合预测位次 · 相对稳妥参考',
  保: '低于当前排位 · 相对低风险参考 · 标注学历层次与往年排位'
}

const TIER_HINTS = {
  冲: '预测线比你高 4～15 分，属基于历年位次估算的冲刺参考，录取存在不确定性',
  稳: '预测线与你相差 -7～+3 分，属基于历年位次估算的相对稳妥参考，不保证录取',
  保: '预测线比你低 8～30 分，属基于历年位次估算的相对低风险，不保证投档或录取'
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
          {TIER_HINTS[title] && (
            <InfoTooltip content={TIER_HINTS[title]} ariaLabel={`${title}档说明`} />
          )}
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
