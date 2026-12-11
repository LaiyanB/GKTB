import React, { useEffect, useId, useMemo, useRef, useState, useDeferredValue } from 'react'
import { Search, X } from 'lucide-react'
import { formatNumber, forecastSchool } from '../utils/predict'
import { HoverArrow, useSlidingIndicator } from './StripePrimitives'

const SUBJECT_LABELS = { physics: '物理类', history: '历史类' }

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v
}

function easeOutCubic(t) {
  const u = 1 - clamp01(t)
  return 1 - u * u * u
}

function easeInOutCubic(t) {
  const x = clamp01(t)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

function easeOutBack(t, overshoot = 2.4) {
  const u = clamp01(t) - 1
  return 1 + (overshoot + 1) * u * u * u + overshoot * u * u
}

function SchoolBadges({ school }) {
  const tags = []
  if (school.is_985) tags.push('985')
  if (school.is_211) tags.push('211')
  if (school.is_double_first_class) tags.push('双一流')
  if (!tags.length) return null
  return (
    <div className="sch-badges">
      {tags.map(function (t) { return <span key={t} className="sch-badge">{t}</span> })}
    </div>
  )
}

/* ── Stripe-styled sequential pop-and-connect SVG rank chart ── */
function SchoolRankChart({ subjectData, subject }) {
  const prediction = useMemo(() => forecastSchool(subjectData, subject), [subjectData, subject])
  const [elapsedMs, setElapsedMs] = useState(0)
  const [hoveredKey, setHoveredKey] = useState(null)
  const uid = useId().replace(/:/g, '')

  // Choreography timing: pop year -> short beat -> draw connection line -> lock pulse -> next year
  const timeline = useMemo(() => {
    const n = prediction ? prediction.years.length : 0
    if (n === 0) return null

    const POP_DUR = 340
    const POP_TO_CONNECT_GAP = 320
    const CONNECT_DUR = 360
    const LOCK_DUR = 300
    const NEXT_YEAR_GAP = 140
    const PRED_CONNECT_DUR = 440
    const CALLOUT_DUR = 360

    const dotPopStarts = []
    const segStarts = []
    let cursor = 100

    // Year 0 jumps out first
    dotPopStarts.push(cursor)
    cursor += 400

    // Each subsequent historical year jumps out first, then connects from the previous point
    for (let i = 1; i < n; i++) {
      const popStart = cursor
      const segStart = popStart + POP_TO_CONNECT_GAP
      dotPopStarts.push(popStart)
      segStarts.push(segStart)
      cursor = segStart + CONNECT_DUR + NEXT_YEAR_GAP
    }

    // 2025 prediction jumps out, then dashed coral line connects from last historical point to 2025
    const predPopStart = cursor + 40
    const predSegStart = predPopStart + POP_TO_CONNECT_GAP
    const predLockStart = predSegStart + PRED_CONNECT_DUR
    const calloutStart = predLockStart - 60
    const totalDuration = Math.max(predLockStart + LOCK_DUR, calloutStart + CALLOUT_DUR) + 80

    return {
      POP_DUR,
      CONNECT_DUR,
      LOCK_DUR,
      PRED_CONNECT_DUR,
      CALLOUT_DUR,
      dotPopStarts,
      segStarts,
      predPopStart,
      predSegStart,
      predLockStart,
      calloutStart,
      totalDuration,
    }
  }, [prediction])

  useEffect(() => {
    setHoveredKey(null)
    if (!timeline) {
      setElapsedMs(0)
      return
    }

    setElapsedMs(0)
    let rafId = 0
    let startTime = 0

    const tick = (now) => {
      if (!startTime) startTime = now
      const dt = now - startTime
      if (dt >= timeline.totalDuration) {
        setElapsedMs(timeline.totalDuration)
        return
      }
      setElapsedMs(dt)
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [timeline])

  if (!prediction || !timeline) {
    return <p className="sch-empty">暂无排位数据，无法生成图表</p>
  }

  const { years, ranks, predictedRank, residuals } = prediction
  if (years.length === 0) {
    return <p className="sch-empty">暂无排位数据，无法生成图表</p>
  }

  const VIEW = { W: 640, H: 368, L: 88, R: 56, T: 44, B: 50 }
  const PLOT = { W: VIEW.W - VIEW.L - VIEW.R, H: VIEW.H - VIEW.T - VIEW.B }
  const X_OFFSET = VIEW.L
  const Y_OFFSET = VIEW.T
  const PLOT_BOTTOM = Y_OFFSET + PLOT.H
  const INNER_PAD = 34

  const YEAR_SLOTS = [2021, 2022, 2023, 2024, 2025]
  const ALL_X = YEAR_SLOTS.map((_, i) =>
    X_OFFSET + INNER_PAD + (i / 4) * (PLOT.W - INNER_PAD * 2)
  )

  const allRanks = [...ranks, predictedRank]
  const rawMin = Math.min(...allRanks)
  const rawMax = Math.max(...allRanks)
  const pad = Math.max(Math.round((rawMax - rawMin) * 0.2), 500)
  const paddedMin = Math.max(0, rawMin - pad)
  const paddedMax = rawMax + pad
  const range = paddedMax - paddedMin || 1

  const toY = (r) => Y_OFFSET + (1 - (r - paddedMin) / range) * PLOT.H

  const dots = years.map((y, idx) => {
    const rank = ranks[idx]
    const residual = residuals[idx]
    const slotIndex = YEAR_SLOTS.indexOf(y)
    const popStart = timeline.dotPopStarts[idx]
    const popRaw = clamp01((elapsedMs - popStart) / timeline.POP_DUR)
    const labelRaw = clamp01((elapsedMs - (popStart + 80)) / 280)

    // Connection lock-in pulse when the incoming segment lands on this dot
    const lockStart = idx > 0 ? timeline.segStarts[idx - 1] + timeline.CONNECT_DUR : Infinity
    const lockRaw = idx > 0 ? clamp01((elapsedMs - lockStart) / timeline.LOCK_DUR) : 0
    const lockActive = idx > 0 && elapsedMs >= lockStart && lockRaw < 1

    return {
      year: y,
      rank,
      residual,
      slotIndex,
      x: ALL_X[slotIndex >= 0 ? slotIndex : 0],
      y: toY(rank),
      popRaw,
      labelRaw,
      lockRaw,
      lockActive,
      started: elapsedMs >= popStart,
    }
  })

  const predX = ALL_X[4]
  const predY = toY(predictedRank)
  const predPopRaw = clamp01((elapsedMs - timeline.predPopStart) / timeline.POP_DUR)
  const predStarted = elapsedMs >= timeline.predPopStart
  const predSegRaw = clamp01((elapsedMs - timeline.predSegStart) / timeline.PRED_CONNECT_DUR)
  const predSegEased = easeInOutCubic(predSegRaw)
  const predConnected = elapsedMs >= timeline.predLockStart
  const predLockRaw = clamp01((elapsedMs - timeline.predLockStart) / timeline.LOCK_DUR)
  const calloutRaw = clamp01((elapsedMs - timeline.calloutStart) / timeline.CALLOUT_DUR)

  const yTickCount = 5
  const rawStep = (paddedMax - paddedMin) / yTickCount
  const magnitude = rawStep > 0 ? Math.pow(10, Math.floor(Math.log10(rawStep))) : 1
  const yStep = Math.max(1, Math.round(rawStep / magnitude)) * magnitude
  const yTicks = []
  for (let v = Math.ceil(paddedMin / yStep) * yStep; v <= paddedMax; v += yStep) {
    yTicks.push(v)
  }

  const segments = []
  for (let i = 0; i < dots.length - 1; i++) {
    const start = timeline.segStarts[i]
    const raw = clamp01((elapsedMs - start) / timeline.CONNECT_DUR)
    const p = easeInOutCubic(raw)
    const x1 = dots[i].x
    const y1 = dots[i].y
    const x2 = dots[i + 1].x
    const y2 = dots[i + 1].y
    segments.push({
      x1,
      y1,
      x2,
      y2,
      curX: x1 + (x2 - x1) * p,
      curY: y1 + (y2 - y1) * p,
      progress: p,
      active: raw > 0 && raw < 1,
      started: raw > 0,
    })
  }

  // Continuous historical area fill that sweeps seamlessly in lockstep with each drawn segment
  let historicalAreaPath = ''
  if (segments.length > 0 && segments[0].started) {
    const pts = [`M ${dots[0].x} ${PLOT_BOTTOM}`, `L ${dots[0].x} ${dots[0].y}`]
    let lastDrawnX = dots[0].x
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]
      if (!seg.started) break
      pts.push(`L ${seg.curX} ${seg.curY}`)
      lastDrawnX = seg.curX
      if (seg.progress < 1) break
    }
    pts.push(`L ${lastDrawnX} ${PLOT_BOTTOM}`, 'Z')
    historicalAreaPath = pts.join(' ')
  }

  const lastDot = dots[dots.length - 1]
  const predCurX = lastDot.x + (predX - lastDot.x) * predSegEased
  const predCurY = lastDot.y + (predY - lastDot.y) * predSegEased
  const predAreaPath =
    predSegRaw > 0
      ? `M ${lastDot.x} ${PLOT_BOTTOM} L ${lastDot.x} ${lastDot.y} L ${predCurX} ${predCurY} L ${predCurX} ${PLOT_BOTTOM} Z`
      : ''

  // Map year -> dot for syncing X-axis label bounce
  const dotByYear = {}
  dots.forEach((d) => {
    dotByYear[d.year] = d
  })

  const areaGradId = `chart-area-${uid}`
  const predAreaGradId = `chart-pred-area-${uid}`
  const sparkIndigoId = `chart-spark-indigo-${uid}`
  const sparkCoralId = `chart-spark-coral-${uid}`

  const calloutText = `预测 ${formatNumber(predictedRank)} 名`
  const calloutW = Math.max(114, calloutText.length * 8.4 + 26)
  const calloutH = 26
  const calloutX = Math.max(X_OFFSET + 4, Math.min(VIEW.W - calloutW - 8, predX - calloutW / 2))
  const calloutY = Math.max(6, predY - 46)
  const pointerX = Math.max(calloutX + 12, Math.min(calloutX + calloutW - 12, predX))

  const hoveredDot = hoveredKey === 'pred'
    ? { x: predX, y: predY, color: '#e5484d' }
    : dots.find((d) => String(d.year) === String(hoveredKey))
      ? {
          x: dots.find((d) => String(d.year) === String(hoveredKey)).x,
          y: dots.find((d) => String(d.year) === String(hoveredKey)).y,
          color: '#533afd',
        }
      : null

  return (
    <div className="chart-wrap">
      <div className="chart-stage">
        <svg viewBox={`0 0 ${VIEW.W} ${VIEW.H}`} className="rank-chart" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#533afd" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#533afd" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id={predAreaGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e5484d" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#e5484d" stopOpacity="0.0" />
            </linearGradient>
            <radialGradient id={sparkIndigoId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0ec3f1" stopOpacity="0.95" />
              <stop offset="45%" stopColor="#533afd" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#533afd" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={sparkCoralId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ff8a80" stopOpacity="0.95" />
              <stop offset="45%" stopColor="#e5484d" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#e5484d" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Axes */}
          <line x1={X_OFFSET} y1={Y_OFFSET} x2={X_OFFSET} y2={PLOT_BOTTOM} stroke="#e2e8f0" strokeWidth="1" />
          <line x1={X_OFFSET} y1={PLOT_BOTTOM} x2={X_OFFSET + PLOT.W} y2={PLOT_BOTTOM} stroke="#e2e8f0" strokeWidth="1" />

          {/* Y grid lines + labels */}
          {yTicks.map((v) => {
            const y = toY(v)
            return (
              <g key={v}>
                <line x1={X_OFFSET} y1={y} x2={X_OFFSET + PLOT.W} y2={y} stroke="#eef2f7" strokeWidth="1" strokeDasharray="4,4" />
                <text x={X_OFFSET - 10} y={y + 4} textAnchor="end" className="chart-axis-label">{formatNumber(v)}</text>
              </g>
            )
          })}

          {/* Dynamic area fills sweeping underneath drawn segments */}
          {historicalAreaPath && (
            <path d={historicalAreaPath} fill={`url(#${areaGradId})`} />
          )}
          {predAreaPath && (
            <path d={predAreaPath} fill={`url(#${predAreaGradId})`} />
          )}

          {/* Subtle vertical launch beams as each year jumps out */}
          {dots.map((d) => {
            if (!d.started || d.popRaw >= 1) return null
            const beamProgress = easeOutCubic(Math.min(1, d.popRaw * 1.45))
            const beamOpacity = Math.sin(d.popRaw * Math.PI) * 0.42
            const topY = PLOT_BOTTOM - (PLOT_BOTTOM - d.y) * beamProgress
            return (
              <line
                key={'beam-' + d.year}
                x1={d.x}
                y1={PLOT_BOTTOM}
                x2={d.x}
                y2={topY}
                stroke="#533afd"
                strokeWidth="1.5"
                strokeDasharray="3,3"
                opacity={beamOpacity}
              />
            )
          })}
          {predStarted && predPopRaw < 1 && (
            <line
              x1={predX}
              y1={PLOT_BOTTOM}
              x2={predX}
              y2={PLOT_BOTTOM - (PLOT_BOTTOM - predY) * easeOutCubic(Math.min(1, predPopRaw * 1.45))}
              stroke="#e5484d"
              strokeWidth="1.5"
              strokeDasharray="3,3"
              opacity={Math.sin(predPopRaw * Math.PI) * 0.48}
            />
          )}

          {/* Interactive hover vertical guide */}
          {hoveredDot && (
            <line
              x1={hoveredDot.x}
              y1={hoveredDot.y}
              x2={hoveredDot.x}
              y2={PLOT_BOTTOM}
              stroke={hoveredDot.color}
              strokeWidth="1.25"
              strokeDasharray="3,3"
              opacity="0.4"
            />
          )}

          {/* X-axis year labels — jump in synchronized with each year's appearance */}
          {YEAR_SLOTS.map((year, i) => {
            const x = ALL_X[i]
            const isPred = i === 4
            const dot = dotByYear[year]
            let labelOpacity = 0.32
            let translateY = 0
            let isPopping = false

            if (isPred) {
              if (!predStarted) {
                labelOpacity = 0
                translateY = 12
              } else {
                const eased = easeOutBack(predPopRaw, 1.9)
                labelOpacity = clamp01(predPopRaw * 2.4)
                translateY = (1 - eased) * 12
                isPopping = predPopRaw < 0.85
              }
            } else if (dot) {
              if (!dot.started) {
                labelOpacity = 0
                translateY = 12
              } else {
                const eased = easeOutBack(dot.popRaw, 1.9)
                labelOpacity = clamp01(dot.popRaw * 2.4)
                translateY = (1 - eased) * 12
                isPopping = dot.popRaw < 0.85
              }
            }

            return (
              <g
                key={year}
                transform={`translate(0, ${translateY.toFixed(2)})`}
                opacity={labelOpacity.toFixed(3)}
              >
                <line
                  x1={x}
                  y1={PLOT_BOTTOM}
                  x2={x}
                  y2={PLOT_BOTTOM + 5}
                  stroke={isPred ? '#e5484d' : isPopping ? '#533afd' : '#cbd5e1'}
                  strokeWidth={isPopping ? '2' : '1'}
                />
                <text
                  x={x}
                  y={PLOT_BOTTOM + 22}
                  textAnchor="middle"
                  className={
                    'chart-year-label' +
                    (isPred ? ' pred' : '') +
                    (isPopping && !isPred ? ' popping' : '')
                  }
                >
                  {year}{isPred ? ' 预测' : ''}
                </text>
              </g>
            )
          })}

          {/* Historical line segments — physically drawing from point i to point i+1 */}
          {segments.map((seg, i) => {
            if (!seg.started) return null
            return (
              <g key={'seg-' + i}>
                {seg.active && (
                  <line
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.curX}
                    y2={seg.curY}
                    stroke="#533afd"
                    strokeWidth="7"
                    strokeLinecap="round"
                    opacity="0.18"
                  />
                )}
                <line
                  x1={seg.x1}
                  y1={seg.y1}
                  x2={seg.curX}
                  y2={seg.curY}
                  stroke="#533afd"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                {seg.active && (
                  <g transform={`translate(${seg.curX.toFixed(2)}, ${seg.curY.toFixed(2)})`}>
                    <circle r="13" fill={`url(#${sparkIndigoId})`} />
                    <circle r="3.6" fill="#ffffff" stroke="#533afd" strokeWidth="1.8" />
                  </g>
                )}
              </g>
            )
          })}

          {/* Prediction dashed line — shoots progressively from last historical point to 2025 */}
          {predSegRaw > 0 && (
            <g>
              {predSegRaw < 1 && (
                <line
                  x1={lastDot.x}
                  y1={lastDot.y}
                  x2={predCurX}
                  y2={predCurY}
                  stroke="#e5484d"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  opacity="0.16"
                />
              )}
              <line
                x1={lastDot.x}
                y1={lastDot.y}
                x2={predCurX}
                y2={predCurY}
                stroke="#e5484d"
                strokeWidth="2.4"
                strokeDasharray="6,5"
                strokeLinecap="round"
                className={predConnected ? 'chart-pred-seg is-flowing' : 'chart-pred-seg'}
              />
              {predSegRaw < 1 && (
                <g transform={`translate(${predCurX.toFixed(2)}, ${predCurY.toFixed(2)})`}>
                  <circle r="13" fill={`url(#${sparkCoralId})`} />
                  <circle r="3.6" fill="#ffffff" stroke="#e5484d" strokeWidth="1.8" />
                </g>
              )}
            </g>
          )}

          {/* Historical data points — jump up with spring bounce + ripple + lock-in pulse */}
          {dots.map((d, idx) => {
            if (!d.started) return null
            const popScale = Math.max(0, easeOutBack(d.popRaw, 2.8))
            const jumpY = (1 - easeOutBack(d.popRaw, 2.1)) * 20
            const lockKick = d.lockActive ? Math.sin(d.lockRaw * Math.PI) * 0.24 : 0
            const isHovered = String(hoveredKey) === String(d.year)
            const finalScale = popScale + lockKick + (isHovered ? 0.22 : 0)

            const popRingR = 5.5 + easeOutCubic(d.popRaw) * 20
            const popRingOpacity = (1 - d.popRaw) * 0.62

            const lockRingR = 6 + easeOutCubic(d.lockRaw) * 18
            const lockRingOpacity = d.lockActive ? (1 - d.lockRaw) * 0.72 : 0

            const labelOpacity = clamp01(d.labelRaw * 1.9)
            const prevDot = idx > 0 ? dots[idx - 1] : null
            const nextDot = idx < dots.length - 1 ? dots[idx + 1] : null
            const steepUpNeighbor =
              (nextDot && nextDot.y < d.y - 36) || (prevDot && prevDot.y < d.y - 36)
            const placeBelow = steepUpNeighbor && PLOT_BOTTOM - d.y >= 28
            const labelShiftY = (1 - easeOutBack(d.labelRaw, 1.5)) * (placeBelow ? -10 : 10)
            const labelY = placeBelow ? d.y + 20 + labelShiftY : d.y - 13 + labelShiftY

            return (
              <g
                key={'dot-' + d.year}
                className="chart-point-interactive"
                onMouseEnter={() => setHoveredKey(d.year)}
                onMouseLeave={() => setHoveredKey(null)}
              >
                {/* Pop-in shockwave ring */}
                {d.popRaw < 1 && (
                  <circle
                    cx={d.x}
                    cy={d.y + jumpY}
                    r={popRingR.toFixed(2)}
                    fill="none"
                    stroke="#533afd"
                    strokeWidth="2"
                    opacity={popRingOpacity.toFixed(3)}
                  />
                )}

                {/* Connection arrival lock-in ring */}
                {d.lockActive && (
                  <circle
                    cx={d.x}
                    cy={d.y}
                    r={lockRingR.toFixed(2)}
                    fill="none"
                    stroke="#0ec3f1"
                    strokeWidth="2.2"
                    opacity={lockRingOpacity.toFixed(3)}
                  />
                )}

                {/* Hover soft halo */}
                {isHovered && (
                  <circle cx={d.x} cy={d.y} r="13" fill="#533afd" opacity="0.14" />
                )}

                {/* Core dot */}
                <g transform={`translate(${d.x.toFixed(2)}, ${(d.y + jumpY).toFixed(2)}) scale(${finalScale.toFixed(3)})`}>
                  <circle cx="0" cy="0" r="5.5" fill="#533afd" stroke="#ffffff" strokeWidth="2.5" />
                </g>

                {/* Rank value label */}
                <text
                  x={d.x}
                  y={labelY}
                  textAnchor="middle"
                  opacity={labelOpacity.toFixed(3)}
                  className={'chart-rank-label' + (isHovered ? ' is-hovered' : '')}
                >
                  {formatNumber(d.rank)}
                </text>

                {/* Generous invisible hit area for hover */}
                <circle cx={d.x} cy={d.y} r="18" fill="transparent" />
              </g>
            )
          })}

          {/* 2025 Prediction point — jumps out with radar rings, locks on when dashed line lands */}
          {predStarted && (
            <g
              className="chart-point-interactive"
              onMouseEnter={() => setHoveredKey('pred')}
              onMouseLeave={() => setHoveredKey(null)}
            >
              {/* Pop-in dual sonar rings */}
              {predPopRaw < 1 && (
                <>
                  <circle
                    cx={predX}
                    cy={predY + (1 - easeOutBack(predPopRaw, 2.1)) * 20}
                    r={(6.5 + easeOutCubic(predPopRaw) * 24).toFixed(2)}
                    fill="none"
                    stroke="#e5484d"
                    strokeWidth="2"
                    opacity={((1 - predPopRaw) * 0.7).toFixed(3)}
                  />
                  <circle
                    cx={predX}
                    cy={predY + (1 - easeOutBack(predPopRaw, 2.1)) * 20}
                    r={(6.5 + easeOutCubic(clamp01((predPopRaw - 0.15) / 0.85)) * 16).toFixed(2)}
                    fill="none"
                    stroke="#e5484d"
                    strokeWidth="1.4"
                    opacity={((1 - predPopRaw) * 0.45).toFixed(3)}
                  />
                </>
              )}

              {/* Connection lock-in shockwave when dashed line arrives */}
              {predConnected && predLockRaw < 1 && (
                <circle
                  cx={predX}
                  cy={predY}
                  r={(8 + easeOutCubic(predLockRaw) * 24).toFixed(2)}
                  fill="none"
                  stroke="#e5484d"
                  strokeWidth="2.4"
                  opacity={((1 - predLockRaw) * 0.8).toFixed(3)}
                />
              )}

              {/* Persistent breathing beacon ring after connected */}
              {predConnected && (
                <circle
                  cx={predX}
                  cy={predY}
                  r="15"
                  fill="none"
                  stroke="#e5484d"
                  strokeWidth="1.6"
                  className="pred-point-glow"
                />
              )}

              {/* Core coral prediction dot */}
              {(() => {
                const popScale = Math.max(0, easeOutBack(predPopRaw, 2.8))
                const jumpY = (1 - easeOutBack(predPopRaw, 2.1)) * 20
                const lockKick = predConnected && predLockRaw < 1 ? Math.sin(predLockRaw * Math.PI) * 0.28 : 0
                const hoverKick = hoveredKey === 'pred' ? 0.2 : 0
                const scale = popScale + lockKick + hoverKick
                return (
                  <g transform={`translate(${predX.toFixed(2)}, ${(predY + jumpY).toFixed(2)}) scale(${scale.toFixed(3)})`}>
                    <circle cx="0" cy="0" r="6.5" fill="#e5484d" stroke="#ffffff" strokeWidth="2.5" />
                  </g>
                )
              })()}

              {/* Prediction callout badge with downward pointer — springs in when line connects */}
              {calloutRaw > 0 && (
                <g
                  transform={`translate(${predX.toFixed(2)}, ${(calloutY + calloutH).toFixed(2)}) scale(${Math.max(0, easeOutBack(calloutRaw, 1.9)).toFixed(3)}) translate(${(-predX).toFixed(2)}, ${(-(calloutY + calloutH)).toFixed(2)})`}
                  opacity={clamp01(calloutRaw * 2.2).toFixed(3)}
                >
                  <rect
                    x={calloutX}
                    y={calloutY}
                    width={calloutW}
                    height={calloutH}
                    rx="7"
                    fill="#0a2540"
                    className="pred-callout-box"
                  />
                  <polygon
                    points={`${pointerX - 5},${calloutY + calloutH - 1} ${pointerX + 5},${calloutY + calloutH - 1} ${pointerX},${calloutY + calloutH + 5}`}
                    fill="#0a2540"
                  />
                  <text
                    x={calloutX + calloutW / 2}
                    y={calloutY + 17}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="11.5"
                    fontWeight="600"
                  >
                    {calloutText}
                  </text>
                </g>
              )}

              <circle cx={predX} cy={predY} r="20" fill="transparent" />
            </g>
          )}

          <text
            x={16}
            y={Y_OFFSET + PLOT.H / 2}
            textAnchor="middle"
            className="chart-axis-title"
            transform={`rotate(-90, 16, ${Y_OFFSET + PLOT.H / 2})`}
          >
            最低投档排位
          </text>
        </svg>
      </div>

      <div className="chart-table-wrap">
        <table className="sch-table">
          <thead>
            <tr>
              <th>年份</th>
              <th>最低分</th>
              <th>最低排位</th>
            </tr>
          </thead>
          <tbody>
            {[2024, 2023, 2022, 2021].map(y => {
              var d = subjectData[String(y)]
              return (
                <tr key={y}>
                  <td className="tabular-nums">{y}</td>
                  <td className="tabular-nums">{d && d.min_score ? d.min_score : '-'}</td>
                  <td className="tabular-nums">{d && d.min_rank ? formatNumber(d.min_rank) : '-'}</td>
                </tr>
              )
            })}
            <tr className="pred-row">
              <td>2025 (预测)</td>
              <td>-</td>
              <td className="tabular-nums"><strong>{formatNumber(predictedRank)}</strong></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* ── school detail panel ── */
function SchoolDetail({ school, majors }) {
  var majorList = majors || []

  var availableSubjects = useMemo(function () {
    var set = new Set()
    for (var i = 0; i < majorList.length; i++) { set.add(majorList[i].subject) }
    return [...set].sort()
  }, [majorList])

  var [activeSubject, setActiveSubject] = useState(
    availableSubjects.indexOf('physics') !== -1 ? 'physics' : (availableSubjects[0] || 'physics')
  )
  var tabsRef = useRef(null)
  var tabIndicator = useSlidingIndicator(tabsRef, activeSubject, [availableSubjects.join(',')])

  useEffect(function () {
    if (availableSubjects.length > 0) {
      setActiveSubject(availableSubjects.indexOf('physics') !== -1 ? 'physics' : availableSubjects[0])
    }
  }, [availableSubjects.join(',')])

  var filteredMajors = useMemo(function () {
    return majorList.filter(function (m) { return m.subject === activeSubject })
  }, [majorList, activeSubject])

  var years = ['2024', '2023', '2022', '2021']
  var [expandedMajor, setExpandedMajor] = useState(null)

  return (
    <div className="sch-detail">
      <div className="sch-detail-head">
        <div>
          <h4>{school.school}</h4>
          <p className="sch-meta">
            {school.province}{school.city ? ' · ' + school.city : ''}
          </p>
          <SchoolBadges school={school} />
        </div>
      </div>

      {availableSubjects.length > 1 && (
        <div className="sch-tabs" ref={tabsRef}>
          <div className="sch-tabs-indicator" style={tabIndicator} aria-hidden="true" />
          {availableSubjects.map(function (subj) {
            return (
              <button
                key={subj}
                type="button"
                data-active={subj === activeSubject ? 'true' : 'false'}
                className={'sch-tab' + (subj === activeSubject ? ' active' : '')}
                onClick={function () { setActiveSubject(subj) }}
              >
                {SUBJECT_LABELS[subj]}
              </button>
            )
          })}
        </div>
      )}

      {school.subjects && school.subjects[activeSubject] && (
        <SchoolRankChart subjectData={school.subjects[activeSubject]} subject={activeSubject} />
      )}

      {filteredMajors.length === 0 && (
        <p className="sch-empty">暂无{SUBJECT_LABELS[activeSubject]}专业数据</p>
      )}

      {filteredMajors.length > 0 && (
        <div className="sch-majors-table-wrap">
          <p className="sch-section-label">各专业历年投档排位（点击行可展开该专业趋势图）</p>
          <table className="sch-table sch-majors-table">
            <thead>
              <tr>
                <th>专业</th>
                {years.map(function (y) { return <th key={y}>{y} 分数 / 排位</th> })}
                <th>2025 预测</th>
                <th>分层</th>
              </tr>
            </thead>
            <tbody>
              {filteredMajors.map(function (m, idx) {
                var majorSubjectData = {}
                Object.keys(m.ranks || {}).forEach(function (y) { majorSubjectData[y] = { min_rank: m.ranks[y] } })
                var isExpanded = expandedMajor === idx
                return (
                  <React.Fragment key={idx}>
                    <tr
                      onClick={function () { setExpandedMajor(isExpanded ? null : idx) }}
                      className={'clickable-row' + (isExpanded ? ' major-row-expanded' : '')}
                    >
                      <td className="major-name-cell">{m.major}</td>
                      {years.map(function (y) {
                        var r = m.ranks[y]
                        var s = m.scores && m.scores[y]
                        return <td key={y} className="tabular-nums">{r ? (s ? s + ' / ' + formatNumber(r) : formatNumber(r)) : (s || '-')}</td>
                      })}
                      <td className="tabular-nums"><strong>{m.predictedRank ? formatNumber(m.predictedRank) : '-'}</strong></td>
                      <td><span className={'badge ' + (m.level || '稳')} title={m.level === '险' ? '超出冲刺范围，录取可能性极低' : m.level === '垫' ? '远低于你的位次，分数浪费较多' : undefined}>{m.level || '-'}</span></td>
                    </tr>
                    {isExpanded && (
                      <tr className="major-chart-row">
                        <td colSpan={7} style={{ padding: 0 }}>
                          <SchoolRankChart subjectData={majorSubjectData} subject={m.subject} />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export { SchoolBadges, SchoolDetail }

function SchoolResultItem({ school, onSelect, onFavorite, isFavorited }) {
  var favorited = isFavorited ? isFavorited(school.school) : false
  var subjKeys = Object.keys(school.subjects || {})
  var hasPhy = subjKeys.indexOf('physics') !== -1
  var hasHis = subjKeys.indexOf('history') !== -1
  var latestYear = '2024'
  var physicsData = hasPhy && school.subjects.physics[latestYear]
  var historyData = hasHis && school.subjects.history[latestYear]

  return (
    <div className="sch-result-item" onClick={function () { onSelect(school) }}>
      <div className="sch-result-top">
        <div className="sch-result-title-wrap">
          <strong>{school.school}</strong>
          <HoverArrow size={0.85} />
        </div>
        <div className="sch-result-top-right">
          {onFavorite && (
            <button
              type="button"
              className={'fav-btn-sm' + (favorited ? ' favorited' : '')}
              onClick={function (e) { e.stopPropagation(); onFavorite(school) }}
              title={favorited ? '已加入自选院校' : '加入自选院校'}
            >
              {favorited ? '★' : '☆'}
            </button>
          )}
          <span className="sch-city">{school.province}{school.city ? ' · ' + school.city : ''}</span>
        </div>
      </div>
      <div className="sch-result-tags">
        <SchoolBadges school={school} />
      </div>
      <div className="sch-result-lines tabular-nums">
        {hasPhy && physicsData && (
          <span className="sch-line">物理 {physicsData.min_score || '-'}分 / {physicsData.min_rank ? formatNumber(physicsData.min_rank) : '-'}名</span>
        )}
        {hasHis && historyData && (
          <span className="sch-line">历史 {historyData.min_score || '-'}分 / {historyData.min_rank ? formatNumber(historyData.min_rank) : '-'}名</span>
        )}
      </div>
    </div>
  )
}

export default function SchoolSearch({ onSelectSchool, onFavorite, isFavorited }) {
  var [schools, setSchools] = useState([])
  var [query, setQuery] = useState('')
  var inputRef = useRef(null)
  var [loaded, setLoaded] = useState(false)
  var lowerNames = useRef([])

  useEffect(function () {
    var alive = true
    async function load() {
      try {
        var res = await fetch('/data/school-summary.json')
        if (!res.ok) throw new Error('school-summary not found')
        var payload = await res.json()
        var list = Array.isArray(payload.records) ? payload.records : []
        if (alive) {
          setSchools(list)
          lowerNames.current = list.map(function (s) { return s.school.toLowerCase() })
        }
      } catch (_) { /* silent */ }
      if (alive) setLoaded(true)
    }
    load()
    return function () { alive = false }
  }, [])

  var deferredQuery = useDeferredValue(query)

  var results = useMemo(function () {
    var q = deferredQuery.trim().toLowerCase()
    if (!q) return []
    var names = lowerNames.current
    var out = []
    for (var i = 0; i < names.length && out.length < 10; i++) {
      if (names[i].indexOf(q) !== -1) out.push(schools[i])
    }
    return out
  }, [deferredQuery, schools])

  function handleSelect(school) {
    setQuery('')
    if (onSelectSchool) onSelectSchool(school)
  }

  return (
    <div className="sch-command-bar">
      <div className="sch-search-wrap">
        <Search size={17} className="sch-search-icon" aria-hidden="true" />
        <input
          id="school-search-input"
          ref={inputRef}
          className="sch-input"
          type="text"
          placeholder="快速检索全国在粤招生院校（按 / 快捷聚焦，例如：中山大学、华南理工、深圳大学）…"
          value={query}
          onChange={function (e) { setQuery(e.target.value) }}
        />
        {query ? (
          <button type="button" className="sch-clear-btn" onClick={() => setQuery('')} aria-label="清除搜索">
            <X size={15} />
          </button>
        ) : (
          <kbd className="sch-kbd">/</kbd>
        )}

        {!loaded && query && <div className="sch-results"><p className="sch-loading">正在检索院校索引…</p></div>}

        {loaded && deferredQuery && results.length === 0 && (
          <div className="sch-results">
            <p className="sch-empty">未找到匹配「{deferredQuery}」的院校</p>
          </div>
        )}

        {results.length > 0 && (
          <div className="sch-results">
            {results.map(function (s) {
              return <SchoolResultItem key={s.school} school={s} onSelect={handleSelect} onFavorite={onFavorite} isFavorited={isFavorited} />
            })}
          </div>
        )}
      </div>
    </div>
  )
}
