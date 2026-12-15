import { useMemo, useState } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'
import {
  formatCitySelectionSummary,
  getCityPresetGroups,
  getUncoveredCities,
  searchCityFilterIndex
} from '../utils/cityFilter'

const EMPTY_CITY_INDEX = { totalCities: 0, provinceCount: 0, totalSchools: 0, provinces: [], byCity: new Map() }

export default function CityFilter({ cityIndex: rawCityIndex, value, onChange }) {
  var cityIndex = rawCityIndex || EMPTY_CITY_INDEX
  var selected = Array.isArray(value) ? value : []
  var [open, setOpen] = useState(false)
  var [query, setQuery] = useState('')

  var selectedSet = useMemo(function () { return new Set(selected) }, [selected])
  var presets = useMemo(function () { return getCityPresetGroups(cityIndex) }, [cityIndex])
  var visibleProvinces = useMemo(function () { return searchCityFilterIndex(cityIndex, query) }, [cityIndex, query])
  var uncovered = useMemo(function () { return getUncoveredCities(cityIndex, selected) }, [cityIndex, selected])

  function commit(next) {
    onChange(Array.from(new Set(next)))
  }

  function toggleCity(name) {
    if (selectedSet.has(name)) commit(selected.filter(function (item) { return item !== name }))
    else commit([].concat(selected, [name]))
  }

  function toggleProvince(province) {
    var names = province.cities.map(function (city) { return city.name })
    var allSelected = names.length > 0 && names.every(function (name) { return selectedSet.has(name) })
    if (allSelected) commit(selected.filter(function (item) { return names.indexOf(item) === -1 }))
    else commit([].concat(selected, names))
  }

  function applyPreset(group) {
    var same = group.cities.length === selected.length && group.cities.every(function (city) { return selectedSet.has(city) })
    onChange(same ? [] : group.cities.slice())
  }

  var active = selected.length > 0
  var hiddenUncovered = uncovered.filter(function (name) { return selected.indexOf(name) !== -1 })

  return (
    <div className="city-filter">
      <button
        type="button"
        className={'city-filter-trigger' + (active ? ' is-active' : '')}
        aria-expanded={open}
        aria-controls="city-filter-panel"
        onClick={function () { setOpen(function (v) { return !v }) }}
      >
        <span className="city-filter-trigger-text">{formatCitySelectionSummary(selected)}</span>
        <ChevronDown size={14} aria-hidden="true" className={'city-filter-chevron' + (open ? ' is-open' : '')} />
      </button>
      <p className="city-filter-range">
        {cityIndex.totalCities > 0
          ? `数据范围：当前科类覆盖 ${cityIndex.provinceCount} 个省份 · ${cityIndex.totalCities} 个地市 · ${cityIndex.totalSchools} 所院校`
          : '城市数据加载中…'}
      </p>
      {hiddenUncovered.length > 0 && !open && (
        <p className="city-filter-uncovered" role="status">
          无覆盖：{hiddenUncovered.join('、')} 在当前科类暂无院校数据
        </p>
      )}

      {open && (
        <div className="city-filter-panel" id="city-filter-panel">
          <div className="city-filter-search">
            <Search size={13} aria-hidden="true" />
            <input
              type="text"
              value={query}
              placeholder="搜索城市 / 校区 / 院校，如 汕头、湛江"
              aria-label="搜索城市、校区或院校"
              onChange={function (event) { setQuery(event.target.value) }}
            />
            {query && (
              <button
                type="button"
                className="city-filter-search-clear"
                aria-label="清除城市搜索"
                onClick={function () { setQuery('') }}
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="city-filter-presets">
            {presets.map(function (group) {
              var isActive = group.cities.length === selected.length &&
                group.cities.every(function (city) { return selectedSet.has(city) })
              return (
                <button
                  type="button"
                  key={group.id}
                  className={'city-filter-preset' + (isActive ? ' is-active' : '')}
                  onClick={function () { applyPreset(group) }}
                >
                  {group.label} <span>{group.cities.length}</span>
                </button>
              )
            })}
            {active && (
              <button type="button" className="city-filter-clear-all" onClick={function () { onChange([]) }}>
                清空城市
              </button>
            )}
          </div>

          {query.trim() && visibleProvinces.length === 0 ? (
            <p className="city-filter-empty" role="status">
              无覆盖：当前科类没有匹配「{query.trim()}」的院校或校区。已覆盖 {cityIndex.provinceCount} 个省份、{cityIndex.totalCities} 个地市、{cityIndex.totalSchools} 所院校。
            </p>
          ) : (
            <div className="city-filter-list">
              {visibleProvinces.map(function (province) {
                var names = province.cities.map(function (city) { return city.name })
                var allSelected = names.length > 0 && names.every(function (name) { return selectedSet.has(name) })
                return (
                  <div className="city-filter-group" key={province.name}>
                    <label className="city-filter-province">
                      <input type="checkbox" checked={allSelected} onChange={function () { toggleProvince(province) }} />
                      <span className="city-filter-province-name">{province.name}</span>
                      <span className="city-filter-count">{province.cities.length} 城 · {province.schoolCount} 所</span>
                    </label>
                    <div className="city-filter-cities">
                      {province.cities.map(function (city) {
                        var checked = selectedSet.has(city.name)
                        return (
                          <label className={'city-filter-city' + (checked ? ' is-checked' : '')} key={city.name}>
                            <input type="checkbox" checked={checked} onChange={function () { toggleCity(city.name) }} />
                            <span className="city-filter-city-name">{city.name}</span>
                            <span className="city-filter-count">{city.schoolCount} 所</span>
                            {city.campusCount > 0 && (
                              <span className="city-filter-campus" title={city.campuses.join('、')}>
                                {city.campusCount} 校区
                              </span>
                            )}
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <p className="city-filter-range city-filter-range-panel">
            {cityIndex.totalCities > 0
              ? `当前科类数据覆盖 ${cityIndex.provinceCount} 个省份 · ${cityIndex.totalCities} 个地市 · ${cityIndex.totalSchools} 所院校`
              : '城市数据加载中…'}
          </p>
        </div>
      )}
    </div>
  )
}
