export const HOT_PROVINCES = [
  '北京',
  '上海',
  '江苏',
  '浙江',
  '湖北',
  '四川',
  '陕西',
  '福建',
  '湖南',
  '天津',
  '重庆'
]

export const GD_HOT_CITIES = ['广州', '深圳', '珠海', '佛山', '东莞']

export const NATIONAL_HOT_CITIES = [
  '广州',
  '深圳',
  '珠海',
  '佛山',
  '东莞',
  '北京',
  '上海',
  '杭州',
  '南京',
  '武汉',
  '成都',
  '西安',
  '厦门',
  '长沙',
  '天津',
  '重庆',
  '苏州',
  '合肥',
  '青岛',
  '济南',
  '福州'
]

function sortWithPriority(valuesSet, priorityList) {
  const result = []
  const used = new Set()
  for (const item of priorityList) {
    if (valuesSet.has(item) && !used.has(item)) {
      result.push(item)
      used.add(item)
    }
  }
  const rest = Array.from(valuesSet)
    .filter((item) => !used.has(item))
    .sort((a, b) => a.localeCompare(b, 'zh-CN'))
  return result.concat(rest)
}

/**
 * 从当前科类有效招生记录中动态聚合全国省份与城市选项，并按热点优先 + 拼音排序。
 */
export function buildRegionIndex(records, subject) {
  const provinces = new Set()
  const citiesByProvince = new Map()
  const allCities = new Set()

  if (Array.isArray(records)) {
    for (const item of records) {
      if (!item || item.isCurrentActive === false) continue
      if (subject && item.subject !== subject) continue

      const prov = typeof item.province === 'string' ? item.province.trim() : ''
      const city = typeof item.city === 'string' ? item.city.trim() : ''

      if (prov) {
        provinces.add(prov)
        if (!citiesByProvince.has(prov)) citiesByProvince.set(prov, new Set())
      }
      if (city && city !== '待补充') {
        allCities.add(city)
        if (prov) citiesByProvince.get(prov).add(city)
      }
    }
  }

  const provincePriority = ['广东', ...HOT_PROVINCES]
  const provinceOptions = ['不限', ...sortWithPriority(provinces, provincePriority)]

  function getCityOptions(province) {
    if (!province || province === '不限') {
      return ['不限', ...sortWithPriority(allCities, NATIONAL_HOT_CITIES)]
    }
    const pool = citiesByProvince.get(province) || new Set()
    const priority = province === '广东' ? GD_HOT_CITIES : []
    return ['不限', ...sortWithPriority(pool, priority)]
  }

  return {
    provinceOptions,
    getCityOptions
  }
}
