import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

const VIEWPORT_PADDING = 12
const BUBBLE_GAP = 8

function supportsHover() {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover)').matches
}

/**
 * 轻量说明气泡：默认隐藏。
 * 桌面端支持 hover / focus / click 展示；移动端点击切换展开；
 * 点击外部空白区域或按 Esc 收起；自动限制在视口左右边界内。
 */
export default function InfoTooltip({ label, content, ariaLabel, className = '' }) {
  const [hoverOpen, setHoverOpen] = useState(false)
  const [clickOpen, setClickOpen] = useState(false)
  const [position, setPosition] = useState(null)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const bubbleRef = useRef(null)
  const fromPointerRef = useRef(false)
  const tooltipId = useId()
  const open = hoverOpen || clickOpen

  const closeAll = useCallback(function () {
    setHoverOpen(false)
    setClickOpen(false)
  }, [])

  const updatePosition = useCallback(function () {
    const trigger = triggerRef.current
    const bubble = bubbleRef.current
    if (!trigger || !bubble) return

    const triggerRect = trigger.getBoundingClientRect()
    const bubbleRect = bubble.getBoundingClientRect()
    const width = bubbleRect.width
    const height = bubbleRect.height
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth
    const viewportHeight = document.documentElement.clientHeight || window.innerHeight

    const centeredLeft = triggerRect.left + triggerRect.width / 2 - width / 2
    const maxLeft = Math.max(VIEWPORT_PADDING, viewportWidth - width - VIEWPORT_PADDING)
    const left = Math.min(Math.max(centeredLeft, VIEWPORT_PADDING), maxLeft)

    const stickyNavHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sticky-nav-height')) || 0
    const minTop = stickyNavHeight + VIEWPORT_PADDING

    let top = triggerRect.top - height - BUBBLE_GAP
    if (top < minTop) {
      top = triggerRect.bottom + BUBBLE_GAP
      if (top + height > viewportHeight - VIEWPORT_PADDING) {
        top = Math.max(minTop, viewportHeight - height - VIEWPORT_PADDING)
      }
    }

    setPosition(function (prev) {
      if (prev && Math.abs(prev.left - left) < 0.5 && Math.abs(prev.top - top) < 0.5) return prev
      return { left: left, top: top }
    })
  }, [])

  useLayoutEffect(function () {
    if (!open) return
    updatePosition()
  }, [open, updatePosition])

  useEffect(function () {
    if (!open) return

    function handlePointerDown(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        closeAll()
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        closeAll()
      }
    }

    function handleViewportChange() {
      updatePosition()
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleViewportChange)
    window.addEventListener('scroll', handleViewportChange, true)

    return function () {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleViewportChange)
      window.removeEventListener('scroll', handleViewportChange, true)
    }
  }, [open, closeAll, updatePosition])

  function handlePointerEnter(event) {
    if (event.pointerType === 'mouse' && supportsHover()) setHoverOpen(true)
  }

  function handlePointerLeave(event) {
    if (event.pointerType === 'mouse' && supportsHover()) setHoverOpen(false)
  }

  function handlePointerDown() {
    fromPointerRef.current = true
  }

  function handleFocus() {
    // 触摸/鼠标点击按钮时浏览器会先 focus 再 click，避免抢先打开导致 click 又将其关闭
    if (fromPointerRef.current) {
      fromPointerRef.current = false
      return
    }
    setHoverOpen(true)
  }

  function handleBlur(event) {
    if (rootRef.current && !rootRef.current.contains(event.relatedTarget)) {
      closeAll()
    }
  }

  function handleClick(event) {
    event.stopPropagation()
    fromPointerRef.current = false
    if (clickOpen) {
      closeAll()
    } else {
      setClickOpen(true)
    }
  }

  var triggerLabel = ariaLabel || label || '查看说明'

  return (
    <span ref={rootRef} className={'info-tooltip' + (className ? ' ' + className : '')}>
      <button
        ref={triggerRef}
        type="button"
        className={'info-tooltip-trigger' + (label ? ' has-label' : '')}
        aria-label={triggerLabel}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onClick={handleClick}
      >
        {label && <span className="info-tooltip-label">{label}</span>}
        <span className="info-tooltip-mark" aria-hidden="true">?</span>
      </button>

      {open && (
        <span
          ref={bubbleRef}
          id={tooltipId}
          role="tooltip"
          className="info-tooltip-bubble"
          style={{
            left: position ? position.left : 0,
            top: position ? position.top : 0,
            visibility: position ? 'visible' : 'hidden'
          }}
        >
          {content}
        </span>
      )}
    </span>
  )
}
