export const SIGN_OUT_CONFIRM_MESSAGE =
  '当前有未同步或正在保存的志愿改动，退出登录后这些改动可能丢失。确定仍要退出登录吗？'

// 与 App 的 unsaved 判定一致：考生信息未保存、志愿正在保存/失败，或访客志愿尚未落库。
export function needsSignOutConfirm({ candidateStatus, status, favoritesCount = 0 } = {}) {
  return candidateStatus === 'unsaved' ||
    status === 'saving' ||
    status === 'failed' ||
    (status === 'guest' && favoritesCount > 0)
}

export function confirmSignOut(state, confirm) {
  if (!needsSignOutConfirm(state)) return true
  return typeof confirm === 'function' ? confirm(SIGN_OUT_CONFIRM_MESSAGE) === true : false
}
