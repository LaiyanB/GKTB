import { useState, useEffect, useRef, useCallback } from 'react'
import { ArrowLeft, Eye, Lock, Sparkles, X } from 'lucide-react'
import { supabase } from '../supabase'
import StripeGradientCanvas from './StripeGradientCanvas'
import { HoverArrow, useSlidingIndicator } from './StripePrimitives'
import { getDialogFocusables, nextDialogFocusIndex } from '../utils/dialogFocus'

/* ========= 错误信息本地化 ========= */
function localizeError(err) {
  if (!err) return '未知错误，请重试'
  const raw = String(err.message || err || '').trim()
  const lower = raw.toLowerCase()
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('network request failed')) {
    return '网络异常，请检查网络后重试'
  }
  if (lower.includes('timeout') || lower.includes('aborted')) {
    return '请求超时，请稍后重试'
  }
  if (lower.includes('email rate limit') || lower.includes('rate limit exceeded') || lower.includes('over_email_send_rate_limit')) {
    return '发送过于频繁，请稍后再试'
  }
  if (lower.includes('email not confirmed') || lower.includes('email_not_confirmed')) {
    return '邮箱未验证，请先在邮箱中点击验证链接'
  }
  if (lower.includes('otp') && (lower.includes('expired') || lower.includes('invalid'))) {
    return '验证码无效或已过期，请重新获取'
  }
  if (lower.includes('token') && lower.includes('expired')) {
    return '验证码已过期，请重新获取'
  }
  if (lower.includes('invalid login') || lower.includes('invalid credentials')) {
    return '邮箱或密码错误'
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return '该邮箱已注册，请直接登录或使用忘记密码'
  }
  if (lower.includes('email') && lower.includes('invalid')) {
    return '邮箱格式不正确'
  }
  if (lower.includes('password') && (lower.includes('short') || lower.includes('at least'))) {
    return '密码长度不足（至少 6 位）'
  }
  if (lower.includes('signup disabled')) {
    return '注册已关闭，请联系管理员'
  }
  if (lower.includes('user banned') || lower.includes('banned')) {
    return '账号已被封禁，请联系管理员'
  }
  if (lower.includes('recovery') && lower.includes('expired')) {
    return '重置链接已过期，请重新发起'
  }
  if (lower.includes('error sending') && lower.includes('email')) {
    return '邮件发送失败，请稍后重试或联系管理员'
  }
  return raw ? `操作失败：${raw}` : '操作失败，请重试'
}

/* ========= 校验工具 ========= */
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const AGREEMENT_KEY = 'gd-admissions-agreement-accepted-v1'

function isValidEmail(s) { return EMAIL_RE.test(String(s).trim()) }

/* ========= 倒计时 hook ========= */
function useCountdown(initial = 0) {
  const [seconds, setSeconds] = useState(initial)
  const timerRef = useRef(null)
  useEffect(function () {
    if (seconds <= 0) {
      if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null }
      return
    }
    timerRef.current = setInterval(function () {
      setSeconds(function (s) { return s > 0 ? s - 1 : 0 })
    }, 1000)
    return function () { if (timerRef.current) clearInterval(timerRef.current) }
  }, [seconds])
  return { seconds, start: useCallback(function (s) { setSeconds(s) }, []), stop: useCallback(function () { setSeconds(0) }, []) }
}

/* ========= Esc 关闭 hook ========= */
function useEscapeClose(active, onClose) {
  useEffect(function () {
    if (!active) return
    function onKey(e) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return function () { window.removeEventListener('keydown', onKey) }
  }, [active, onClose])
}

/* ========= 协议弹窗焦点管理（原生 dialog.showModal） ========= */
function useAgreementDialogFocus(open, dialogRef, openerRef) {
  useEffect(function () {
    if (!open) return
    const dialog = dialogRef.current
    if (!dialog) return
    const opener = openerRef.current

    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal()
    } else if (!dialog.open) {
      dialog.setAttribute('open', '')
    }

    // 打开后先聚焦弹窗标题（tabIndex=-1），再按 Tab 进入弹窗内的按钮。
    const title = dialog.querySelector('[data-agreement-focus]')
    if (title && typeof title.focus === 'function') title.focus()

    return function () {
      if (dialog.open && typeof dialog.close === 'function') dialog.close()
      if (opener && opener.isConnected !== false && typeof opener.focus === 'function') opener.focus()
    }
  }, [open, dialogRef, openerRef])
}

/* ========= 六格验证码输入 ========= */
function toOtpDigits(value) {
  const chars = String(value || '').replace(/\D/g, '').slice(0, 6).split('')
  while (chars.length < 6) chars.push('')
  return chars
}

function OtpInput({ id, value, onChange, autoFocus = false, hasError = false }) {
  const [digits, setDigits] = useState(function () { return toOtpDigits(value) })
  const inputsRef = useRef([])
  const lastEmittedRef = useRef(String(value || ''))

  // 外部清空（例如重新发送验证码）时同步并聚焦第一格
  useEffect(function () {
    const nextValue = String(value || '')
    if (nextValue === lastEmittedRef.current) return
    setDigits(toOtpDigits(nextValue))
    lastEmittedRef.current = nextValue
    if (!nextValue && inputsRef.current[0]) inputsRef.current[0].focus()
  }, [value])

  // 首次挂载自动聚焦到第一个空格
  useEffect(function () {
    if (!autoFocus) return
    const idx = Math.min(String(value || '').length, 5)
    const el = inputsRef.current[idx] || inputsRef.current[0]
    if (el) requestAnimationFrame(function () { el.focus() })
  }, [])

  function focusAt(index) {
    const el = inputsRef.current[index]
    if (el) { el.focus(); el.select() }
  }

  function emit(next, focusIndex) {
    setDigits(next)
    const code = next.join('')
    lastEmittedRef.current = code
    onChange(code)
    if (typeof focusIndex === 'number') focusAt(focusIndex)
  }

  function handleInput(index, e) {
    const raw = e.target.value.replace(/\D/g, '')
    const next = digits.slice()

    if (!raw) {
      next[index] = ''
      emit(next, index)
      return
    }

    // 系统自动填充或极快输入可能一次带进多位
    if (raw.length > 1) {
      for (let k = 0; k < raw.length && index + k < 6; k++) next[index + k] = raw[k]
      const empty = next.indexOf('')
      emit(next, empty === -1 ? 5 : empty)
      return
    }

    next[index] = raw
    emit(next, index < 5 ? index + 1 : index)
  }

  function handleKeyDown(index, e) {
    if (e.key === 'Backspace') {
      e.preventDefault()
      const next = digits.slice()
      if (next[index]) {
        next[index] = ''
        emit(next, index)
      } else if (index > 0) {
        next[index - 1] = ''
        emit(next, index - 1)
      }
      return
    }
    if (e.key === 'Delete') {
      e.preventDefault()
      const next = digits.slice()
      next[index] = ''
      emit(next, index)
      return
    }
    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault()
      focusAt(index - 1)
      return
    }
    if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault()
      focusAt(index + 1)
      return
    }
    if (e.key === 'Home') { e.preventDefault(); focusAt(0); return }
    if (e.key === 'End') { e.preventDefault(); focusAt(5) }
  }

  function handlePaste(index, e) {
    const text = (e.clipboardData || window.clipboardData).getData('text') || ''
    const raw = text.replace(/\D/g, '').slice(0, 6)
    if (!raw) return
    e.preventDefault()
    const next = digits.slice()
    const start = raw.length === 6 ? 0 : index
    for (let k = 0; k < raw.length && start + k < 6; k++) next[start + k] = raw[k]
    const empty = next.indexOf('')
    emit(next, empty === -1 ? 5 : empty)
  }

  return (
    <div className={hasError ? 'otp-box-row has-error' : 'otp-box-row'} role="group" aria-label="6 位数字验证码">
      {digits.map(function (digit, i) {
        return (
          <input
            key={i}
            ref={function (el) { inputsRef.current[i] = el }}
            id={i === 0 ? id : undefined}
            className="otp-box"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength="1"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            aria-label={'验证码第 ' + (i + 1) + ' 位，共 6 位'}
            aria-invalid={hasError ? 'true' : 'false'}
            value={digit}
            onChange={function (e) { handleInput(i, e) }}
            onKeyDown={function (e) { handleKeyDown(i, e) }}
            onPaste={function (e) { handlePaste(i, e) }}
            onFocus={function (e) { e.target.select() }}
            onClick={function (e) { e.target.select() }}
          />
        )
      })}
    </div>
  )
}

export default function Login({
  onLogin,
  onClose,
  notice = '',
  mode = 'page',
  onEnterGuestPreview,
  loginReason
}) {
  const isModal = mode === 'modal'
  const [tab, setTab] = useState('otp')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [step, setStep] = useState('email')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')

  const [showReset, setShowReset] = useState(false)
  const [resetEmail, setResetEmail] = useState('')
  const [resetMsg, setResetMsg] = useState('')
  const [resetErr, setResetErr] = useState('')
  const [resetLoading, setResetLoading] = useState(false)

  const [showAgreement, setShowAgreement] = useState(false)
  const [agreementType, setAgreementType] = useState('terms')

  const emailCountdown = useCountdown(0)
  const tabsRef = useRef(null)
  const tabIndicatorStyle = useSlidingIndicator(tabsRef, tab)
  const agreementDialogRef = useRef(null)
  const agreementOpenerRef = useRef(null)

  useEscapeClose(showReset, function () { setShowReset(false) })
  useEscapeClose(isModal && !showReset && !showAgreement, function () { if (onClose) onClose() })
  useEscapeClose(!isModal && !showReset && !showAgreement && Boolean(onEnterGuestPreview), function () { onEnterGuestPreview() })
  useAgreementDialogFocus(showAgreement, agreementDialogRef, agreementOpenerRef)

  const firstInputRef = useRef(null)
  useEffect(function () {
    if (firstInputRef.current) firstInputRef.current.focus()
  }, [tab, step])

  // 防止填满 6 位时重复触发验证
  const verifyLockRef = useRef(false)

  async function handleSendOtp(e) {
    e?.preventDefault?.()
    setError(''); setMessage('')
    if (!email || !isValidEmail(email)) {
      setError('请输入有效的邮箱地址'); return
    }
    setLoading(true)
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true },
      })
      if (error) throw error
      setMessage('验证码已发送，请检查邮箱（包含垃圾邮件）')
      setStep('sent')
      emailCountdown.start(60)
    } catch (err) {
      setError(localizeError(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleVerifyOtp(e, codeInput) {
    e?.preventDefault?.()
    const code = typeof codeInput === 'string' ? codeInput : otpCode
    setError('')
    if (!code || code.length < 6) { setError('请输入 6 位验证码'); return }
    if (verifyLockRef.current) return
    verifyLockRef.current = true
    setLoading(true)
    try {
      const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
      if (error) throw error
      onLogin()
    } catch (err) {
      setError(localizeError(err))
    } finally {
      verifyLockRef.current = false
      setLoading(false)
    }
  }

  // 输满 6 位即自动验证，无需再点「验证登录」
  function handleOtpChange(next) {
    const code = String(next || '').replace(/\D/g, '').slice(0, 6)
    setOtpCode(code)
    if (error) setError('')
    if (code.length === 6) handleVerifyOtp(null, code)
  }

  async function handleResendOtp() {
    if (emailCountdown.seconds > 0) return
    setError(''); setMessage(''); setOtpCode('')
    setLoading(true)
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email, options: { shouldCreateUser: true },
      })
      if (error) throw error
      setMessage('验证码已重新发送')
      emailCountdown.start(60)
    } catch (err) {
      setError(localizeError(err))
    } finally {
      setLoading(false)
    }
  }

  async function handlePasswordLogin(e) {
    e?.preventDefault?.()
    setError('')
    if (!email || !isValidEmail(email)) {
      setError('请输入有效的邮箱地址'); return
    }
    if (!password) { setError('请输入密码'); return }
    setLoading(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      onLogin()
    } catch (err) {
      setError(localizeError(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleResetPassword(e) {
    e?.preventDefault?.()
    setResetErr(''); setResetMsg('')
    if (!resetEmail || !isValidEmail(resetEmail)) {
      setResetErr('请输入有效的邮箱地址'); return
    }
    setResetLoading(true)
    try {
      const redirectTo = window.location.origin + window.location.pathname
      const { error } = await supabase.auth.resetPasswordForEmail(resetEmail, { redirectTo })
      if (error) throw error
      setResetMsg('重置链接已发送，请检查邮箱（包含垃圾邮件）')
    } catch (err) {
      setResetErr(localizeError(err))
    } finally {
      setResetLoading(false)
    }
  }

  function openReset() {
    setShowReset(true)
    setResetEmail(email || '')
    setResetErr(''); setResetMsg('')
  }

  function closeReset() {
    setShowReset(false)
    if (resetMsg) setPassword('')
  }

  function openAgreement(type, trigger) {
    agreementOpenerRef.current = trigger || null
    setAgreementType(type)
    setShowAgreement(true)
  }

  function acceptAgreement() {
    try { localStorage.setItem(AGREEMENT_KEY, '1') } catch (e) {}
    setShowAgreement(false)
  }

  function handleAgreementKeyDown(e) {
    if (e.key === 'Escape') { e.preventDefault(); setShowAgreement(false); return }
    if (e.key !== 'Tab') return
    const focusables = getDialogFocusables(e.currentTarget)
    if (focusables.length === 0) { e.preventDefault(); return }
    const currentIndex = focusables.indexOf(document.activeElement)
    const nextIndex = nextDialogFocusIndex(focusables.length, currentIndex, e.shiftKey)
    e.preventDefault()
    focusables[nextIndex].focus()
  }

  function resetOtp() {
    setStep('email'); setOtpCode('')
    setError(''); setMessage('')
    emailCountdown.stop()
  }

  function switchTab(next) {
    setTab(next); resetOtp()
  }

  const emailHint = email && !isValidEmail(email) ? '邮箱格式不正确' : ''
  const errorId = 'login-error-region'

  const cardContent = (
    <section
      className={isModal ? 'login-card login-card--modal' : 'login-card'}
      onClick={isModal ? function (e) { e.stopPropagation() } : undefined}
      role={isModal ? 'dialog' : undefined}
      aria-modal={isModal ? 'true' : undefined}
      aria-labelledby="login-modal-title"
    >
      {isModal && onClose && (
        <button
          type="button"
          className="login-modal-close"
          onClick={onClose}
          aria-label="关闭登录弹窗"
          title="关闭 (Esc)"
        >
          <X size={16} />
        </button>
      )}

      {notice && (
        <div className="login-context-notice" role="status">
          <Sparkles size={15} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      <div className="login-brand-row">
        <div className="seal">粤</div>
        <div>
          <p className="eyebrow">Guangdong Admissions Engine</p>
          <h1 id="login-modal-title">{isModal ? '登录 / 同步志愿表' : '广东省高考志愿填报指南'}</h1>
        </div>
      </div>
      <p className="login-copy">
        {isModal
          ? '登录后免费解锁完整 45 志愿表、梯度风险体检与导出功能，已选志愿将自动保留。'
          : '面向广东考生与家长的智能排位推演、风险分层和志愿草案工作台。'}
      </p>

      {!isModal && loginReason && (
        <div className="login-context-banner" role="status">
          <div className="login-context-head">
            <Lock size={14} aria-hidden="true" />
            <strong>继续「{loginReason.label}」请先登录</strong>
          </div>
          {loginReason.detail && <p className="login-context-detail">{loginReason.detail}</p>}
          {onEnterGuestPreview && (
            <button
              type="button"
              className="login-context-back"
              onClick={onEnterGuestPreview}
            >
              <ArrowLeft size={13} />
              <span>返回只读模拟志愿示例</span>
            </button>
          )}
        </div>
      )}

        {/* Stripe Sliding-Indicator Tabs */}
        <div className="login-tabs" role="tablist" ref={tabsRef}>
          <div className="login-tabs-indicator" style={tabIndicatorStyle} aria-hidden="true" />
          <button
            type="button"
            role="tab"
            data-active={tab === 'otp' ? 'true' : 'false'}
            aria-selected={tab === 'otp'}
            className={tab === 'otp' ? 'login-tab active' : 'login-tab'}
            onClick={function () { switchTab('otp') }}
          >邮箱登录</button>
          <button
            type="button"
            role="tab"
            data-active={tab === 'password' ? 'true' : 'false'}
            aria-selected={tab === 'password'}
            className={tab === 'password' ? 'login-tab active' : 'login-tab'}
            onClick={function () { switchTab('password') }}
          >密码登录</button>
        </div>

        <div id={errorId} aria-live="polite" className="sr-only">
          {error || message}
        </div>

        {tab === 'password' ? (
          <form onSubmit={handlePasswordLogin} noValidate className="login-form-pane">
            <label htmlFor="login-email">邮箱</label>
            <input id="login-email" ref={tab === 'password' ? firstInputRef : null}
              type="email" placeholder="name@example.com" value={email}
              onChange={function (e) { setEmail(e.target.value); if (error) setError('') }}
              aria-invalid={!!emailHint || (error && /邮箱/.test(error))}
              aria-describedby={emailHint ? 'email-hint' : undefined}
              onInvalid={function (e) { e.preventDefault(); setError('请输入有效的邮箱地址') }} required />
            {emailHint && <p id="email-hint" className="login-hint warn">{emailHint}</p>}

            <label htmlFor="login-password">密码</label>
            <input id="login-password" type="password" placeholder="请输入密码（至少 6 位）" value={password}
              onChange={function (e) { setPassword(e.target.value); if (error) setError('') }}
              onInvalid={function (e) { e.preventDefault(); setError('请输入密码') }} required />

            {error && <p className="login-error" role="alert">{error}</p>}

            <button type="submit" disabled={loading} className="login-submit-btn stripe-cta-primary">
              {loading ? <><span className="spinner" aria-hidden="true" /> 登录中…</> : <><span>立即登录</span><HoverArrow /></>}
            </button>

            <p className="login-hint">
              <button type="button" className="link-btn" onClick={openReset}>忘记密码？</button>
              <span className="dot">·</span>
              首次使用？通过「邮箱登录」自动创建账号
            </p>
          </form>
        ) : step === 'email' ? (
          <form onSubmit={handleSendOtp} noValidate className="login-form-pane">
            <label htmlFor="login-otp-email">邮箱</label>
            <input id="login-otp-email" ref={firstInputRef} type="email" placeholder="name@example.com" value={email}
              onChange={function (e) { setEmail(e.target.value); if (error) setError('') }}
              aria-invalid={!!emailHint || (error && /邮箱/.test(error))}
              aria-describedby={emailHint ? 'otp-email-hint' : undefined}
              onInvalid={function (e) { e.preventDefault(); setError('请输入有效的邮箱地址') }} required />
            {emailHint && <p id="otp-email-hint" className="login-hint warn">{emailHint}</p>}

            {error && <p className="login-error" role="alert">{error}</p>}

            <button type="submit" disabled={loading || emailCountdown.seconds > 0} className="login-submit-btn stripe-cta-primary">
              {loading
                ? <><span className="spinner" aria-hidden="true" /> 发送中…</>
                : emailCountdown.seconds > 0
                  ? <>{emailCountdown.seconds} 秒后可重新发送</>
                  : <><span>获取验证码</span><HoverArrow /></>}
            </button>
            <p className="login-hint">验证码将发送到您的邮箱（未注册将自动创建账号）</p>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} noValidate className="login-form-pane">
            {message && <p className="login-success">{message}</p>}
            <p className="login-sent-text">验证码已发送至 <strong>{email}</strong></p>

            <label htmlFor="otp-code">验证码</label>
            <OtpInput id="otp-code" value={otpCode} onChange={handleOtpChange} hasError={!!error} autoFocus />

            {error && <p className="login-error" role="alert">{error}</p>}

            <button type="submit" disabled={loading || otpCode.length !== 6} className="login-submit-btn stripe-cta-primary">
              {loading ? <><span className="spinner" aria-hidden="true" /> 验证中…</> : <><span>验证登录</span><HoverArrow /></>}
            </button>

            <p className="login-hint">
              未收到？
              <button type="button" className="link-btn" onClick={resetOtp}>更换邮箱</button>
              <span className="dot">·</span>
              {emailCountdown.seconds > 0
                ? <span className="countdown">{emailCountdown.seconds} 秒后可重新发送</span>
                : <button type="button" className="link-btn" onClick={handleResendOtp} disabled={loading}>重新发送</button>}
            </p>
          </form>
        )}

        {!isModal && onEnterGuestPreview && (
          <>
            <div className="login-divider">
              <span>或先免账号体验</span>
            </div>

            <button
              type="button"
              className="login-demo-btn stripe-cta-secondary"
              onClick={onEnterGuestPreview}
            >
              <Eye size={15} aria-hidden="true" />
              <span>{loginReason ? '返回只读模拟志愿示例' : '免账号预览模拟志愿示例（只读）'}</span>
              <HoverArrow />
            </button>
            <p className="login-guest-note">
              含 2021–2024 年广东历史投档、选科、学费与冲稳保口径 · 非官方参考，需保存、收藏或同步时再登录（按 Esc 也可进入）
            </p>
          </>
        )}

        <p className="login-agreement">
          登录即代表您已阅读并同意
          <button type="button" className="link-btn" onClick={function (e) { openAgreement('terms', e.currentTarget) }}>《用户协议》</button>
          和
          <button type="button" className="link-btn" onClick={function (e) { openAgreement('privacy', e.currentTarget) }}>《隐私政策》</button>
        </p>
      </section>
  )

  return (
    <>
      {isModal ? (
        <div className="login-modal-backdrop" onClick={function () { if (!showReset && !showAgreement && onClose) onClose() }}>
          {cardContent}
        </div>
      ) : (
        <main className="login-page">
          {/* Stripe Flowing WebGL Mesh Gradient Background */}
          <div className="login-mesh-bg" aria-hidden="true">
            <StripeGradientCanvas variant="login" />
          </div>
          <div className="login-grid-lines" aria-hidden="true">
            <span /><span /><span /><span />
          </div>
          {cardContent}
        </main>
      )}

      {showReset && (
        <div className="modal-backdrop" onClick={closeReset}>
          <div className="modal" onClick={function (e) { e.stopPropagation() }} role="dialog" aria-modal="true" aria-labelledby="reset-title">
            <h3 id="reset-title">找回密码</h3>
            <p className="modal-hint">输入注册邮箱，我们将发送重置链接给您</p>
            {resetErr && <p className="login-error" role="alert">{resetErr}</p>}
            {resetMsg && (
              <>
                <p className="login-success">{resetMsg}</p>
                <p className="modal-hint" style={{ marginTop: 8 }}>请到邮箱中点击链接重置密码，然后回到登录页用新密码登录。</p>
              </>
            )}
            <form onSubmit={handleResetPassword} noValidate>
              <label htmlFor="reset-email">邮箱</label>
              <input id="reset-email" type="email" placeholder="请输入注册时使用的邮箱" value={resetEmail}
                onChange={function (e) { setResetEmail(e.target.value); if (resetErr) setResetErr('') }}
                onInvalid={function (e) { e.preventDefault(); setResetErr('请输入有效的邮箱地址') }} required autoFocus={!resetMsg} />
              <div className="modal-actions">
                {resetMsg ? (
                  <button type="button" className="stripe-cta-primary" onClick={closeReset}><span>返回登录</span><HoverArrow /></button>
                ) : (
                  <>
                    <button type="button" className="stripe-cta-secondary" onClick={closeReset}>取消</button>
                    <button type="submit" disabled={resetLoading} className="stripe-cta-primary">
                      {resetLoading ? <><span className="spinner" aria-hidden="true" /> 发送中…</> : <><span>发送重置链接</span><HoverArrow /></>}
                    </button>
                  </>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {showAgreement && (
        <dialog
          ref={agreementDialogRef}
          className="modal modal-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="agreement-title"
          aria-describedby="agreement-body"
          onCancel={function (e) { e.preventDefault(); setShowAgreement(false) }}
          onClick={function (e) { if (e.target === e.currentTarget) setShowAgreement(false) }}
          onKeyDown={handleAgreementKeyDown}
        >
          <h3 id="agreement-title" tabIndex={-1} data-agreement-focus="true">{agreementType === 'terms' ? '用户协议' : '隐私政策'}</h3>
          <div id="agreement-body" className="modal-body">
            {agreementType === 'terms' ? (
              <>
                <p>欢迎使用「广东省高考志愿填报指南」（以下简称"本服务"）。使用本服务即表示您同意以下条款：</p>
                <p><strong>1. 服务内容</strong>：本服务基于历年录取数据提供志愿筛选与风险评估参考，结果仅供参考，不构成任何录取承诺。</p>
                <p><strong>2. 数据来源</strong>：所有数据均来自广东省教育考试院公开资料及院校招生章程，数据可能存在滞后，请以官方公告为准。</p>
                <p><strong>3. 用户行为</strong>：您应妥善保管账号与密码，因密码泄露导致的损失由您自行承担。</p>
                <p><strong>4. 免责声明</strong>：本服务对因使用本工具产生的任何报考决策后果不承担责任。</p>
              </>
            ) : (
              <>
                <p>我们非常重视您的隐私。本协议说明我们如何收集、使用和保护您的个人信息：</p>
                <p><strong>1. 收集信息</strong>：仅在注册时收集您提供的邮箱，用于身份验证和收藏同步。</p>
                <p><strong>2. 使用方式</strong>：所收集信息仅用于为您提供志愿填报相关服务，不会用于商业广告或转售给第三方。</p>
                <p><strong>3. 数据存储</strong>：账号与收藏数据存储于 Supabase 云服务（境外服务器），采用业界标准的加密传输与访问控制。</p>
                <p><strong>4. 您的权利</strong>：您可随时通过注销账号要求删除所有个人数据。</p>
              </>
            )}
          </div>
          <div className="modal-actions">
            <button type="button" className="stripe-cta-secondary" onClick={function () { setShowAgreement(false) }}>关闭</button>
            <button type="button" className="stripe-cta-primary" onClick={acceptAgreement}><span>我已阅读并同意</span><HoverArrow /></button>
          </div>
        </dialog>
      )}
    </>
  )
}
