import { byTask, dayKey, timeLabel } from './model.mjs'
import { LIMITS, redact } from './scope.mjs'

// 周回顾：纯函数，不做 I/O，不修改传入的项目数据。
// 日期一律按本地时区的「日历日」比较，不用毫秒差推日期，跨月、跨年与夏令时都不会错位。

const DAY_MS = 86400000
const MAX_WARNINGS = 20
const MAX_PROJECTS = 30
const MAX_REVISIT = 20
const MAX_LIST = 12
const MAX_NOTES = 6
const ITEM_TEXT = 160
const LONG_TEXT = 200
const NAME_TEXT = 80
const IDLE_DAYS = 7

const URL = /\b(?:https?|ftp):\/\/[^\s<>"'`，。；、）】]+/gi
// 盘符分支要求前面不是单词字符，否则 https:// 里的 s:/ 会被误认成盘符。
const PATH = /(?:(?<!\w)[a-zA-Z]:[\\/]|\\\\|\/(?:Users|home|mnt|private|var|tmp)\/)[^\s，。；、\n]+/g
const CTRL = /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g
const ESCAPE = /[\\`*_\[\]<>|~!#()]/g
const DATE = /^\d{4}-\d{2}-\d{2}$/

// 网址整体保护起来，只在其余片段里替换本机路径，保留网址含义。
function maskPaths(value) {
  let out = '', last = 0
  for (const m of value.matchAll(URL)) {
    out += value.slice(last, m.index).replace(PATH, '[本机路径]') + m[0]
    last = m.index + m[0].length
  }
  return out + value.slice(last).replace(PATH, '[本机路径]')
}

function stamp(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}
function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}
function text(value) {
  return typeof value === 'string' ? value : ''
}
function dateText(value) {
  return DATE.test(text(value)) ? value : '未知日期'
}
function localDay(value) {
  const d = new Date(value)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}
function addDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n)
}
// 用本地日历分量换成 UTC 毫秒再相减，得到不受夏令时影响的整天差。
function dayDiff(from, to) {
  const a = new Date(from), b = new Date(to)
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
    Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY_MS)
}
function clampOffset(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.max(-52, Math.min(0, Math.trunc(n)))
}
function weekOf(now, offset) {
  const today = localDay(now)
  const monday = addDays(today, -((today.getDay() + 6) % 7) + offset * 7)
  const dates = []
  for (let i = 0; i < 7; i++) dates.push(dayKey(+addDays(monday, i)))
  return { start: dates[0], end: dates[6], dates }
}
function arrayOf(value) {
  return Array.isArray(value) ? value : []
}
function record(value) {
  return value && typeof value === 'object' ? value : null
}

// 优先待办 → 最近一条明确写下的下一步 → 排序后的第一条待办。不猜测内容。
function revisitNext(pending, notes) {
  const starred = pending.filter(t => t.star).sort(byTask)
  if (starred.length) return text(starred[0].text)
  let best = null
  for (const n of notes) {
    const next = text(n.next).trim()
    if (next && (!best || num(n.createdAt) >= best.time)) best = { time: num(n.createdAt), next }
  }
  if (best) return best.next
  const first = [...pending].sort(byTask)[0]
  return first ? text(first.text) : ''
}

export function weeklyReview(projects, options = {}) {
  const opts = record(options) || {}
  const now = stamp(opts.now, Date.now())
  const asked = Number(opts.offset)
  const offset = clampOffset(opts.offset)
  const includeDemo = opts.includeDemo === true
  const week = weekOf(now, offset)
  const dayMap = new Map(week.dates.map(date => [date, { date, done: 0, added: 0, notes: 0, commits: 0, handoffs: 0, total: 0 }]))
  const rows = []
  const idle = []
  const warnings = []
  let future = 0
  let demo = 0

  // 晚于统计时点的记录一律忽略，并计数用于提示。
  const usable = time => typeof time === 'number' && Number.isFinite(time) && time > 0 && time <= now
  const inWeek = time => {
    if (typeof time !== 'number' || !Number.isFinite(time) || time <= 0) return false
    if (time > now) { future++; return false }
    return dayMap.has(dayKey(time))
  }

  for (const item of arrayOf(projects)) {
    const p = record(item)
    if (!p || p.archived) continue
    if (p.mode === 'demo') {
      if (!includeDemo) continue
      demo++
    }
    const id = text(p.id), name = text(p.name)
    const tasks = arrayOf(p.tasks).filter(record)
    const notes = arrayOf(p.notes).filter(record)
    const handoffs = arrayOf(p.handoffs).filter(record)
    const git = record(p.snapshot && p.snapshot.git)
    const commits = arrayOf(git && git.commits).filter(record)
    const counts = { done: 0, added: 0, notes: 0, commits: 0, handoffs: 0 }
    const completed = [], decisions = [], blockers = []
    let lastNext = null
    const bump = (kind, time) => {
      const day = dayMap.get(dayKey(time))
      if (!day) return
      day[kind]++
      day.total++
      counts[kind]++
    }

    for (const t of tasks) {
      if (inWeek(t.createdAt)) bump('added', t.createdAt)
      if (t.doneAt && inWeek(t.doneAt)) {
        bump('done', t.doneAt)
        completed.push({ time: t.doneAt, text: text(t.text) })
      }
    }
    for (const n of notes) {
      if (!inWeek(n.createdAt)) continue
      bump('notes', n.createdAt)
      if (n.type === 'decision') decisions.push({ time: n.createdAt, text: text(n.body) })
      else if (n.type === 'block') blockers.push({ time: n.createdAt, text: text(n.body) })
      const next = text(n.next).trim()
      if (next && (!lastNext || n.createdAt >= lastNext.time)) lastNext = { time: n.createdAt, next }
    }
    for (const h of handoffs) if (inWeek(h.createdAt)) bump('handoffs', h.createdAt)
    for (const c of commits) if (inWeek(c.time)) bump('commits', c.time)

    const byTime = (a, b) => a.time - b.time
    // 统计时点之后才创建的任务此刻还不存在；完成时间落在未来的任务此刻仍未完成。
    const pending = tasks.filter(t => !(num(t.createdAt) > now) && (!t.doneAt || num(t.doneAt) > now))
    const currentNotes = notes.filter(n => !(num(n.createdAt) > now))
    const total = counts.done + counts.added + counts.notes + counts.commits + counts.handoffs
    if (total > 0) {
      rows.push({
        total,
        row: {
          id, name, done: counts.done, added: counts.added, notes: counts.notes,
          commits: counts.commits, handoffs: counts.handoffs,
          completed: completed.sort(byTime).map(v => v.text),
          decisions: decisions.sort(byTime).map(v => v.text),
          blockers: blockers.sort(byTime).map(v => v.text),
          next: lastNext ? lastNext.next : '',
          pending: pending.length
        }
      })
    }

    if (git) {
      if (commits.length >= LIMITS.commits) {
        let oldest = Infinity
        for (const c of commits) if (usable(c.time)) oldest = Math.min(oldest, c.time)
        if (oldest !== Infinity && dayKey(oldest) >= week.start) {
          warnings.push('「' + name + '」的 Git 提交只读取到最近 ' + LIMITS.commits + ' 条，本周提交数可能不完整。')
        }
      }
      if (text(git.warning)) warnings.push('「' + name + '」：' + git.warning)
    }

    // 闲置判断只看任务、日志、交接、提交；扫描与 updatedAt 会被自动刷新，不参与。
    if (offset === 0 && pending.length) {
      let last = 0
      const consider = time => { if (usable(time)) last = Math.max(last, time) }
      for (const t of tasks) { consider(t.createdAt); consider(t.doneAt) }
      for (const n of notes) consider(n.createdAt)
      for (const h of handoffs) consider(h.createdAt)
      for (const c of commits) consider(c.time)
      if (!last) consider(p.createdAt)
      if (last) {
        const idleDays = dayDiff(last, now)
        if (idleDays >= IDLE_DAYS) idle.push({ id, name, idleDays, next: revisitNext(pending, currentNotes) })
      }
    }
  }

  const days = week.dates.map(date => dayMap.get(date))
  const sum = kind => days.reduce((n, d) => n + d[kind], 0)
  const totals = {
    active: rows.length, done: sum('done'), added: sum('added'), notes: sum('notes'),
    commits: sum('commits'), handoffs: sum('handoffs'), days: days.filter(d => d.total > 0).length
  }
  const byName = (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  rows.sort((a, b) => b.total - a.total || byName(a.row, b.row))
  idle.sort((a, b) => b.idleDays - a.idleDays || byName(a, b))

  if (future) warnings.push('有 ' + future + ' 条记录的时间晚于统计时点，已忽略。')
  if (Number.isFinite(asked) && Math.trunc(asked) !== offset) {
    warnings.push('周偏移 ' + Math.trunc(asked) + ' 超出范围，已按 ' + offset + ' 计算。')
  }
  if (includeDemo && demo) warnings.push('本次统计包含 ' + demo + ' 个示例项目，数字不代表真实工作。')
  if (offset !== 0) warnings.push('闲置提醒只在本周提供，本次导出的是历史周。')
  const unique = [...new Set(warnings)]
  const listed = unique.slice(0, MAX_WARNINGS)
  if (unique.length > MAX_WARNINGS) listed.push('另有 ' + (unique.length - MAX_WARNINGS) + ' 条提示未列出。')

  return {
    start: week.start, end: week.end, totals, days,
    projects: rows.map(v => v.row),
    revisit: idle,
    warnings: listed
  }
}

// 自由文本先遮盖凭据与本机路径，压平空白并截断，再转义 Markdown，最后拆掉裸链接。
function cut(value, max) {
  const s = String(value)
  if (s.length <= max) return s
  let end = max
  const code = s.charCodeAt(end - 1)
  if (code >= 0xd800 && code <= 0xdbff) end--
  return s.slice(0, end)
}
function safeText(value, max = ITEM_TEXT) {
  let s = maskPaths(redact(text(value))).replace(CTRL, ' ').replace(/\s+/g, ' ').trim()
  s = cut(s, max).trim()
  s = s.replace(ESCAPE, '\\$&')
  s = s.replace(/\b(https?|ftp):\/\//gi, '$1\\://').replace(/\bwww\./gi, 'www\\.')
  return s
}
function listText(items, limit) {
  const list = arrayOf(items)
  if (!list.length) return ''
  const shown = list.slice(0, limit).map(v => safeText(v)).filter(Boolean)
  if (!shown.length) return ''
  const rest = list.length - Math.min(list.length, limit)
  return shown.join('、') + (rest > 0 ? '，另有 ' + rest + ' 项未列出' : '')
}
function sameText(a, b) {
  return text(a).trim() === text(b).trim()
}

export function reviewMarkdown(review, now = Date.now()) {
  if (!record(review)) return '# 周回顾\n\n没有可导出的数据。\n'
  const totals = record(review.totals) || {}
  const days = arrayOf(review.days)
  const projects = arrayOf(review.projects).filter(record)
  const revisit = arrayOf(review.revisit).filter(record)
  const warnings = arrayOf(review.warnings)
  const historical = DATE.test(text(review.end)) && review.end < dayKey(now)
  const out = []
  out.push('# 周回顾 ' + dateText(review.start) + ' 至 ' + dateText(review.end), '')
  out.push('统计时点 ' + timeLabel(now) + '，未完成待办按此时点计，不是所选周的历史数量。', '')
  out.push('## 总览', '')
  out.push('本周有 ' + num(totals.active) + ' 个项目留下记录，活跃 ' + num(totals.days) + ' 天。')
  out.push('完成待办 ' + num(totals.done) + ' 项，新增 ' + num(totals.added) + ' 项，日志 ' + num(totals.notes) +
    ' 篇，提交 ' + num(totals.commits) + ' 次，交接稿 ' + num(totals.handoffs) + ' 份。')
  out.push('决定与阻碍都来自当周记录，不代表当前状态。', '')
  out.push('## 每日计数', '', '| 日期 | 完成 | 新增 | 日志 | 提交 | 交接 | 合计 |', '| --- | --- | --- | --- | --- | --- | --- |')
  for (let i = 0; i < 7; i++) {
    const d = record(days[i]) || {}
    out.push('| ' + dateText(d.date) + ' | ' + num(d.done) + ' | ' + num(d.added) + ' | ' + num(d.notes) +
      ' | ' + num(d.commits) + ' | ' + num(d.handoffs) + ' | ' + num(d.total) + ' |')
  }
  out.push('', '## 项目明细', '')
  if (!projects.length) out.push('本周没有记录到任务、日志、交接或提交活动。', '')
  for (const p of projects.slice(0, MAX_PROJECTS)) {
    out.push('### ' + (safeText(p.name, NAME_TEXT) || '未命名项目'), '')
    out.push('完成 ' + num(p.done) + ' 项，新增 ' + num(p.added) + ' 项，日志 ' + num(p.notes) +
      ' 篇，提交 ' + num(p.commits) + ' 次，交接 ' + num(p.handoffs) + ' 份，当前未完成 ' + num(p.pending) + ' 项。')
    const completed = listText(p.completed, MAX_LIST)
    if (completed) out.push('- 完成了 ' + completed)
    const decisions = listText(p.decisions, MAX_NOTES)
    if (decisions) out.push('- 当周决定 ' + decisions)
    const blockers = listText(p.blockers, MAX_NOTES)
    if (blockers) out.push('- 当周记录的阻碍 ' + blockers)
    const next = text(p.next).trim()
    const repeated = arrayOf(p.completed).concat(arrayOf(p.decisions), arrayOf(p.blockers)).some(v => sameText(v, next))
    if (next && !repeated) out.push('- 下一步 ' + safeText(next, LONG_TEXT))
    out.push('')
  }
  if (projects.length > MAX_PROJECTS) out.push('另有 ' + (projects.length - MAX_PROJECTS) + ' 个项目未展开。', '')
  out.push('## 需要重新跟进', '')
  if (historical) out.push('导出的是历史周，闲置提醒只在本周提供。', '')
  else if (!revisit.length) out.push('没有连续 ' + IDLE_DAYS + ' 天以上无活动且仍有未完成项的项目。', '')
  for (const v of revisit.slice(0, MAX_REVISIT)) {
    const next = safeText(v.next, LONG_TEXT)
    out.push('- ' + (safeText(v.name, NAME_TEXT) || '未命名项目') + ' 已闲置 ' + num(v.idleDays) + ' 天' + (next ? '，可以先做 ' + next : ''))
  }
  if (revisit.length > MAX_REVISIT) out.push('- 另有 ' + (revisit.length - MAX_REVISIT) + ' 个项目未列出。')
  if (revisit.length) out.push('')
  if (warnings.length) {
    out.push('## 说明', '')
    for (const w of warnings.slice(0, MAX_WARNINGS)) {
      const line = safeText(w, LONG_TEXT)
      if (line) out.push('- ' + line)
    }
    out.push('')
  }
  return out.join('\n').trim() + '\n'
}