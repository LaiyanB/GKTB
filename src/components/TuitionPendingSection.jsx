import ResultCard from './ResultCard'

// 学费未知（含「待定」）的条目：设置学费上限后单独列出，明确标「待核实」。
// 不把它们当 0 元纳入预算内结果，也不参与冲稳保分档计数。
export default function TuitionPendingSection({ items, onSelectSchool, onFavorite, isFavorited }) {
  if (!items || items.length === 0) return null
  var visible = items.slice(0, 12)
  return (
    <section className="tuition-pending-section" aria-labelledby="tuition-pending-title">
      <div className="tuition-pending-head">
        <h3 id="tuition-pending-title">
          学费待核实 <span className="tabular-nums">{items.length}</span> 个专业组
        </h3>
        <p>
          以下专业组没有可用的学费数据，<strong>未计入「每学年学费上限」的预算内结果，也不按 0 元计算</strong>。请以学校招生章程为准。
        </p>
      </div>
      <div className="tuition-pending-grid">
        {visible.map(function (item) {
          return (
            <ResultCard
              key={item.id}
              item={item}
              onSelectSchool={onSelectSchool}
              onFavorite={onFavorite}
              isFavorited={isFavorited}
            />
          )
        })}
      </div>
      {items.length > visible.length && (
        <p className="limit-note">仅列出前 {visible.length} 个，共 {items.length} 个学费待核实专业组。</p>
      )}
    </section>
  )
}
