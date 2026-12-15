// 只有数据就绪且位次有效时，数字 0 才代表真实匹配结果。
export function recommendationState(status, rank, grouped) {
  const label = status === 'loading' ? '推荐数据加载中'
    : status === 'error' ? '推荐数据加载失败'
    : !rank ? '请填写有效位次' : ''

  if (label) return { label, total: null, chong: null, wen: null, bao: null }
  const chong = grouped.冲.length
  const wen = grouped.稳.length
  const bao = grouped.保.length
  return { label, total: chong + wen + bao, chong, wen, bao }
}
