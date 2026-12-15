export const GUANGDONG_PROVINCE = '广东'

export const PEARL_RIVER_DELTA_CITIES = ['广州', '深圳', '珠海', '佛山', '东莞', '中山', '惠州', '江门', '肇庆']
export const GUANGDONG_EAST_CITIES = ['汕头', '潮州', '揭阳', '汕尾']
export const GUANGDONG_WEST_CITIES = ['湛江', '茂名', '阳江', '云浮']
export const GUANGDONG_NORTH_CITIES = ['韶关', '河源', '梅州', '清远']
export const GUANGDONG_OUTLYING_CITIES = [
  ...GUANGDONG_EAST_CITIES,
  ...GUANGDONG_WEST_CITIES,
  ...GUANGDONG_NORTH_CITIES
]

const GUANGDONG_CITY_ORDER = [...PEARL_RIVER_DELTA_CITIES, ...GUANGDONG_OUTLYING_CITIES]

export const GUANGDONG_REGION_BY_CITY = Object.fromEntries(
  [
    ['珠三角', PEARL_RIVER_DELTA_CITIES],
    ['粤东', GUANGDONG_EAST_CITIES],
    ['粤西', GUANGDONG_WEST_CITIES],
    ['粤北', GUANGDONG_NORTH_CITIES]
  ].flatMap(([region, cities]) => cities.map((city) => [city, region]))
)

const UNKNOWN_CITY = new Set(['', '待补充', '待定'])

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function cityOrder(name) {
  const index = GUANGDONG_CITY_ORDER.indexOf(name)
  return index === -1 ? Number.MAX_SAFE_INTEGER : index
}

/**
 * 从院校及校区录取数据动态聚合「省 → 市」选项与覆盖范围。
 * 只统计当前科类的有效（isCurrentActive !== false）记录；city / campus 已由
 * admissionUnits 的校区规则解析为真实就读城市，因此异地校区也会归到其所在城市。
 */
export function buildCityFilterIndex(records, options = {}) {
  const subject = options.subject || ''
  const provinceMap = new Map()
  let totalRecords = 0

  for (const record of records || []) {
    if (!record || record.isCurrentActive === false) continue
    if (subject && record.subject !== subject) continue

    const province = text(record.province)
    const city = text(record.city)
    if (!province || UNKNOWN_CITY.has(city)) continue

    if (!provinceMap.has(province)) {
      provinceMap.set(province, { name: province, recordCount: 0, schools: new Set(), cities: new Map() })
    }
    const provinceEntry = provinceMap.get(province)
    if (!provinceEntry.cities.has(city)) {
      provinceEntry.cities.set(city, { name: city, recordCount: 0, schools: new Set(), campuses: new Set() })
    }
    const cityEntry = provinceEntry.cities.get(city)
    const school = text(record.displaySchool || record.school)
    const campus = text(record.campus)

    provinceEntry.recordCount += 1
    cityEntry.recordCount += 1
    totalRecords += 1
    if (school) {
      provinceEntry.schools.add(school)
      cityEntry.schools.add(school)
    }
    if (campus) cityEntry.campuses.add(campus)
  }

  const provinces = [...provinceMap.values()].map((provinceEntry) => {
    const cities = [...provinceEntry.cities.values()]
      .map((cityEntry) => ({
        name: cityEntry.name,
        recordCount: cityEntry.recordCount,
        schoolCount: cityEntry.schools.size,
        schools: [...cityEntry.schools].sort((a, b) => a.localeCompare(b, 'zh-CN')),
        campuses: [...cityEntry.campuses].sort((a, b) => a.localeCompare(b, 'zh-CN')),
        campusCount: cityEntry.campuses.size,
        region: GUANGDONG_REGION_BY_CITY[cityEntry.name] || ''
      }))
      .sort((a, b) => {
        if (provinceEntry.name === GUANGDONG_PROVINCE) {
          return cityOrder(a.name) - cityOrder(b.name) || a.name.localeCompare(b.name, 'zh-CN')
        }
        return b.schoolCount - a.schoolCount || a.name.localeCompare(b.name, 'zh-CN')
      })

    return {
      name: provinceEntry.name,
      recordCount: provinceEntry.recordCount,
      schoolCount: provinceEntry.schools.size,
      schools: [...provinceEntry.schools].sort((a, b) => a.localeCompare(b, 'zh-CN')),
      cities
    }
  })

  provinces.sort((a, b) => {
    const aTop = a.name === GUANGDONG_PROVINCE ? 0 : 1
    const bTop = b.name === GUANGDONG_PROVINCE ? 0 : 1
    return aTop - bTop || b.schoolCount - a.schoolCount || a.name.localeCompare(b.name, 'zh-CN')
  })

  return {
    provinces,
    provinceCount: provinces.length,
    totalCities: provinces.reduce((count, province) => count + province.cities.length, 0),
    totalSchools: new Set(provinces.flatMap((province) => province.schools)).size,
    totalRecords
  }
}

/** 广东省内 / 珠三角 / 粤东西北 快捷多选组（仅包含数据中实际有覆盖的城市）。 */
export function getCityPresetGroups(index) {
  const guangdong = (index?.provinces || []).find((province) => province.name === GUANGDONG_PROVINCE)
  const cityNames = new Set((guangdong?.cities || []).map((city) => city.name))
  if (!cityNames.size) return []

  const groups = [
    { id: 'guangdong', label: '广东省内', cities: guangdong.cities.map((city) => city.name) },
    { id: 'prd', label: '珠三角', cities: PEARL_RIVER_DELTA_CITIES.filter((city) => cityNames.has(city)) },
    { id: 'outlying', label: '粤东西北', cities: GUANGDONG_OUTLYING_CITIES.filter((city) => cityNames.has(city)) }
  ]
  return groups.filter((group) => group.cities.length > 0)
}

/** 按城市名 / 校区名 / 院校名搜索省份与城市选项。 */
export function searchCityFilterIndex(index, query) {
  const keyword = String(query || '').trim().toLowerCase()
  const provinces = index?.provinces || []
  if (!keyword) return provinces
  return provinces
    .map((province) => {
      const provinceHit = province.name.toLowerCase().includes(keyword)
      const cities = provinceHit
        ? province.cities
        : province.cities.filter((city) =>
            city.name.toLowerCase().includes(keyword) ||
            (city.campuses || []).some((campus) => campus.toLowerCase().includes(keyword)) ||
            (city.schools || []).some((school) => school.toLowerCase().includes(keyword)))
      return { ...province, cities }
    })
    .filter((province) => province.cities.length > 0)
}

/** 多选后的记录匹配：空选择表示不限城市。 */
export function matchesCitySelection(record, selectedCities) {
  if (!Array.isArray(selectedCities) || selectedCities.length === 0) return true
  return selectedCities.includes(text(record?.city))
}

/** 已被选择、但当前科类数据里没有覆盖的城市（用于“无覆盖”提示）。 */
export function getUncoveredCities(index, selectedCities) {
  const covered = new Set()
  for (const province of index?.provinces || []) {
    for (const city of province.cities || []) covered.add(city.name)
  }
  return (selectedCities || []).filter((city) => !covered.has(city))
}

export function formatCitySelectionSummary(selectedCities) {
  const list = Array.isArray(selectedCities) ? selectedCities.filter(Boolean) : []
  if (!list.length) return '不限城市（全国）'
  if (list.length <= 3) return list.join('、')
  return `${list.slice(0, 3).join('、')} 等 ${list.length} 个城市`
}
