// 登录协议 / 隐私政策弹窗（原生 <dialog>）的键盘焦点辅助。
export const DIALOG_FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

// 当前 dialog 内可参与 Tab 顺序的元素。
export function getDialogFocusables(dialog) {
  if (!dialog || typeof dialog.querySelectorAll !== 'function') return []
  return Array.from(dialog.querySelectorAll(DIALOG_FOCUSABLE_SELECTOR)).filter(function (el) {
    if (el.disabled) return false
    if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return false
    if (typeof el.getClientRects === 'function' && el.getClientRects().length === 0) return false
    return true
  })
}

// Tab / Shift+Tab 的循环下标：从首项 Shift+Tab 回到末项，从末项 Tab 回到首项。
export function nextDialogFocusIndex(count, currentIndex, backwards) {
  if (count <= 0) return -1
  if (currentIndex < 0 || currentIndex >= count) return backwards ? count - 1 : 0
  return (currentIndex + (backwards ? -1 : 1) + count) % count
}
