import { useEffect, useRef, useState } from 'react'
import { Globe, Moon, Sun, Sunrise, Sunset } from 'lucide-react'
import { HoverArrow, RollingNumber } from './StripePrimitives'
import { formatNumber } from '../utils/predict'
import { TIER_RISK_UNAVAILABLE, TIER_SHORT_DESC } from '../utils/tierCopy'

const TIME_THEMES = [
  { id: 'night', label: '星夜', mode: 'dark', icon: Moon },
  { id: 'dusk', label: '黄昏', mode: 'dark', icon: Sunset },
  { id: 'dawn', label: '黎明', mode: 'light', icon: Sunrise },
  { id: 'daytime', label: '晴昼', mode: 'light', icon: Sun }
]

const HUB_NODES = [
  { name: '广州', lat: 23.13, lon: 113.26, primary: true },
  { name: '深圳', lat: 22.54, lon: 114.06, primary: true },
  { name: '珠海', lat: 22.27, lon: 113.58 },
  { name: '北京', lat: 39.90, lon: 116.41 },
  { name: '上海', lat: 31.23, lon: 121.47 },
  { name: '武汉', lat: 30.59, lon: 114.31 },
  { name: '南京', lat: 32.06, lon: 118.80 },
  { name: '杭州', lat: 30.27, lon: 120.15 },
  { name: '成都', lat: 30.57, lon: 104.07 },
  { name: '西安', lat: 34.34, lon: 108.94 },
  { name: '厦门', lat: 24.48, lon: 118.09 },
  { name: '香港', lat: 22.32, lon: 114.17 }
]

function latLonToVec3(latDeg, lonDeg) {
  // Artistically expand China/GBA hub coordinates across the front hemisphere
  // so geodesic arcs and city labels sweep dramatically across the 3D globe
  const lat = (((latDeg - 26) * 2.4) * Math.PI) / 180
  const lon = (((lonDeg - 113.5) * 4.6) * Math.PI) / 180
  return {
    x: Math.cos(lat) * Math.sin(lon),
    y: Math.sin(lat),
    z: Math.cos(lat) * Math.cos(lon)
  }
}

function generateFibonacciSphere(count) {
  const pts = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = golden * i
    pts.push({
      x: Math.cos(theta) * r,
      y,
      z: Math.sin(theta) * r
    })
  }
  return pts
}

const SPHERE_POINTS = generateFibonacciSphere(480)
const HUB_VECS = HUB_NODES.map((n) => ({ ...n, ...latLonToVec3(n.lat, n.lon) }))

/**
 * Stripe "Backbone of Global Commerce" + Interactive Draggable 3D Globe/DataViz
 * - Drag pointer across canvas to rotate 3D globe/ribbon with momentum inertia
 * - 4-Metric Tapered-Hairline Tab Switcher morphs 3D visualization modes (no forced page scroll)
 * - 4 Time-of-Day atmosphere themes smoothly toggle dark/light section modes
 * - Always redraws on resize, drag, tab switch, or theme switch (never blank)
 */
export default function StripeDataViz3D({ counts, rank, subject, onJumpToTier, dataStatus = 'ready' }) {
  const riskCopyReady = dataStatus === 'ready'
  const [activeTab, setActiveTab] = useState(0)
  const [hoverTab, setHoverTab] = useState(null)
  const [themeId, setThemeId] = useState('night')
  const [isDragging, setIsDragging] = useState(false)

  const canvasRef = useRef(null)
  const renderRef = useRef(null)
  const activeTabRef = useRef(activeTab)
  const themeRef = useRef(themeId)
  activeTabRef.current = activeTab
  themeRef.current = themeId

  const stats = [
    {
      value: counts.total,
      suffix: ' 所',
      label: '匹配候选院校总数',
      sub: '拖拽上方 3D 节点球体探索大湾区与全国院校流向',
      tier: null
    },
    {
      value: counts.chong,
      suffix: ' 所',
      label: '冲刺梯队 · 冲',
      sub: riskCopyReady ? TIER_SHORT_DESC.冲 : TIER_RISK_UNAVAILABLE,
      tier: '冲'
    },
    {
      value: counts.wen,
      suffix: ' 所',
      label: '稳妥梯队 · 稳',
      sub: riskCopyReady ? TIER_SHORT_DESC.稳 : TIER_RISK_UNAVAILABLE,
      tier: '稳'
    },
    {
      value: counts.bao,
      suffix: ' 所',
      label: '保底梯队 · 保',
      sub: riskCopyReady ? TIER_SHORT_DESC.保 : TIER_RISK_UNAVAILABLE,
      tier: '保'
    }
  ]

  // Immediately repaint when tab or theme changes (even under reduced motion)
  useEffect(() => {
    if (renderRef.current) renderRef.current()
  }, [activeTab, themeId])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let isVisible = true
    let isDocVisible = !document.hidden
    let rafId = null

    let rotY = -0.32
    let rotX = 0.24
    let velY = 0.004
    let velX = 0
    let dragging = false
    let lastX = 0
    let lastY = 0
    let t = 0
    let cssW = 720
    let cssH = 360

    const project = (x, y, z, cx, cy, scale) => {
      const cosY = Math.cos(rotY)
      const sinY = Math.sin(rotY)
      const x1 = x * cosY - z * sinY
      const z1 = x * sinY + z * cosY

      const cosX = Math.cos(rotX)
      const sinX = Math.sin(rotX)
      const y2 = y * cosX - z1 * sinX
      const z2 = y * sinX + z1 * cosX

      const fov = 3.2
      const depth = fov / (fov - z2)
      return {
        sx: cx + x1 * scale * depth,
        sy: cy - y2 * scale * depth,
        z: z2,
        depth
      }
    }

    const getPalette = () => {
      const th = themeRef.current
      if (th === 'daytime' || th === 'dawn') {
        return {
          globeFillA: 'rgba(83, 58, 253, 0.14)',
          globeFillB: 'rgba(14, 195, 241, 0.04)',
          graticule: 'rgba(83, 58, 253, 0.14)',
          dotFront: 'rgba(83, 58, 253, 0.78)',
          dotBack: 'rgba(100, 116, 139, 0.18)',
          arcPrimary: 'rgba(83, 58, 253, 0.62)',
          arcAccent: 'rgba(229, 72, 77, 0.78)',
          arcEmerald: 'rgba(5, 150, 105, 0.72)',
          hubFill: '#533afd',
          hubHalo: 'rgba(83, 58, 253, 0.24)',
          label: 'rgba(10, 37, 64, 0.9)',
          ring: 'rgba(83, 58, 253, 0.22)'
        }
      }
      return {
        globeFillA: 'rgba(83, 58, 253, 0.28)',
        globeFillB: 'rgba(14, 195, 241, 0.05)',
        graticule: 'rgba(128, 233, 255, 0.13)',
        dotFront: 'rgba(128, 233, 255, 0.9)',
        dotBack: 'rgba(122, 115, 255, 0.22)',
        arcPrimary: 'rgba(128, 233, 255, 0.7)',
        arcAccent: 'rgba(255, 126, 103, 0.88)',
        arcEmerald: 'rgba(52, 211, 153, 0.85)',
        hubFill: '#80e9ff',
        hubHalo: 'rgba(128, 233, 255, 0.3)',
        label: 'rgba(248, 250, 252, 0.94)',
        ring: 'rgba(128, 233, 255, 0.24)'
      }
    }

    const render = () => {
      const rect = canvas.getBoundingClientRect()
      const w = rect.width > 20 ? rect.width : cssW
      const h = rect.height > 20 ? rect.height : cssH
      cssW = w
      cssH = h

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const targetW = Math.round(w * dpr)
      const targetH = Math.round(h * dpr)
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      if (!dragging && !reducedMotion) {
        rotY += velY
        rotX = Math.max(-0.95, Math.min(0.95, rotX + velX))
        velY = velY * 0.95 + 0.004 * 0.05
        velX *= 0.92
      }
      if (!reducedMotion) t += 0.02

      const cx = w * 0.5
      const cy = h * 0.5
      const radius = Math.max(78, Math.min(w, h) * 0.4)
      const pal = getPalette()
      const mode = activeTabRef.current

      // Ambient glowing orb body + equatorial halo
      const orbGrad = ctx.createRadialGradient(cx - radius * 0.25, cy - radius * 0.25, radius * 0.1, cx, cy, radius * 1.15)
      orbGrad.addColorStop(0, pal.globeFillA)
      orbGrad.addColorStop(1, pal.globeFillB)
      ctx.beginPath()
      ctx.arc(cx, cy, radius * 1.02, 0, Math.PI * 2)
      ctx.fillStyle = orbGrad
      ctx.fill()
      ctx.strokeStyle = pal.ring
      ctx.lineWidth = 1.1
      ctx.stroke()

      if (mode === 0) {
        // Subtle 3D longitude meridian rings
        ctx.strokeStyle = pal.graticule
        ctx.lineWidth = 0.85
        for (let m = 0; m < 6; m++) {
          const lon = (m / 6) * Math.PI
          ctx.beginPath()
          for (let s = 0; s <= 36; s++) {
            const a = (s / 36) * Math.PI * 2
            const x = Math.cos(a) * Math.sin(lon)
            const y = Math.sin(a)
            const z = Math.cos(a) * Math.cos(lon)
            const pr = project(x, y, z, cx, cy, radius)
            if (s === 0) ctx.moveTo(pr.sx, pr.sy)
            else ctx.lineTo(pr.sx, pr.sy)
          }
          ctx.stroke()
        }

        // Dotted Fibonacci 3D globe
        for (let i = 0; i < SPHERE_POINTS.length; i++) {
          const p = SPHERE_POINTS[i]
          const pr = project(p.x, p.y, p.z, cx, cy, radius)
          const front = pr.z > -0.1
          const r = front ? 1.65 * pr.depth : 0.95
          ctx.beginPath()
          ctx.arc(pr.sx, pr.sy, r, 0, Math.PI * 2)
          ctx.fillStyle = front ? pal.dotFront : pal.dotBack
          ctx.fill()
        }

        // Animated geodesic arcs from Guangzhou to national hubs
        const gz = HUB_VECS[0]
        for (let i = 1; i < HUB_VECS.length; i++) {
          const dst = HUB_VECS[i]
          const steps = 28
          ctx.beginPath()
          for (let s = 0; s <= steps; s++) {
            const u = s / steps
            const lift = 1 + Math.sin(u * Math.PI) * 0.36
            const vx = (gz.x * (1 - u) + dst.x * u) * lift
            const vy = (gz.y * (1 - u) + dst.y * u) * lift
            const vz = (gz.z * (1 - u) + dst.z * u) * lift
            const pr = project(vx, vy, vz, cx, cy, radius)
            if (s === 0) ctx.moveTo(pr.sx, pr.sy)
            else ctx.lineTo(pr.sx, pr.sy)
          }
          ctx.strokeStyle = i % 2 === 0 ? pal.arcPrimary : pal.arcEmerald
          ctx.lineWidth = 1.4
          ctx.stroke()

          // Glowing packet pulse traveling along arc
          const pulseU = (t * 0.32 + i * 0.17) % 1
          const pLift = 1 + Math.sin(pulseU * Math.PI) * 0.36
          const px = (gz.x * (1 - pulseU) + dst.x * pulseU) * pLift
          const py = (gz.y * (1 - pulseU) + dst.y * pulseU) * pLift
          const pz = (gz.z * (1 - pulseU) + dst.z * pulseU) * pLift
          const pProj = project(px, py, pz, cx, cy, radius)
          if (pProj.z > -0.2) {
            ctx.beginPath()
            ctx.arc(pProj.sx, pProj.sy, 3.1, 0, Math.PI * 2)
            ctx.fillStyle = '#f44bcc'
            ctx.fill()
          }
        }

        // City hub markers & labels
        ctx.font = '600 11.5px Inter, "PingFang SC", system-ui, sans-serif'
        for (let i = 0; i < HUB_VECS.length; i++) {
          const hub = HUB_VECS[i]
          const pr = project(hub.x, hub.y, hub.z, cx, cy, radius)
          if (pr.z < 0.02) continue
          ctx.beginPath()
          ctx.arc(pr.sx, pr.sy, hub.primary ? 8 : 5, 0, Math.PI * 2)
          ctx.fillStyle = pal.hubHalo
          ctx.fill()
          ctx.beginPath()
          ctx.arc(pr.sx, pr.sy, hub.primary ? 3.5 : 2.5, 0, Math.PI * 2)
          ctx.fillStyle = hub.primary ? '#f44bcc' : pal.hubFill
          ctx.fill()
          if (hub.primary || pr.z > 0.35) {
            ctx.fillStyle = pal.label
            ctx.fillText(hub.name, pr.sx + 8, pr.sy + 4)
          }
        }
      } else if (mode === 1) {
        // Mode 1 (冲): 3D Starburst Radial Impulse Rays
        const rays = 56
        for (let i = 0; i < rays; i++) {
          const p = SPHERE_POINTS[(i * 8) % SPHERE_POINTS.length]
          const inner = project(p.x * 0.22, p.y * 0.22, p.z * 0.22, cx, cy, radius)
          const pulse = 0.88 + 0.24 * Math.sin(t * 2 + i * 0.65)
          const outer = project(p.x * 1.15 * pulse, p.y * 1.15 * pulse, p.z * 1.15 * pulse, cx, cy, radius)
          ctx.beginPath()
          ctx.moveTo(inner.sx, inner.sy)
          ctx.lineTo(outer.sx, outer.sy)
          ctx.strokeStyle = i % 2 === 0 ? pal.arcAccent : pal.arcPrimary
          ctx.lineWidth = outer.z > 0 ? 1.7 : 0.85
          ctx.stroke()
          ctx.beginPath()
          ctx.arc(outer.sx, outer.sy, outer.z > 0 ? 2.8 : 1.4, 0, Math.PI * 2)
          ctx.fillStyle = i % 2 === 0 ? '#ff7e67' : pal.hubFill
          ctx.fill()
        }
      } else if (mode === 2) {
        // Mode 2 (稳): 3D Sweeping S-Curve Dotted Ribbon with Vertical Drop-lines
        const cols = 44
        const rows = 7
        for (let c = 0; c < cols; c++) {
          const u = (c / (cols - 1)) * 2 - 1
          for (let r = 0; r < rows; r++) {
            const v = (r / (rows - 1)) * 2 - 1
            const x = u * 1.35
            const y = Math.sin(u * 2.6 + t) * 0.42 + Math.cos(v * 1.6 + t * 0.6) * 0.16
            const z = v * 0.65 + Math.cos(u * 2.1 + t * 0.8) * 0.25
            const pr = project(x, y, z, cx, cy, radius)
            if (r === 3 && c % 3 === 0) {
              const base = project(x, -0.78, z, cx, cy, radius)
              ctx.beginPath()
              ctx.moveTo(pr.sx, pr.sy)
              ctx.lineTo(base.sx, base.sy)
              ctx.strokeStyle = pal.ring
              ctx.lineWidth = 1
              ctx.stroke()
            }
            ctx.beginPath()
            ctx.arc(pr.sx, pr.sy, 2.0 * pr.depth, 0, Math.PI * 2)
            ctx.fillStyle = r === 3 ? '#f44bcc' : pal.dotFront
            ctx.fill()
          }
        }
      } else {
        // Mode 3 (保): 3D Pinched Hourglass Cushion Wave
        const rings = 20
        const segs = 30
        for (let ri = 0; ri < rings; ri++) {
          const u = (ri / (rings - 1)) * 2 - 1
          const pinch = 0.34 + 0.72 * Math.pow(Math.abs(u), 1.4)
          for (let si = 0; si < segs; si++) {
            const a = (si / segs) * Math.PI * 2 + t * 0.5 + u * 1.2
            const x = u * 1.32
            const y = Math.cos(a) * pinch * 0.84
            const z = Math.sin(a) * pinch * 0.84
            const pr = project(x, y, z, cx, cy, radius)
            ctx.beginPath()
            ctx.arc(pr.sx, pr.sy, (pr.z > 0 ? 2.1 : 1.1) * pr.depth, 0, Math.PI * 2)
            ctx.fillStyle = pr.z > 0 ? pal.arcEmerald : pal.dotBack
            ctx.fill()
          }
        }
      }
    }

    renderRef.current = render

    const onPointerDown = (e) => {
      e.preventDefault()
      dragging = true
      setIsDragging(true)
      lastX = e.clientX
      lastY = e.clientY
      velX = 0
      velY = 0
      canvas.setPointerCapture?.(e.pointerId)
    }

    const onPointerMove = (e) => {
      if (!dragging) return
      const dx = e.clientX - lastX
      const dy = e.clientY - lastY
      lastX = e.clientX
      lastY = e.clientY
      velY = -dx * 0.008
      velX = dy * 0.006
      rotY += velY
      rotX = Math.max(-0.95, Math.min(0.95, rotX + velX))
      if (reducedMotion) render()
    }

    const onPointerUp = (e) => {
      if (!dragging) return
      dragging = false
      setIsDragging(false)
      canvas.releasePointerCapture?.(e.pointerId)
    }

    canvas.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)

    const loop = () => {
      if (!isVisible || !isDocVisible) {
        rafId = null
        return
      }
      render()
      if (!reducedMotion) rafId = requestAnimationFrame(loop)
    }

    const start = () => {
      if (rafId == null && isVisible && isDocVisible) {
        rafId = requestAnimationFrame(loop)
      }
    }

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => render()) : null
    if (ro) ro.observe(canvas)
    window.addEventListener('resize', render)

    render()
    if (!reducedMotion) start()

    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          isVisible = entries[0]?.isIntersecting ?? true
          if (isVisible) {
            render()
            if (!reducedMotion) start()
          }
        }, { threshold: 0.01 })
      : null
    if (io) io.observe(canvas)

    const onVis = () => {
      isDocVisible = !document.hidden
      if (isDocVisible) {
        render()
        if (!reducedMotion) start()
      }
    }
    document.addEventListener('visibilitychange', onVis)

    return () => {
      renderRef.current = null
      if (rafId != null) cancelAnimationFrame(rafId)
      if (io) io.disconnect()
      if (ro) ro.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('resize', render)
      canvas.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
    }
  }, [])

  const currentTheme = TIME_THEMES.find((x) => x.id === themeId) || TIME_THEMES[0]
  const indicatorIndex = hoverTab !== null ? hoverTab : activeTab
  const activeTier = stats[activeTab]?.tier

  return (
    <section
      id="stripe-dataviz"
      className={`stripe-dataviz-section stripe-theme-${themeId} hds-mode--${currentTheme.mode}`}
    >
      <div className="stripe-dataviz-glow" aria-hidden="true" />

      <div className="stripe-dataviz-head">
        <div>
          <p className="stripe-eyebrow">Global Admission Backbone</p>
          <h2 className="stripe-dataviz-title">
            全维度排位引力与录取流向引擎
          </h2>
          <p className="stripe-dataviz-sub">
            {rank ? <>{subject === 'physics' ? '物理类' : '历史类'} · 第 {formatNumber(rank)} 名</> : '填写有效位次后查看分档。'}
          </p>
        </div>

        <div className="stripe-dataviz-controls">
          <div className="stripe-time-switcher" role="group" aria-label="视图氛围切换">
            {TIME_THEMES.map((item) => {
              const Icon = item.icon
              const active = themeId === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`stripe-time-btn ${active ? 'is-active' : ''}`}
                  onClick={() => setThemeId(item.id)}
                >
                  <Icon size={13} />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </div>
          {activeTier && onJumpToTier && (
            <button
              type="button"
              className="stripe-dataviz-jump-btn"
              onClick={() => onJumpToTier(activeTier)}
            >
              <span>定位「{activeTier}」梯度列表</span>
              <HoverArrow size={0.85} />
            </button>
          )}
        </div>
      </div>

      {/* Interactive Draggable 3D Canvas Stage */}
      <div className="stripe-dataviz-canvas-wrap">
        <canvas
          ref={canvasRef}
          className={`stripe-dataviz-canvas ${isDragging ? 'is-dragging' : ''}`}
          aria-label="可拖拽交互的 3D 录取拓扑地球"
        />
        <div className="stripe-drag-hint">
          <Globe size={13} />
          <span>按住拖拽可自由旋转 3D 拓扑 · 点击下方指标切换形态</span>
        </div>
      </div>

      {/* Stripe 4-Metric Tapered Hairline Indicator Switcher (morphs 3D mode without scrolling away) */}
      <div
        className="stripe-stats-grid"
        style={{ '--active-stat-index': indicatorIndex }}
        onMouseLeave={() => setHoverTab(null)}
      >
        <div className="stripe-stats-indicator stripe-stats-indicator--top" aria-hidden="true" />
        <div className="stripe-stats-indicator stripe-stats-indicator--bottom" aria-hidden="true" />

        {stats.map((st, idx) => {
          const isActive = activeTab === idx
          return (
            <button
              key={st.label}
              type="button"
              className={`stripe-stat-tab ${isActive ? 'is-active' : ''}`}
              onClick={() => setActiveTab(idx)}
              onMouseEnter={() => setHoverTab(idx)}
            >
              <div className="stripe-stat-value">
                <RollingNumber value={st.value} formatter={formatNumber} />
                <span className="stripe-stat-suffix">{st.suffix}</span>
              </div>
              <div className="stripe-stat-label">{st.label}</div>
              <div className="stripe-stat-desc">{st.sub}</div>
            </button>
          )
        })}
      </div>
    </section>
  )
}
