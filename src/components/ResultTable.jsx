import { formatNumber } from '../utils/predict'
import { RESULT_TABLE_LIMIT, getVisibleItems } from '../utils/resultLimits'

function Tags({ item }) {
  const tags = []
  if (item.is985) tags.push('985')
  if (item.is211) tags.push('211')
  if (item.isDoubleFirstClass) tags.push('双一流')
  return tags.length ? tags.join(' / ') : '-'
}

function latestRank(item) {
  var year = item.dataYears && item.dataYears.length > 0 ? item.dataYears[0] : null
  return year != null ? { year: year, rank: item.ranks[year] } : { year: null, rank: null }
}

function latestPlanText(item) {
  if (!item.planCounts) return '-'
  var years = Object.keys(item.planCounts)
    .map(Number)
    .filter(function (y) { return y && item.planCounts[y] != null })
    .sort(function (a, b) { return b - a })
  if (years.length === 0) return '-'
  return `${item.planCounts[years[0]]}人`
}

export default function ResultTable({ rows, onSelectSchool }) {
  const { visibleItems, hiddenCount } = getVisibleItems(rows, RESULT_TABLE_LIMIT)

  return (
    <section className="table-card">
      <div className="section-heading">
        <h2>院校筛选结果</h2>
        <span>按预测排位排序</span>
      </div>
      {hiddenCount > 0 && <p className="limit-note">仅渲染前 {visibleItems.length} 条，另有 {hiddenCount} 条请继续筛选。</p>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>院校</th>
              <th>标签</th>
              <th>专业组</th>
              <th>专业</th>
              <th>城市</th>
              <th>招生人数</th>
              <th>学费</th>
              <th>数据年份</th>
              <th>最新排位</th>
              <th>预测排位</th>
              <th>分层</th>
            </tr>
          </thead>
          <tbody>
            {visibleItems.map((item) => {
              var lr = latestRank(item)
              return (
                <tr key={item.id} className="clickable-row" onClick={function () { if (onSelectSchool) onSelectSchool(item.school) }}>
                  <td>{item.school}</td>
                  <td>{Tags({ item })}</td>
                  <td>{item.group}</td>
                  <td>{item.major}</td>
                  <td>{item.city}</td>
                  <td className="tabular-nums">{latestPlanText(item)}</td>
                  <td className="tabular-nums">{item.tuition || '-'}</td>
                  <td>{item.dataYears?.join('/') || '-'}</td>
                  <td>{formatNumber(lr.rank)}</td>
                  <td>{formatNumber(item.predictedRank)}</td>
                  <td><span className={`badge ${item.level}`}>{item.level}</span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
