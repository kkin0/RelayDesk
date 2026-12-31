import test from 'node:test'
import assert from 'node:assert/strict'
import { weeklyReview, reviewMarkdown } from '../core/review.mjs'
import { dayKey } from '../core/model.mjs'

const DAY = 86400000
const at = (y, m, d, h = 12, min = 0, sec = 0) => +new Date(y, m - 1, d, h, min, sec, 0)
// 2026-12-31 是周四，本周为 2026-12-28（周一）至 2027-01-03（周日），天然跨年。
const NOW = at(2026, 12, 31, 15, 0)

function proj(over = {}) {
  return {
    id: 'p1', name: '项目', mode: 'notes', goal: '', root: '', tone: 'pine',
    createdAt: at(2026, 1, 1), updatedAt: at(2026, 1, 1), pinned: false, archived: false,
    snapshot: null, scans: [], tasks: [], notes: [], handoffs: [], dismissed: [], ...over
  }
}
const task = (over = {}) => ({ id: 't', text: '任务', createdAt: 0, doneAt: 0, star: false, due: '', detail: '', source: null, ...over })
const note = (over = {}) => ({ id: 'n', body: '日志', createdAt: 0, updatedAt: 0, type: 'progress', next: '', ...over })
const handoff = (over = {}) => ({ id: 'h', createdAt: 0, title: '交接', text: '', preset: 'resume', ...over })
const commit = (over = {}) => ({ hash: 'abc1234', time: 0, title: '提交', ...over })
const week = (projects, options = {}) => weeklyReview(projects, { now: NOW, ...options })
const withGit = (git, over = {}) => proj({ snapshot: { git }, ...over })
const countOf = (md, s) => md.split(s).length - 1
const tableRows = md => md.split('\n').filter(l => /^\| \d{4}-\d{2}-\d{2} \|/.test(l))

// ---------- 时间边界 ----------

test('本周按周一至周日，跨年也正确', () => {
  const r = week([])
  assert.equal(r.start, '2026-12-28')
  assert.equal(r.end, '2027-01-03')
  assert.deepEqual(r.days.map(d => d.date), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
})

test('offset=-1 取上周', () => {
  const r = week([], { offset: -1 })
  assert.equal(r.start, '2026-12-21')
  assert.equal(r.end, '2026-12-27')
})

test('跨月的周', () => {
  const r = week([], { now: at(2026, 3, 1, 10) })
  assert.equal(r.start, '2026-02-23')
  assert.equal(r.end, '2026-03-01')
  assert.equal(r.days.length, 7)
})

test('offset 上下界与非法值', () => {
  assert.equal(week([], { offset: -52 }).start, '2025-12-29')
  const deep = week([], { offset: -53 })
  assert.equal(deep.start, week([], { offset: -52 }).start)
  assert.ok(deep.warnings.some(w => w.includes('超出范围')))
  const positive = week([], { offset: 3 })
  assert.equal(positive.start, '2026-12-28')
  assert.ok(positive.warnings.some(w => w.includes('超出范围')))
  assert.equal(week([], { offset: 'abc' }).start, '2026-12-28')
  assert.equal(week([], { offset: -1.5 }).start, '2026-12-21')
  assert.ok(!week([], { offset: -1.5 }).warnings.some(w => w.includes('超出范围')))
})

test('周一零点与周日最后一秒分别落在首尾两天', () => {
  const now = at(2027, 1, 3, 23, 59, 59)
  const p = proj({
    tasks: [task({ id: 'a', text: '甲', doneAt: at(2026, 12, 28, 0, 0, 0) })],
    handoffs: [handoff({ createdAt: at(2027, 1, 3, 23, 59, 59) })]
  })
  const r = week([p], { now })
  assert.equal(r.days[0].done, 1)
  assert.equal(r.days[6].handoffs, 1)
  assert.equal(r.totals.done, 1)
  assert.equal(r.totals.handoffs, 1)
})

test('周界之外的活动不计入', () => {
  const now = at(2027, 1, 3, 23, 59, 59)
  const p = proj({ tasks: [task({ doneAt: at(2026, 12, 27, 23, 59, 59) }), task({ createdAt: at(2026, 12, 27) })] })
  const r = week([p], { now })
  assert.equal(r.totals.done, 0)
  assert.equal(r.totals.added, 0)
  assert.deepEqual(r.projects, [])
})

test('晚于统计时点的记录被忽略并提示', () => {
  const p = proj({ notes: [note({ createdAt: NOW + DAY })], tasks: [task({ createdAt: NOW + 1000 })] })
  const r = week([p])
  assert.equal(r.totals.notes, 0)
  assert.equal(r.totals.added, 0)
  assert.ok(r.warnings.some(w => w.includes('晚于统计时点')))
  assert.ok(r.days.every(d => d.total === 0))
})

test('不传 options 时用当前本地时间', () => {
  const r = weeklyReview([])
  const today = dayKey()
  assert.equal(r.days.length, 7)
  assert.ok(r.start <= today && today <= r.end)
  assert.equal(r.totals.active, 0)
})

// ---------- 隔离性与过滤 ----------

test('归档项目被忽略', () => {
  const p = proj({ archived: true, notes: [note({ createdAt: NOW })] })
  assert.deepEqual(week([p]).projects, [])
  assert.equal(week([p]).totals.notes, 0)
})

test('示例项目默认不计，includeDemo 才计入', () => {
  const p = proj({ id: 'sample', mode: 'demo', notes: [note({ createdAt: NOW })] })
  assert.deepEqual(week([p]).projects, [])
  const r = week([p], { includeDemo: true })
  assert.equal(r.projects.length, 1)
  assert.ok(r.warnings.some(w => w.includes('示例项目')))
})

test('不修改传入的数据', () => {
  const p = proj({
    tasks: [task({ createdAt: at(2026, 12, 29), doneAt: at(2026, 12, 30) }), task({ createdAt: at(2026, 12, 20) })],
    notes: [note({ createdAt: at(2026, 12, 30), type: 'decision', next: '下一步' })],
    snapshot: { git: { available: true, branch: 'main', warning: '', total: 0, changes: [], commits: [commit({ time: NOW })] } }
  })
  const before = JSON.stringify(p)
  const r = week([p])
  reviewMarkdown(r, NOW)
  assert.equal(JSON.stringify(p), before)
})

test('重名项目各自独立', () => {
  const a = proj({ id: 'a', name: '同名', notes: [note({ createdAt: NOW })] })
  const b = proj({ id: 'b', name: '同名', notes: [note({ createdAt: NOW })] })
  const r = week([a, b])
  assert.equal(r.projects.length, 2)
  assert.deepEqual(r.projects.map(p => p.id), ['a', 'b'])
})

test('非法输入不抛错', () => {
  for (const v of [null, undefined, {}, 'x', 42]) {
    const r = weeklyReview(v, { now: NOW })
    assert.equal(r.days.length, 7)
    assert.deepEqual(r.projects, [])
  }
  const r = week([null, 1, { archived: false }, proj({ tasks: null, notes: null, handoffs: null })])
  assert.deepEqual(r.projects, [])
  assert.deepEqual(r.revisit, [])
})

// ---------- 统计一致性 ----------

const sample = () => proj({
  id: 'p1', name: '山野手记',
  tasks: [
    task({ id: 't1', text: '甲', createdAt: at(2026, 12, 29), doneAt: at(2026, 12, 30) }),
    task({ id: 't2', text: '乙', createdAt: at(2026, 12, 28) }),
    task({ id: 't3', text: '丙', createdAt: at(2026, 12, 1), doneAt: at(2026, 12, 29) }),
    task({ id: 't4', text: '丁', createdAt: at(2026, 12, 20) })
  ],
  notes: [
    note({ id: 'n1', body: '进展一', createdAt: at(2026, 12, 29) }),
    note({ id: 'n2', body: '决定一', createdAt: at(2026, 12, 30, 9), type: 'decision' }),
    note({ id: 'n3', body: '阻碍一', createdAt: at(2026, 12, 30, 10), type: 'block' })
  ],
  handoffs: [handoff({ createdAt: at(2026, 12, 31, 9) })],
  snapshot: { git: { available: true, branch: 'main', warning: '', total: 0, changes: [], commits: [commit({ time: at(2026, 12, 28) }), commit({ time: at(2026, 12, 30, 8) }), commit({ time: at(2026, 12, 30, 9) })] } }
})

test('五类活动分别计数，同一任务新增与完成各算一次', () => {
  const r = week([sample()])
  assert.deepEqual(r.totals, { active: 1, done: 2, added: 2, notes: 3, commits: 3, handoffs: 1, days: 4 })
  const p = r.projects[0]
  assert.equal(p.done, 2)
  assert.equal(p.added, 2)
  assert.equal(p.notes, 3)
  assert.equal(p.commits, 3)
  assert.equal(p.handoffs, 1)
  assert.equal(p.pending, 2)
})

test('totals 等于每日之和，也等于各项目之和', () => {
  const r = week([sample(), proj({ id: 'p2', name: '另一个', notes: [note({ createdAt: at(2026, 12, 29) })] })])
  for (const k of ['done', 'added', 'notes', 'commits', 'handoffs']) {
    assert.equal(r.totals[k], r.days.reduce((n, d) => n + d[k], 0), k)
    assert.equal(r.totals[k], r.projects.reduce((n, p) => n + p[k], 0), k)
  }
  assert.equal(r.totals.active, r.projects.length)
  assert.equal(r.totals.days, r.days.filter(d => d.total > 0).length)
})

test('每日 total 是五项之和，正好 7 条且按日期顺序', () => {
  const r = week([sample()])
  assert.equal(r.days.length, 7)
  for (const d of r.days) assert.equal(d.total, d.done + d.added + d.notes + d.commits + d.handoffs)
  assert.deepEqual(r.days.map(d => d.total), [2, 3, 5, 1, 0, 0, 0])
  const sorted = [...r.days].sort((a, b) => a.date.localeCompare(b.date))
  assert.deepEqual(r.days, sorted)
})

test('无活动的项目不进入 projects', () => {
  const r = week([proj({ id: 'quiet', tasks: [task({ createdAt: at(2026, 12, 1) })] })])
  assert.deepEqual(r.projects, [])
  assert.equal(r.totals.active, 0)
})

test('项目按活动总数降序', () => {
  const busy = proj({ id: 'busy', name: '忙', notes: [note({ createdAt: at(2026, 12, 29) }), note({ createdAt: at(2026, 12, 30) })] })
  const light = proj({ id: 'light', name: '闲', notes: [note({ createdAt: at(2026, 12, 30) })] })
  assert.deepEqual(week([light, busy]).projects.map(p => p.id), ['busy', 'light'])
})

// ---------- 内容字段 ----------

test('completed 取周内完成的任务名，按完成时间升序', () => {
  assert.deepEqual(week([sample()]).projects[0].completed, ['丙', '甲'])
})

test('decisions 与 blockers 取当周对应类型日志原文', () => {
  const p = proj({
    notes: [
      note({ body: '后写的决定', createdAt: at(2026, 12, 30), type: 'decision' }),
      note({ body: '先写的决定', createdAt: at(2026, 12, 29), type: 'decision' }),
      note({ body: '阻碍原文', createdAt: at(2026, 12, 30), type: 'block' }),
      note({ body: '想法', createdAt: at(2026, 12, 30), type: 'idea' }),
      note({ body: '进展', createdAt: at(2026, 12, 30), type: 'progress' }),
      note({ body: '上周的决定', createdAt: at(2026, 12, 22), type: 'decision' })
    ]
  })
  const row = week([p]).projects[0]
  assert.deepEqual(row.decisions, ['先写的决定', '后写的决定'])
  assert.deepEqual(row.blockers, ['阻碍原文'])
})

test('next 取周内最后一条有下一步内容的日志，没有则为空', () => {
  const p = proj({
    notes: [
      note({ createdAt: at(2026, 12, 29), next: '第一步' }),
      note({ createdAt: at(2026, 12, 30, 10), next: '   ' }),
      note({ createdAt: at(2026, 12, 30, 12), next: '最后一步' }),
      note({ createdAt: at(2026, 12, 22), next: '上周的下一步' })
    ]
  })
  assert.equal(week([p]).projects[0].next, '最后一步')
  const none = proj({ notes: [note({ createdAt: at(2026, 12, 30) })] })
  assert.equal(week([none]).projects[0].next, '')
})

test('pending 是当前未完成数，包含周外创建的任务', () => {
  const p = proj({
    tasks: [task({ createdAt: at(2026, 12, 30), doneAt: at(2026, 12, 30) }), task({ createdAt: at(2026, 10, 1) }), task({ createdAt: at(2026, 11, 1) })]
  })
  assert.equal(week([p]).projects[0].pending, 2)
})

// ---------- 闲置项目 ----------

const idleProject = (lastActivity, over = {}) => proj({
  id: 'idle', name: '停滞项目', createdAt: at(2026, 1, 1),
  tasks: [task({ text: '未完成任务', createdAt: lastActivity })], ...over
})

test('连续 7 天无活动且有未完成项才进 revisit', () => {
  const seven = week([idleProject(at(2026, 12, 24))])
  assert.equal(seven.revisit.length, 1)
  assert.equal(seven.revisit[0].idleDays, 7)
  assert.deepEqual(week([idleProject(at(2026, 12, 25))]).revisit, [])
})

test('扫描与 updatedAt 刷新不影响闲置判断', () => {
  const p = idleProject(at(2026, 12, 20), {
    updatedAt: NOW,
    scans: [{ time: NOW - 1000, since: NOW - DAY, total: 3, uncertain: false, counts: { modified: 2, added: 1, deleted: 0 }, changes: [] }],
    snapshot: { scannedAt: NOW - 1000, git: null }
  })
  const r = week([p])
  assert.equal(r.revisit.length, 1)
  assert.equal(r.revisit[0].idleDays, 11)
})

test('没有未完成项就不进 revisit', () => {
  const p = proj({ tasks: [task({ createdAt: at(2026, 12, 1), doneAt: at(2026, 12, 2) })] })
  assert.deepEqual(week([p]).revisit, [])
})

test('revisit 只在当前周给出', () => {
  assert.deepEqual(week([idleProject(at(2026, 12, 20))], { offset: -1 }).revisit, [])
})

test('revisit 按闲置天数降序', () => {
  const a = idleProject(at(2026, 12, 10), { id: 'a', name: '甲' })
  const b = idleProject(at(2026, 12, 20), { id: 'b', name: '乙' })
  assert.deepEqual(week([b, a]).revisit.map(v => v.id), ['a', 'b'])
})

test('revisit 的 next 优先星标待办，其次最近明确记录', () => {
  const starred = proj({ tasks: [task({ text: '普通', createdAt: at(2026, 12, 1) }), task({ text: '优先', star: true, createdAt: at(2026, 12, 1) })] })
  assert.equal(week([starred]).revisit[0].next, '优先')
  const recorded = proj({
    tasks: [task({ text: '待办', createdAt: at(2026, 12, 1) })],
    notes: [note({ createdAt: at(2026, 12, 2), next: '旧记录' }), note({ createdAt: at(2026, 12, 3), next: '新记录' })]
  })
  assert.equal(week([recorded]).revisit[0].next, '新记录')
  const plain = proj({ tasks: [task({ text: '早', createdAt: at(2026, 12, 1) }), task({ text: '晚', createdAt: at(2026, 12, 2) })] })
  assert.equal(week([plain]).revisit[0].next, '晚')
})

test('没有任何活动记录时按创建时间判断闲置', () => {
  const p = proj({ createdAt: at(2026, 12, 10), tasks: [task({ text: '待办', createdAt: 0 })] })
  const r = week([p])
  assert.equal(r.revisit.length, 1)
  assert.equal(r.revisit[0].idleDays, 21)
})

test('未来的活动记录不算作最后活动时间', () => {
  const p = proj({ tasks: [task({ text: '待办', createdAt: at(2026, 12, 20) }), task({ text: '未来', createdAt: NOW + DAY, doneAt: NOW + DAY })] })
  const r = week([p])
  assert.equal(r.revisit[0].idleDays, 11)
})

// ---------- warnings ----------

test('提交窗口被截断时提示', () => {
  const commits = Array.from({ length: 70 }, (_, i) => commit({ time: at(2026, 12, 28) + i * 3600000 }))
  const r = week([withGit({ available: true, branch: 'main', warning: '', total: 0, changes: [], commits })])
  assert.ok(r.warnings.some(w => w.includes('本周提交数可能不完整')))
})

test('提交条数达上限但已覆盖本周时不提示截断', () => {
  const commits = Array.from({ length: 70 }, (_, i) => commit({ time: at(2026, 12, 1) + i * DAY }))
  const r = week([withGit({ available: true, branch: 'main', warning: '', total: 0, changes: [], commits })])
  assert.ok(!r.warnings.some(w => w.includes('不完整')))
})

test('Git 自身的警告会转述', () => {
  const r = week([withGit({ available: false, branch: '', warning: '提交历史不可用。', total: 0, changes: [], commits: [] })])
  assert.ok(r.warnings.some(w => w.includes('提交历史不可用。')))
})

// ---------- reviewMarkdown ----------

test('空周输出正常', () => {
  const md = reviewMarkdown(week([]), NOW)
  assert.ok(md.includes('# 周回顾 2026-12-28 至 2027-01-03'))
  assert.ok(md.includes('本周没有记录到任务、日志、交接或提交活动。'))
  assert.equal(tableRows(md).length, 7)
  assert.ok(md.includes('0 个项目留下记录'))
})

test('每日表格与数据一致', () => {
  const r = week([sample()])
  const rows = tableRows(reviewMarkdown(r, NOW))
  assert.equal(rows.length, 7)
  r.days.forEach((d, i) => {
    assert.deepEqual(rows[i].split('|').slice(1, -1).map(s => s.trim()),
      [d.date, String(d.done), String(d.added), String(d.notes), String(d.commits), String(d.handoffs), String(d.total)])
  })
})

test('标注统计时点', () => {
  const md = reviewMarkdown(week([sample()]), at(2026, 12, 31, 15, 4))
  assert.ok(md.includes('统计时点 2026-12-31 15:04'))
  assert.ok(md.includes('未完成待办按此时点计'))
})

test('展示成果、决定、阻碍与下一步', () => {
  const p = proj({
    name: '山野手记',
    tasks: [task({ text: '统一海拔单位', createdAt: at(2026, 12, 29), doneAt: at(2026, 12, 30) })],
    notes: [
      note({ body: '只保留设备端存储', createdAt: at(2026, 12, 29), type: 'decision' }),
      note({ body: '密林中瓦片加载不稳定', createdAt: at(2026, 12, 30), type: 'block' }),
      note({ body: '排查重连事件', createdAt: at(2026, 12, 30, 18), next: '从 MapView 的重连事件开始' })
    ]
  })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('### 山野手记'))
  assert.ok(md.includes('完成了 统一海拔单位'))
  assert.ok(md.includes('当周决定 只保留设备端存储'))
  assert.ok(md.includes('当周记录的阻碍 密林中瓦片加载不稳定'))
  assert.ok(md.includes('下一步 从 MapView 的重连事件开始'))
})

test('阻碍措辞客观，不认定为仍未解决', () => {
  const p = proj({ notes: [note({ body: '旧阻碍', createdAt: at(2026, 12, 30), type: 'block' })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('当周记录'))
  assert.ok(!md.includes('仍未解决'))
  assert.ok(!md.includes('尚未解决'))
})

test('项目名与自由文本中的 Markdown 被转义', () => {
  const p = proj({
    name: '[点击](http://evil.example) *粗* `code` <b>',
    notes: [note({ body: '# 标题\n- 列表 <img src=x> [链接](http://x.example)', createdAt: at(2026, 12, 30), type: 'decision' })]
  })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('\\[点击\\]'))
  assert.ok(md.includes('\\*粗\\*'))
  assert.ok(md.includes('\\`code\\`'))
  assert.ok(md.includes('\\<b\\>'))
  assert.ok(md.includes('\\<img'))
  assert.ok(!md.includes('[点击](http'))
  assert.ok(!md.includes('<img src=x>'))
  assert.ok(!md.includes('[链接](http://x.example)'))
})

test('竖线与人名中的 Markdown 同样被转义', () => {
  const p = proj({
    name: '甲|乙',
    notes: [note({ body: '张三 [主页](http://z.example) 说 | 分隔', createdAt: at(2026, 12, 30), type: 'decision' })]
  })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('甲\\|乙'))
  assert.ok(md.includes('\\| 分隔'))
  assert.ok(md.includes('张三 \\[主页\\]'))
})

test('裸链接不会被渲染成自动链接', () => {
  const p = proj({ notes: [note({ body: '参考 https://example.com/a 和 www.example.org', createdAt: at(2026, 12, 30), type: 'decision' })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('https\\://example.com/a'))
  assert.ok(md.includes('www\\.example.org'))
  assert.ok(!md.includes('https://example.com'))
  assert.ok(!md.includes('www.example.org'))
})

test('疑似凭据被遮盖', () => {
  const p = proj({ notes: [note({ body: '配置 api_key=abc123456789 与 sk-abcdefghijklmnop 后重启', createdAt: at(2026, 12, 30), type: 'decision' })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('已隐藏'))
  assert.ok(!md.includes('abc123456789'))
  assert.ok(!md.includes('sk-abcdefghijklmnop'))
})

test('不输出本机路径', () => {
  const p = proj({ notes: [note({ body: '见 C:\\Users\\kk\\proj\\a.ts 与 /home/kk/proj/b.ts', createdAt: at(2026, 12, 30), type: 'decision' })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('本机路径'))
  assert.ok(!md.includes('Users'))
  assert.ok(!md.includes('/home/kk'))
})

test('换行被压平，不破坏列表与表格结构', () => {
  const p = proj({ notes: [note({ body: '第一行\n第二行\r\n第三行', createdAt: at(2026, 12, 30), type: 'decision' })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('第一行 第二行 第三行'))
  const decisionLine = md.split('\n').find(l => l.startsWith('- 当周决定 '))
  assert.ok(decisionLine.endsWith('第三行'))
})

test('下一步与已展示内容重复时不再重复输出', () => {
  const p = proj({ notes: [note({ body: '决定甲', createdAt: at(2026, 12, 30), type: 'decision', next: '决定甲' })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.equal(countOf(md, '决定甲'), 1)
  assert.ok(!md.includes('下一步'))
})

test('长列表与长文本会截断并标注剩余数量', () => {
  const tasks = Array.from({ length: 15 }, (_, i) => task({ text: '完成' + i, createdAt: at(2026, 12, 29), doneAt: at(2026, 12, 30) }))
  const p = proj({ tasks, notes: [note({ body: '长'.repeat(400), createdAt: at(2026, 12, 30), type: 'decision' })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('另有 3 项未列出'))
  assert.ok(md.includes('长'.repeat(160)))
  assert.ok(!md.includes('长'.repeat(200)))
})

test('停滞项目段落展示闲置天数与下一步', () => {
  const p = proj({ name: '停滞项目', tasks: [task({ text: '待办', star: true, createdAt: at(2026, 12, 10) })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('## 需要重新跟进'))
  assert.ok(md.includes('停滞项目 已闲置 21 天，可以先做 待办'))
})

test('没有停滞项目时给出明确说明', () => {
  const md = reviewMarkdown(week([]), NOW)
  assert.ok(md.includes('没有连续 7 天以上无活动且仍有未完成项的项目。'))
})

test('说明段落转述 warnings', () => {
  const p = proj({ notes: [note({ createdAt: NOW + DAY })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('## 说明'))
  assert.ok(md.includes('晚于统计时点'))
})

test('reviewMarkdown 对异常输入不抛错', () => {
  for (const v of [null, undefined, 1, 'x']) assert.ok(typeof reviewMarkdown(v, NOW) === 'string')
  const md = reviewMarkdown({ start: 'bad', end: null, totals: null, days: null, projects: null, revisit: null, warnings: null }, NOW)
  assert.ok(md.includes('未知日期'))
  assert.equal(tableRows(md).length, 0)
})

test('周报不含项目符号之外的意外结构', () => {
  const md = reviewMarkdown(week([sample()]), NOW)
  assert.ok(md.startsWith('# 周回顾'))
  assert.ok(md.endsWith('\n'))
  assert.ok(!md.includes('\n\n\n'))
})

// ---------- 第三轮回归 ----------

test('网址里的 s:/ 与 /home/ 不被当成本机路径', () => {
  const p = proj({ notes: [note({ body: '见 https://example.com/s:/docs 和 http://x.example/home/kk/a', createdAt: at(2026, 12, 30), type: 'decision' })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('https\\://example.com/s:/docs'))
  assert.ok(md.includes('http\\://x.example/home/kk/a'))
  assert.ok(!md.includes('本机路径'))
})

test('本机路径与网址同时出现时分别处理', () => {
  const p = proj({ notes: [note({ body: '改的是 C:\\Users\\kk\\a.ts，参考 https://example.com/home/kk', createdAt: at(2026, 12, 30), type: 'decision' })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(md.includes('本机路径'))
  assert.ok(!md.includes('Users'))
  assert.ok(md.includes('https\\://example.com/home/kk'))
})

test('UNC 与正斜杠盘符仍被识别为本机路径', () => {
  const p = proj({ notes: [note({ body: '备份在 \\\\server\\share\\x 与 D:/data/y', createdAt: at(2026, 12, 30), type: 'decision' })] })
  const md = reviewMarkdown(week([p]), NOW)
  assert.ok(!md.includes('server'))
  assert.ok(!md.includes('D:/data'))
  assert.ok(md.includes('本机路径'))
})

test('未来创建的待办不计入 pending', () => {
  const p = proj({ tasks: [task({ text: '现在的', createdAt: at(2026, 12, 30) }), task({ text: '未来的', createdAt: NOW + DAY })] })
  assert.equal(week([p]).projects[0].pending, 1)
})

test('完成时间在未来的待办此刻仍算未完成', () => {
  const p = proj({ tasks: [task({ text: '甲', createdAt: at(2026, 12, 29), doneAt: NOW + DAY })] })
  const row = week([p]).projects[0]
  assert.equal(row.done, 0)
  assert.deepEqual(row.completed, [])
  assert.equal(row.pending, 1)
})

test('未来日志的下一步不会成为项目下一步', () => {
  const p = proj({ notes: [note({ createdAt: at(2026, 12, 30), next: '当周的下一步' }), note({ createdAt: NOW + DAY, next: '未来的下一步' })] })
  const r = week([p])
  assert.equal(r.projects[0].next, '当周的下一步')
  assert.equal(r.totals.notes, 1)
})

test('未来日志不会成为闲置项目的建议', () => {
  const p = proj({ tasks: [task({ text: '旧待办', createdAt: at(2026, 12, 1) })], notes: [note({ createdAt: NOW + DAY, next: '未来的下一步' })] })
  const r = week([p])
  assert.deepEqual(r.projects, [])
  assert.equal(r.revisit.length, 1)
  assert.equal(r.revisit[0].next, '旧待办')
})

test('只有未来待办的项目不进 revisit', () => {
  const p = proj({ createdAt: at(2026, 12, 1), tasks: [task({ text: '未来的', createdAt: NOW + DAY })] })
  assert.deepEqual(week([p]).revisit, [])
})

test('历史周不计算闲置，并说明只在本周提供', () => {
  const p = proj({ tasks: [task({ text: '旧待办', createdAt: at(2026, 12, 1) })] })
  const r = week([p], { offset: -1 })
  assert.deepEqual(r.revisit, [])
  assert.ok(r.warnings.some(w => w.includes('闲置提醒只在本周提供')))
  const md = reviewMarkdown(r, NOW)
  assert.ok(md.includes('导出的是历史周，闲置提醒只在本周提供。'))
  assert.ok(!md.includes('没有连续 7 天以上无活动'))
})

test('当前周没有闲置项目时仍如实说明', () => {
  const md = reviewMarkdown(week([]), NOW)
  assert.ok(md.includes('没有连续 7 天以上无活动且仍有未完成项的项目。'))
  assert.ok(!md.includes('导出的是历史周'))
})