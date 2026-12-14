import { useState, useCallback } from 'react'
import { ArrowUpDown, Copy, Trash2, Check, GripVertical, ChevronUp, ChevronDown, CloudOff, LogIn } from 'lucide-react'
import { DEFAULT_TARGET_YEAR, formatNumber } from '../utils/predict'
import { formatFavoritesCopyText, GUEST_MAX_FAVORITES } from '../utils/favoritesSync'
import { HoverArrow } from './StripePrimitives'

function StatsBar({ favorites }) {
  const total = favorites.length
  const chong = favorites.filter(function (f) { return f.level === '冲' }).length
  const wen = favorites.filter(function (f) { return f.level === '稳' }).length
  const bao = favorites.filter(function (f) { return f.level === '保' }).length

  if (total === 0) return null

  return (
    <div className="fav-stats">
      <span className="fav-stat-total">共 <strong className="tabular-nums">{total}</strong> 个志愿</span>
      <span className="fav-stat-item chong">冲 <strong className="tabular-nums">{chong}</strong></span>
      <span className="fav-stat-item wen">稳 <strong className="tabular-nums">{wen}</strong></span>
      <span className="fav-stat-item bao">保 <strong className="tabular-nums">{bao}</strong></span>
    </div>
  )
}

export default function FavoritesPage({
  favorites,
  isGuest = false,
  guestMax = GUEST_MAX_FAVORITES,
  onRequestLogin,
  onRemove,
  onReorder,
  onClear,
  onSort,
  onSelectSchool,
  onFavorite,
  isFavorited,
  targetYear = DEFAULT_TARGET_YEAR
}) {
  const [dragIndex, setDragIndex] = useState(null)
  const [overIndex, setOverIndex] = useState(null)
  const [toast, setToast] = useState('')

  const showToast = useCallback((msg) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2200)
  }, [])

  const copyList = useCallback(() => {
    if (isGuest) {
      if (onRequestLogin) onRequestLogin('copy')
      return
    }
    const text = formatFavoritesCopyText(favorites)
    navigator.clipboard.writeText(text).then(
      function () { showToast(`已复制 ${favorites.length} 个志愿名单到剪贴板`) },
      function () { showToast('复制失败，请手动选择复制') }
    )
  }, [favorites, isGuest, onRequestLogin, showToast])

  const guestBanner = isGuest ? (
    <div className="fav-guest-banner" role="status">
      <div className="fav-guest-banner-copy">
        <CloudOff size={16} aria-hidden="true" />
        <span>
          当前为游客模式，志愿仅暂存在本机浏览器，清理缓存或换设备会丢失
          {favorites && favorites.length > 0 ? `（已暂存 ${favorites.length}/${guestMax} 个）` : ''}
        </span>
      </div>
      <button
        type="button"
        className="stripe-cta-primary stripe-cta-sm fav-guest-banner-btn"
        onClick={function () { if (onRequestLogin) onRequestLogin('banner') }}
      >
        <LogIn size={13} />
        <span>立即登录保存</span>
      </button>
    </div>
  ) : null

  const handleDragStart = useCallback(function (e, index) {
    setDragIndex(index)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(index))
  }, [])

  const handleDragOver = useCallback(function (e, index) {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setOverIndex(index)
  }, [])

  const handleDrop = useCallback(function (e, dropIndex) {
    e.preventDefault()
    setOverIndex(null)
    if (dragIndex === null || dragIndex === dropIndex) return
    onReorder(dragIndex, dropIndex)
    setDragIndex(null)
  }, [dragIndex, onReorder])

  const handleDragEnd = useCallback(function () {
    setDragIndex(null)
    setOverIndex(null)
  }, [])

  if (!favorites || favorites.length === 0) {
    return (
      <section className="fav-page">
        {guestBanner}
        <div className="fav-header">
          <div>
            <p className="stripe-eyebrow">Volunteer Draft Queue</p>
            <h2>自选院校志愿清单</h2>
          </div>
        </div>
        <div className="fav-empty">
          <div className="fav-empty-icon">☆</div>
          <h3>还没有添加志愿</h3>
          <p>在推荐结果中点击院校卡片右上角的 ☆ 即可加入自选清单，支持拖拽重排与自动梯度排序。</p>
        </div>
      </section>
    )
  }

  return (
    <section className="fav-page">
      {toast && (
        <div className="stripe-toast" role="status">
          <Check size={14} />
          <span>{toast}</span>
        </div>
      )}

      {guestBanner}

      <div className="fav-header">
        <div>
          <p className="stripe-eyebrow">Volunteer Draft Queue</p>
          <h2>自选院校志愿清单</h2>
        </div>
        <StatsBar favorites={favorites} />
      </div>

      <div className="fav-actions">
        <button type="button" className="fav-action-btn" onClick={function () { if (onSort) { onSort(); showToast('已按 冲 → 稳 → 保 梯度重排') } }}>
          <ArrowUpDown size={14} />
          <span>自动排序（冲→稳→保）</span>
        </button>
        <button type="button" className="fav-action-btn" onClick={copyList}>
          <Copy size={14} />
          <span>复制名单</span>
        </button>
        <button
          type="button"
          className="fav-action-btn danger"
          onClick={function () {
            if (confirm('确定要清空全部 ' + favorites.length + ' 所自选院校吗？')) { onClear() }
          }}
        >
          <Trash2 size={14} />
          <span>全部清空</span>
        </button>
      </div>

      <div className="fav-grid">
        {favorites.map(function (item, index) {
          var favorited = isFavorited ? isFavorited(item.school, item.major) : false
          var latestYear = item.dataYears && item.dataYears.length > 0 ? item.dataYears[0] : null
          var latestRank = latestYear != null && item.ranks ? item.ranks[latestYear] : null

          return (
            <div
              key={`${item.school}-${item.major || ''}-${index}`}
              className={'fav-card' + (dragIndex === index ? ' dragging' : '') + (overIndex === index && dragIndex !== index ? ' drag-over' : '')}
              draggable
              onDragStart={function (e) { handleDragStart(e, index) }}
              onDragOver={function (e) { handleDragOver(e, index) }}
              onDrop={function (e) { handleDrop(e, index) }}
              onDragEnd={handleDragEnd}
            >
              <div className="fav-card-top">
                <span className="fav-drag-handle" aria-hidden="true"><GripVertical size={14} /></span>
                <span className="fav-card-index tabular-nums">{index + 1}</span>
                <div className="fav-card-badges">
                  <span className={'badge ' + (item.level || '稳')}>{item.level || '?'}</span>
                  {item.is985 && <span className="tag-985">985</span>}
                  {item.is211 && <span className="tag-211">211</span>}
                  {item.isDoubleFirstClass && <span className="tag-df">双一流</span>}
                </div>
                <div className="fav-card-spacer" />
                {onFavorite && (
                  <button
                    type="button"
                    className={'fav-btn-sm' + (favorited ? ' favorited' : '')}
                    onClick={function (e) { e.stopPropagation(); onFavorite(item) }}
                    title={favorited ? '取消收藏' : '加入自选'}
                  >{favorited ? '★' : '☆'}</button>
                )}
                <button
                  type="button"
                  className="fav-card-remove"
                  onClick={function (e) { e.stopPropagation(); onRemove(item.school, item.major) }}
                  title="移出清单"
                >×</button>
              </div>

              <h3
                className="fav-card-school"
                onClick={function () { if (onSelectSchool) onSelectSchool(item.school) }}
              >
                <span>{item.school}</span>
                <HoverArrow size={0.85} />
              </h3>

              <p className="fav-card-major">
                {item.group ? `${item.group} 组 · ` : ''}{item.major || '综合专业组'}
                {item.city ? ` · ${item.city}` : ''}
              </p>

              <div className="fav-card-ranks tabular-nums">
                <div><span>{latestYear != null ? latestYear : '往年'} 排位</span><strong>{latestRank ? formatNumber(latestRank) : '—'}</strong></div>
                <div><span>{item.targetYear || targetYear} 预测</span><strong>{item.predictedRank ? formatNumber(item.predictedRank) : '—'}</strong></div>
              </div>

              <div className="fav-card-reorder">
                <button
                  type="button"
                  className="reorder-btn"
                  disabled={index === 0}
                  title="上移"
                  onClick={function (e) { e.stopPropagation(); onReorder(index, index - 1) }}
                ><ChevronUp size={14} /> 上移</button>
                <button
                  type="button"
                  className="reorder-btn"
                  disabled={index === favorites.length - 1}
                  title="下移"
                  onClick={function (e) { e.stopPropagation(); onReorder(index, index + 1) }}
                ><ChevronDown size={14} /> 下移</button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
