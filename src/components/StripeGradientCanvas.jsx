import { memo, useEffect, useRef } from 'react'

/**
 * Stripe Flowing WebGL Mesh Gradient Canvas
 * Inspired by stripe.com's WebGL hero wave (`single-wave__canvas`):
 * - Uses a lightweight GLSL 3D Simplex-like flowing wave shader with Stripe stops
 * - preserveDrawingBuffer: true prevents black frames during React state re-renders
 * - Immediate redraw on resize + automatic 2D Canvas fallback if WebGL is unavailable
 * - Production performance guards:
 *   1. Capped DPR (<= 1.5) & reduced render scale
 *   2. IntersectionObserver pauses animation offscreen
 *   3. visibilitychange pauses when tab is backgrounded
 *   4. prefers-reduced-motion renders a crisp static frame
 */

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform vec2 u_mouse;
uniform float u_variant;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2(uv.x * aspect * 0.72, uv.y * 0.9);
  float t = u_time * 0.16;

  vec2 mOffset = (u_mouse - 0.5) * 0.14;
  float n1 = snoise(vec3(p * 1.15 + mOffset, t));
  float n2 = snoise(vec3(p * 1.8 - vec2(t * 0.65, -t * 0.45), t * 0.8 + 4.2));
  float n3 = snoise(vec3(p * 0.9 + vec2(n1 * 0.35, n2 * 0.35), t * 0.5 + 9.1));

  vec3 cIndigo  = vec3(0.325, 0.227, 0.992);
  vec3 cMagenta = vec3(0.957, 0.294, 0.800);
  vec3 cCoral   = vec3(0.980, 0.435, 0.282);
  vec3 cCyan    = vec3(0.055, 0.765, 0.945);
  vec3 cAmber   = vec3(1.000, 0.745, 0.320);

  float waveA = smoothstep(-0.45, 0.65, n1 * 0.65 + (uv.x - uv.y * 0.45) * 0.7);
  float waveB = smoothstep(-0.35, 0.75, n2 * 0.75 + (1.0 - uv.x) * 0.55);

  vec3 col = mix(cIndigo, cCyan, waveB * 0.62);
  col = mix(col, cMagenta, waveA * 0.72);
  col = mix(col, cCoral, smoothstep(0.15, 0.85, n3 + uv.x * 0.65 - 0.1) * 0.72);
  col = mix(col, cAmber, smoothstep(0.45, 0.95, n2 + uv.x * 0.5 + (1.0 - uv.y) * 0.35) * 0.48);

  float ribbon = exp(-pow((uv.y - 0.52 + 0.18 * sin(uv.x * 3.2 + t * 2.2) + n1 * 0.14) * 3.8, 2.0));
  col += vec3(0.14, 0.08, 0.18) * ribbon;

  if (u_variant > 0.5) {
    float leftMask = smoothstep(0.02, 0.78, uv.x + n1 * 0.14);
    vec3 lightBase = vec3(0.972, 0.980, 0.996);
    col = mix(lightBase, col, 0.24 + leftMask * 0.76);
  }

  gl_FragColor = vec4(col, 1.0);
}
`

function compileShader(gl, type, source) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

const StripeGradientCanvas = memo(function StripeGradientCanvas({ variant = 'hero', className = '' }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let isVisible = true
    let isDocVisible = !document.hidden
    let rafId = null
    let startTime = performance.now()
    let mouseTarget = { x: 0.55, y: 0.45 }
    let mouseCurrent = { x: 0.55, y: 0.45 }
    let drawNow = () => {}

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: true
    })

    let cleanup = () => {}

    const onPointerMove = (e) => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const nx = (e.clientX - rect.left) / rect.width
      const ny = 1 - (e.clientY - rect.top) / rect.height
      mouseTarget.x = Math.max(0, Math.min(1, nx))
      mouseTarget.y = Math.max(0, Math.min(1, ny))
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width < 10 || rect.height < 10) return
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      const scale = dpr * 0.75
      const w = Math.max(120, Math.round(rect.width * scale))
      const h = Math.max(80, Math.round(rect.height * scale))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
        drawNow(performance.now())
      }
    }

    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC)
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC)
      const prog = gl.createProgram()
      if (vs && fs && prog) {
        gl.attachShader(prog, vs)
        gl.attachShader(prog, fs)
        gl.linkProgram(prog)
      }

      if (prog && gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.useProgram(prog)
        const buf = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buf)
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
          gl.STATIC_DRAW
        )
        const posLoc = gl.getAttribLocation(prog, 'a_pos')
        gl.enableVertexAttribArray(posLoc)
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

        const uTime = gl.getUniformLocation(prog, 'u_time')
        const uRes = gl.getUniformLocation(prog, 'u_res')
        const uMouse = gl.getUniformLocation(prog, 'u_mouse')
        const uVariant = gl.getUniformLocation(prog, 'u_variant')

        drawNow = (now) => {
          if (gl.isContextLost()) return
          const elapsed = (now - startTime) * 0.001
          mouseCurrent.x += (mouseTarget.x - mouseCurrent.x) * 0.06
          mouseCurrent.y += (mouseTarget.y - mouseCurrent.y) * 0.06

          gl.viewport(0, 0, canvas.width, canvas.height)
          gl.uniform1f(uTime, elapsed)
          gl.uniform2f(uRes, canvas.width, canvas.height)
          gl.uniform2f(uMouse, mouseCurrent.x, mouseCurrent.y)
          gl.uniform1f(uVariant, variant === 'hero' ? 1.0 : 0.0)
          gl.drawArrays(gl.TRIANGLES, 0, 6)
        }

        const loop = (now) => {
          if (!isVisible || !isDocVisible) {
            rafId = null
            return
          }
          drawNow(now)
          if (!reducedMotion) {
            rafId = requestAnimationFrame(loop)
          }
        }

        const startLoop = () => {
          if (rafId == null && isVisible && isDocVisible) {
            rafId = requestAnimationFrame(loop)
          }
        }

        resize()
        drawNow(performance.now())
        if (!reducedMotion) startLoop()

        const io = typeof IntersectionObserver !== 'undefined'
          ? new IntersectionObserver((entries) => {
              isVisible = entries[0]?.isIntersecting ?? true
              if (isVisible) {
                drawNow(performance.now())
                if (!reducedMotion) startLoop()
              }
            }, { threshold: 0.01 })
          : null
        if (io) io.observe(canvas)

        const onVis = () => {
          isDocVisible = !document.hidden
          if (isDocVisible) {
            drawNow(performance.now())
            if (!reducedMotion) startLoop()
          }
        }
        document.addEventListener('visibilitychange', onVis)

        cleanup = () => {
          if (rafId != null) cancelAnimationFrame(rafId)
          if (io) io.disconnect()
          document.removeEventListener('visibilitychange', onVis)
          gl.deleteBuffer(buf)
          gl.deleteProgram(prog)
          if (vs) gl.deleteShader(vs)
          if (fs) gl.deleteShader(fs)
        }
      }
    } else {
      const ctx = canvas.getContext('2d')
      if (ctx) {
        drawNow = (now) => {
          const t = (now - startTime) * 0.0004
          const w = canvas.width
          const h = canvas.height
          const grad = ctx.createLinearGradient(0, 0, w, h)
          grad.addColorStop(0, variant === 'hero' ? '#f7faff' : '#533afd')
          grad.addColorStop(0.45, '#7c5cff')
          grad.addColorStop(0.75, '#f44bcc')
          grad.addColorStop(1, '#ff914d')
          ctx.fillStyle = grad
          ctx.fillRect(0, 0, w, h)

          ctx.globalCompositeOperation = 'screen'
          const rad = ctx.createRadialGradient(
            w * (0.68 + Math.sin(t) * 0.1),
            h * (0.35 + Math.cos(t * 0.8) * 0.12),
            10,
            w * 0.65,
            h * 0.4,
            w * 0.65
          )
          rad.addColorStop(0, 'rgba(14, 195, 241, 0.55)')
          rad.addColorStop(1, 'rgba(14, 195, 241, 0)')
          ctx.fillStyle = rad
          ctx.fillRect(0, 0, w, h)
          ctx.globalCompositeOperation = 'source-over'
        }
        resize()
        drawNow(performance.now())
        const loop2d = (now) => {
          if (!isVisible || !isDocVisible) { rafId = null; return }
          drawNow(now)
          if (!reducedMotion) rafId = requestAnimationFrame(loop2d)
        }
        if (!reducedMotion) rafId = requestAnimationFrame(loop2d)
        cleanup = () => { if (rafId != null) cancelAnimationFrame(rafId) }
      }
    }

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    if (ro) ro.observe(canvas)
    window.addEventListener('resize', resize)

    return () => {
      cleanup()
      if (ro) ro.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointerMove)
    }
  }, [variant])

  return (
    <canvas
      ref={canvasRef}
      className={`stripe-gradient-canvas ${className}`}
      aria-hidden="true"
    />
  )
})

export default StripeGradientCanvas
