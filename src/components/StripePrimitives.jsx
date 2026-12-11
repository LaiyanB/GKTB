import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * Stripe signature HoverArrow micro-interaction (.hds-icon-hover-arrow)
 * Exact geometry observed on stripe.com:
 * 5x8 outer box, 12x9 clipPath reveal window, shaft hidden at x=-10,
 * sliding +6px right on parent hover to morph `>` into `->`.
 */
export function HoverArrow({ className = '', size = 1 }) {
  const clipIdRef = useRef(`stripe-arrow-clip-${Math.random().toString(36).slice(2, 9)}`)
  const width = Math.round(6 * size)
  const height = Math.round(9 * size)

  return (
    <span className={`stripe-hover-arrow-wrap ${className}`} aria-hidden="true">
      <svg
        className="stripe-hover-arrow"
        width={width}
        height={height}
        viewBox="0 0.5 6 8"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <clipPath id={clipIdRef.current}>
            <rect x="0" y="0" width="13" height="9" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipIdRef.current})`}>
          <g className="stripe-arrow-group">
            <rect
              className="stripe-arrow-shaft"
              x="-10"
              y="3.375"
              width="13"
              height="1.75"
              rx="0.875"
              fill="currentColor"
            />
            <path
              d="M4.84766 3.63379L5.45898 4.25L4.84766 4.86621L1.24219 8.49902L0 7.2666L2.99316 4.24902L0 1.23242L1.24219 0L4.84766 3.63379Z"
              fill="currentColor"
            />
          </g>
        </g>
      </svg>
    </span>
  )
}

/**
 * Stripe dual-stroke morphing chevron for navigation triggers
 * Rotates smoothly when expanded without layout shift.
 */
export function MorphChevron({ open = false, className = '' }) {
  return (
    <svg
      className={`stripe-morph-chevron ${open ? 'is-open' : ''} ${className}`}
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        className="stripe-chevron-left"
        d="M4.25 6.25L8 10"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        className="stripe-chevron-right"
        d="M11.75 6.25L8 10"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * Stripe Hero Odometer / Rolling Tabular Number
 * Smoothly rolls individual digits vertically when numeric values update.
 */
export function RollingNumber({ value, formatter, className = '' }) {
  const formatted = formatter ? formatter(value) : String(value ?? '')
  const prevRef = useRef(formatted)
  const [animating, setAnimating] = useState(false)
  const [prevFormatted, setPrevFormatted] = useState(formatted)
  const [direction, setDirection] = useState('up')

  useEffect(() => {
    if (prevRef.current === formatted) return
    const prevNum = parseFloat(String(prevRef.current).replace(/[^\d.-]/g, ''))
    const nextNum = parseFloat(String(formatted).replace(/[^\d.-]/g, ''))
    setDirection(!isNaN(prevNum) && !isNaN(nextNum) && nextNum < prevNum ? 'down' : 'up')
    setPrevFormatted(prevRef.current)
    setAnimating(true)
    const t = setTimeout(() => {
      setAnimating(false)
      prevRef.current = formatted
    }, 340)
    return () => clearTimeout(t)
  }, [formatted])

  const chars = formatted.split('')
  const prevChars = prevFormatted.split('')

  return (
    <span className={`stripe-odometer tabular-nums ${className}`} aria-label={formatted}>
      {chars.map((ch, idx) => {
        const oldCh = prevChars[idx]
        const changed = animating && oldCh !== ch
        return (
          <span key={idx} className="stripe-odometer-slot">
            <span className="stripe-odometer-sizer">{ch}</span>
            {changed ? (
              <>
                <span className={`stripe-odometer-out stripe-odometer-out--${direction}`} aria-hidden="true">
                  {oldCh ?? ''}
                </span>
                <span className={`stripe-odometer-in stripe-odometer-in--${direction}`} aria-hidden="true">
                  {ch}
                </span>
              </>
            ) : (
              <span className="stripe-odometer-static" aria-hidden="true">{ch}</span>
            )}
          </span>
        )
      })}
    </span>
  )
}

/**
 * Sliding Indicator Hook — measures active child button rect
 * so Stripe pill/underline tabs glide smoothly via transform.
 */
export function useSlidingIndicator(containerRef, activeKey, deps = []) {
  const [style, setStyle] = useState({ opacity: 0, transform: 'translateX(0px)', width: '0px' })

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const activeEl = container.querySelector('[data-active="true"]')
    if (!activeEl) {
      setStyle((prev) => ({ ...prev, opacity: 0 }))
      return
    }
    const update = () => {
      const cRect = container.getBoundingClientRect()
      const aRect = activeEl.getBoundingClientRect()
      const left = aRect.left - cRect.left + container.scrollLeft
      setStyle({
        opacity: 1,
        width: `${aRect.width}px`,
        transform: `translateX(${left}px)`
      })
    }
    update()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    if (ro) {
      ro.observe(container)
      ro.observe(activeEl)
    }
    window.addEventListener('resize', update)
    return () => {
      if (ro) ro.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [containerRef, activeKey, ...deps])

  return style
}
