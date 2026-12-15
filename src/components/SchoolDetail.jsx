import React, { useEffect, useState } from 'react'
import { subjectLabels } from '../data'
import { supabase } from '../supabase'
import { matchesElectives } from '../utils/electives'
import { classifyRecord, forecastRecord, formatNumber } from '../utils/predict'
import { loadSchoolAdmissions } from '../utils/schoolAdmissions'
import { summarizeRequirements } from '../utils/schoolSearch'
import { SchoolBadges, SchoolRankChart } from './SchoolSearch'

function GroupTable({ lines }) {
  return (
    <div className="sch-majors-table-wrap">
      <p className="sch-section-label">专业组投档记录 · 计划为全组人数，组号可能跨年调整</p>
      <table className="sch-table">
        <thead><tr><th>年份</th><th>专业组</th><th>最低分 / 排位</th><th>组计划</th><th>选科要求</th><th>学费</th></tr></thead>
        <tbody>
          {lines.map(line => (
            <tr key={JSON.stringify(line)}>
              <td>{line.year}</td>
              <td>{line.code} {line.type} {line.round}</td>
              <td>{line.score ?? '—'} / {formatNumber(line.rank)}</td>
              <td>{line.plan != null ? line.plan + ' 人' : '—'}</td>
              <td>{line.requirement || '—'}</td>
              <td>{line.tuition || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function MajorHistory({ major, targetYear }) {
  const years = Object.keys(major.ranks).sort((a, b) => b - a)
  const data = Object.fromEntries(years.map(year => [year, {
    min_rank: major.ranks[year], min_score: major.scores[year]
  }]))
  return (
    <div className="sch-history">
      {years.map(year => (
        <div key={year}>
          <strong>{year} 年 · {major.detailsByYear[year].group} 组 · {major.requirementsByYear[year]}</strong>
          <div>专业计划 {major.planCounts[year] != null ? major.planCounts[year] + ' 人' : '—'} · 学费 {major.tuitions[year] || '—'}</div>
          <div>{major.detailsByYear[year].description}</div>
        </div>
      ))}
      {major.isCurrentActive && <SchoolRankChart subjectData={data} subject={major.subject} targetYear={targetYear} />}
    </div>
  )
}

function latestValue(values, suffix = '') {
  const year = Object.keys(values).sort((a, b) => b - a)[0]
  return year ? <>{values[year]}{suffix}<small>{year} 年</small></> : '—'
}

function MajorTable({ majors, targetYear, rank, rankToScore, electives }) {
  const [expanded, setExpanded] = useState(null)
  const years = [...new Set(majors.flatMap(m => Object.keys(m.ranks)))].sort((a, b) => b - a)
  return (
    <div className="sch-majors-table-wrap">
      <p className="sch-section-label">按专业最近招生年份和组号分组 · 点击专业查看历年组号、选科、计划、学费及限制</p>
      <table className="sch-table">
        <thead>
          <tr>
            <th>专业 / 选科</th>
            {years.map(year => <th key={year}>{year} 分数 / 排位</th>)}
            <th>专业计划</th><th>学费</th><th>{targetYear} 预测排位</th><th>分层</th>
          </tr>
        </thead>
        <tbody>
          {majors.map((m, i) => {
            const prev = majors[i - 1]
            const showGroup = prev?.groupCode !== m.groupCode || prev.latestYear !== m.latestYear
            const open = expanded === m.id
            const { predictedRank } = forecastRecord(m, targetYear)
            const eligible = matchesElectives(m.requirement, electives)
            const level = eligible && m.isCurrentActive && classifyRecord(rank, predictedRank, rankToScore).level
            return (
              <React.Fragment key={m.id}>
                {showGroup && (
                  <tr><th className="sch-group" colSpan={years.length + 5}>
                    {m.latestYear} 年 · {m.groupCode} 组{!m.isCurrentActive && ' · 仅历史'}
                  </th></tr>
                )}
                <tr className={open ? 'major-row-expanded' : ''}>
                  <td className="major-name-cell">
                    <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? null : m.id)}>
                      {open ? '▾' : '▸'} {m.major}{m.campus && ' · ' + m.campus}
                    </button>
                    <small>{m.requirement}</small>
                  </td>
                  {years.map(y => <td key={y} className="tabular-nums">
                    {m.ranks[y] ? (m.scores[y] ?? '—') + ' / ' + formatNumber(m.ranks[y]) : '—'}
                  </td>)}
                  <td>{latestValue(m.planCounts, ' 人')}</td>
                  <td>{latestValue(m.tuitions)}</td>
                  <td>{formatNumber(predictedRank)}</td>
                  <td>{level ? <span className={'badge ' + level}>{level}</span>
                    : !m.isCurrentActive ? '仅历史' : eligible ? '未分档' : '选科不符'}</td>
                </tr>
                {open && <tr><td colSpan={years.length + 5}><MajorHistory major={m} targetYear={targetYear} /></td></tr>}
              </React.Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default function SchoolDetail({ school, subject, targetYear, rank, rankToScore, electives, groups = [], onFavorite, isFavorited }) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({ status: 'loading' })
  const label = subjectLabels[subject]

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setResult({ status: 'loading' })
    loadSchoolAdmissions(supabase, school, subject, signal).then(data => {
      if (!signal.aborted) setResult({ status: 'ready', ...data })
    }).catch(() => {
      if (!signal.aborted) setResult({ status: 'error' })
    })
    return () => controller.abort()
  }, [school, subject, attempt])

  return (
    <div className="sch-detail">
      <div className="sch-detail-head">
        <h4>{school.school} · {label}</h4>
        <p className="sch-meta">{[school.province, school.city, '本科批'].filter(Boolean).join(' · ')}</p>
        <SchoolBadges school={school} />
        {(school.school_type || school.data_year || school.tuition_range || summarizeRequirements(school.requirements)) && (
          <p className="sch-meta sch-detail-facts">
            {school.school_type && <span>{school.school_type}</span>}
            {school.batch && <span>{school.batch}</span>}
            {school.data_year && <span>数据年份 {school.data_year}</span>}
            {school.tuition_range && <span>学费区间 {school.tuition_range}</span>}
            {summarizeRequirements(school.requirements) && <span>选科要求 {summarizeRequirements(school.requirements)}</span>}
          </p>
        )}
      </div>
      {groups.some(g => g.subject === subject) && onFavorite && (
        <section className="sch-group-list">
          <h4>专业组志愿</h4>
          <p className="rank-auto-hint">按最近招生年列出组内专业。历年排位取当年同组号各专业最低排位中的最大值，组内专业可能变化。填报前请核对当年招生计划。</p>
          {groups.filter(g => g.subject === subject).map(g => {
            const selected = isFavorited && isFavorited(g)
            return (
              <div className="sch-group" key={g.favoriteKey}>
                <div className="sch-result-top">
                  <strong>{g.admissionYear} · {g.groupCode} 组 {g.round}</strong>
                  <button
                    type="button"
                    className={'fav-btn-sm fav-action' + (selected ? ' favorited' : '')}
                    aria-pressed={selected}
                    onClick={() => onFavorite(g)}
                  >
                    {selected ? '★ 移出志愿' : '☆ 加入志愿'}
                  </button>
                </div>
                <p>{g.major}</p>
                <small>{g.requirement} · 学费 {g.tuition || '待核实'} · {targetYear} 预测 {g.predictedRank ? formatNumber(g.predictedRank) : '—'} · {g.level || '未分档'}</small>
              </div>
            )
          })}
        </section>
      )}
      {result.status === 'loading' && (
        <div role="status" className="sch-loading">
          正在加载{label}专业数据…
          <div className="sch-skeleton" aria-hidden="true"><div /><div /><div /><div /></div>
        </div>
      )}
      {result.status === 'error' && (
        <div className="sch-empty" role="alert">
          {label}专业数据加载失败，请重试。
          <button type="button" className="sch-retry" onClick={() => setAttempt(n => n + 1)}>重新加载</button>
        </div>
      )}
      {result.status === 'ready' && (
        <>
          {result.groupLines.length > 0 && <GroupTable lines={result.groupLines} />}
          {result.majors.length === 0 ? (
            <p className="sch-empty">{result.groupLines.length ? '仅有专业组投档记录，暂无组内专业明细' : '暂无' + label + '专业数据'}</p>
          ) : (
            <>
              {result.majors.some(m => m.isCurrentActive)
                ? school.subjects?.[subject] && <SchoolRankChart subjectData={school.subjects[subject]} subject={subject} targetYear={targetYear} />
                : <p className="sch-empty">该科类仅有历史记录，当前招生资格未确认，不参与预测与分档。</p>}
              <p className="rank-auto-hint">计划和学费标注最近有记录的年份，— 表示未提供。预测仅供参考。</p>
              <MajorTable majors={result.majors} targetYear={targetYear} rank={rank} rankToScore={rankToScore} electives={electives} />
            </>
          )}
        </>
      )}
    </div>
  )
}
