// 智能推荐梯队文案的统一口径（Issue #32）。
// 梯度仅是基于历年位次估算的相对低风险参考，不得写成确定性的录取承诺。

export const TIER_SHORT_DESC = {
  冲: '略高于当前排位，属基于历年位次估算的冲刺参考，录取存在不确定性',
  稳: '与预测位次接近，属基于历年位次估算的相对稳妥参考，不保证录取',
  保: '基于历年位次估算的相对低风险，不保证投档或录取'
}

export const TIER_RISK_FACTORS = '选科要求、招生计划变动、专业调剂和年份差异均可能影响录取结果'

export const TIER_RISK_FOOTNOTE = `梯队依据历年位次估算，仅为相对低风险参考，不代表不会滑档。${TIER_RISK_FACTORS}。`

export const TIER_RISK_UNAVAILABLE = '录取数据未就绪，暂不展示梯队说明'
