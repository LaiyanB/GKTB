import { DEFAULT_TARGET_YEAR, formatNumber, computeTrend } from '../utils/predict'
import { levelOfBatch } from '../utils/admissionLevels'
import { resolveTuition } from '../utils/tuition'
import { HoverArrow } from './StripePrimitives'

function SchoolTags({ item }) {
  var admissionLevel = levelOfBatch(item.batch)
  return (
    <div className="school-tags">
      {item.is985 && <span className="tag-tier-985">985</span>}
      {item.is211 && <span className="tag-tier-211">211</span>}
      {item.isDoubleFirstClass && <span className="tag-tier-df">双一流</span>}
      {item.city && <span className="tag-city">{item.city}</span>}
      {item.batch && (
        <span className="tag-admission-batch">
          学历层次：{admissionLevel || '—'}{item.batch ? `（${item.batch}）` : ''}
        </span>
      )}
      {item.dataYears?.length > 0 && <span className="tag-years">{item.dataYears.join('/')}</span>}
    </div>
  )
}

function latestFromMap(map) {
  if (!map) return null
  var years = Object.keys(map)
    .map(Number)
    .filter(function (y) { return y && map[y] != null && map[y] !== '' })
    .sort(function (a, b) { return b - a })
  if (years.length === 0) return null
  return { year: years[0], value: map[years[0]] }
}

export default function ResultCard({ item, onSelectSchool, onFavorite, isFavorited }) {
  var favorited = isFavorited ? isFavorited(item.volunteer) : false
  var latestYear = item.dataYears && item.dataYears.length > 0 ? item.dataYears[0] : null
  var latestRank = latestYear != null ? item.ranks[latestYear] : null
  var latestPlan = latestFromMap(item.planCounts)
  var tuitionInfo = resolveTuition(item)
  var trend = item.ranks ? computeTrend(item.ranks, item.dataYears) : null
  var prob = Math.max(5, Math.min(98, Number(item.probability || 50)))
  var matchedMajorCount = Number(item.matchedMajorCount)
  var guideText = matchedMajorCount > 1
    ? '该校共匹配 ' + matchedMajorCount + ' 个专业 · 点击查看全部 →'
    : matchedMajorCount === 1
      ? '点击查看历年趋势与专业详情 →'
      : null

  return (
    <article
      className={`result-card tier-${item.level}`}
      onClick={function () { onSelectSchool(item.displaySchool || item.school) }}
    >
      <div className="result-head">
        <span className={`badge ${item.level}`}>{item.level}</span>
        <div className="result-head-right">
          {onFavorite && item.volunteer && (
            <button
              type="button"
              className={'fav-btn-sm fav-action' + (favorited ? ' favorited' : '')}
              onClick={function (e) { e.stopPropagation(); onFavorite(item.volunteer) }}
              title={favorited ? '移出专业组志愿' : '加入专业组志愿'}
              aria-label={favorited ? '移出专业组志愿' : '加入专业组志愿'}
            >
              {favorited ? '★ 已选' : '☆ 加入'} {item.volunteer.groupCode} 组
            </button>
          )}
        </div>
      </div>

      <h3 className="result-school-heading">
        <span>{item.displaySchool || item.school}</span>
        <HoverArrow size={0.85} className="result-card-arrow" />
      </h3>

      <SchoolTags item={item} />
      <p className="major-line">{item.group ? `${item.group} 组 · ` : ''}{item.campus ? '[' + item.campus + '] ' : ''}{item.major}</p>

      {item.volunteer && (
        <p className="rank-auto-hint">
          整组共 {item.volunteer.majors.length} 个专业 · 组预测 {formatNumber(item.volunteer.predictedRank)} · {item.volunteer.level || '未分档'}
        </p>
      )}

      <div className="card-meta-strip">
        {latestPlan && (
          <span className="meta-chip tabular-nums">
            {latestPlan.year} 计划 <strong>{latestPlan.value}人</strong>
          </span>
        )}
        {tuitionInfo.known ? (
          <span
            className="meta-chip tabular-nums tuition-chip"
            title={'来源：' + tuitionInfo.source + ' · 年度：' + (tuitionInfo.year ?? '—') + ' 年 · 单位：' + tuitionInfo.unit}
          >
            学费 <strong>{tuitionInfo.label}</strong>
            <span className="tuition-chip-meta">
              {tuitionInfo.year != null ? tuitionInfo.year + ' 年 · ' : ''}{tuitionInfo.unit} · 来源：{tuitionInfo.source}
            </span>
          </span>
        ) : (
          <span className="meta-chip tuition-chip tuition-chip-pending" title="未找到可靠学费数据，不按 0 元计入预算">
            学费 <strong>待核实</strong>
          </span>
        )}
      </div>

      {item.groupTuition && item.groupTuition.known && (
        <p className="group-tuition-line">
          专业组学费区间 <strong>{item.groupTuition.label}</strong>
          <span> · {item.groupTuition.year != null ? item.groupTuition.year + ' 年' : ''} · 来源：{item.groupTuition.source}</span>
          {item.groupTuition.unknownCount > 0 && <span>（另 {item.groupTuition.unknownCount} 个专业待核实）</span>}
        </p>
      )}

      <div className="rank-grid">
        <div>
          <span>{latestYear != null ? `往年排位（${latestYear}）` : '往年排位'}</span>
          <strong className="tabular-nums">{formatNumber(latestRank)}</strong>
        </div>
        <div>
          <span>{item.targetYear || DEFAULT_TARGET_YEAR} 预测</span>
          <strong className="tabular-nums">{item.predictedRank != null ? formatNumber(item.predictedRank) : '无预测'}</strong>
        </div>
      </div>

      {item.level === '保' && (
        <p className="result-card-safe-meta">
          保底档 · 学历层次：{levelOfBatch(item.batch) || '—'} · 往年排位：{latestYear != null ? `${latestYear} 年 ${formatNumber(latestRank)} 名` : '—'}
        </p>
      )}

      <div className={`probability-line prob-${item.level}`}>
        <div className="probability-meta">
          <span>录取概率</span>
          <strong className="tabular-nums">{item.probability}%</strong>
        </div>
        <div className="probability-bar-track" aria-hidden="true">
          <div className={`probability-bar-fill fill-${item.level}`} style={{ width: `${prob}%` }} />
        </div>
      </div>

      {trend && <p className={'trend-line trend-' + trend.direction}>{trend.label}</p>}
      {guideText && <p className="result-card-guide">{guideText}</p>}
    </article>
  )
}
