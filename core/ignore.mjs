// 扫描前的额外排除规则。纯函数、零依赖，Node 22+ 与现代浏览器通用。
// 只能额外缩小扫描范围，不能放行内置排除项；不做任何 I/O。

const MAX_RULES = 30
const MAX_INPUT = 3000
const MAX_RULE = 120
const CONTROL = /[\x00-\x1f\x7f]/

function fail(line, reason) {
  return new Error('第 ' + line + ' 行排除规则无效：' + reason)
}

// 单段通配匹配。* 匹配段内零个或多个字符，? 匹配一个字符，其余字符按字面量。
// 经典贪心加回退指针，最坏 O(段长 × 模式长)，不存在指数回溯。
function matchSegment(pattern, str) {
  const plen = pattern.length, slen = str.length
  let p = 0, s = 0, star = -1, mark = 0
  while (s < slen) {
    if (p < plen && (pattern[p] === '?' || pattern[p] === str[s])) { p++; s++ }
    else if (p < plen && pattern[p] === '*') { star = p; mark = s; p++ }
    else if (star >= 0) { p = star + 1; mark++; s = mark }
    else return false
  }
  while (p < plen && pattern[p] === '*') p++
  return p === plen
}

function normalize(trimmed, line) {
  if (trimmed.length > MAX_RULE) throw fail(line, '单条规则最多 ' + MAX_RULE + ' 个字符。')
  let s = trimmed.replace(/\\/g, '/')
  if (CONTROL.test(s)) throw fail(line, '含有控制字符。')
  if (s.startsWith('!')) throw fail(line, '不支持反选，这里只能额外排除。')
  if (/^[a-zA-Z]:/.test(s)) throw fail(line, '不支持盘符路径，请写相对项目目录的路径。')
  if (s.startsWith('//')) throw fail(line, '不支持网络路径。')
  if (s === '/') throw fail(line, '不能只写一个斜线。')
  if (s.endsWith('/')) s = s.slice(0, -1)
  if (!s) throw fail(line, '规则为空。')
  let rooted = false
  if (s.startsWith('/')) { rooted = true; s = s.slice(1) }
  if (!s) throw fail(line, '不能只写一个斜线。')
  if (s.endsWith('/')) throw fail(line, '含有空路径段。')
  const segments = s.split('/')
  for (const seg of segments) {
    if (!seg) throw fail(line, '含有空路径段。')
    if (seg === '..') throw fail(line, '不支持上级路径。')
    if (seg === '.') throw fail(line, '不支持当前目录写法。')
    if (seg.includes('**') && seg !== '**') throw fail(line, '双星号必须单独成为一个路径段。')
  }
  const lower = s.toLowerCase()
  return { text: (rooted ? '/' : '') + lower, segments: lower.split('/'), rooted }
}

export function compileExclusions(text = '') {
  if (typeof text !== 'string') throw new Error('排除规则必须是文本。')
  if (text.length > MAX_INPUT) throw new Error('排除规则文本过长：最多 ' + MAX_INPUT + ' 个字符。')
  const lines = text.split(/\r\n?|\n/)
  const compiled = []
  const seen = new Set()
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const rule = normalize(trimmed, i + 1)
    if (seen.has(rule.text)) continue
    seen.add(rule.text)
    compiled.push(rule)
  }
  if (compiled.length > MAX_RULES) {
    throw new Error('排除规则最多 ' + MAX_RULES + ' 条，当前有 ' + compiled.length + ' 条。')
  }

  const prepared = compiled.map(r => {
    const wild = r.segments.map(s => s.includes('*') || s.includes('?'))
    return {
      segments: r.segments,
      wild,
      hasWild: wild.some(Boolean),
      anchored: r.rooted || r.segments.length > 1 || r.segments.includes('**')
    }
  })

  // 两个复用行缓冲，避免每个文件都分配数组。深度由调用方保证不超过 17。
  let rowA = [], rowB = []
  // 锚定规则按「规则段序列匹配路径前缀」判断，命中目录即覆盖其全部后代。
  const matchPrefix = (rule, segs) => {
    const n = segs.length, m = rule.segments.length
    if (!rule.hasWild) {
      if (m > n) return false
      for (let i = 0; i < m; i++) if (rule.segments[i] !== segs[i]) return false
      return true
    }
    if (rowA.length < n + 1) { rowA = new Array(n + 1); rowB = new Array(n + 1) }
    let prev = rowA, cur = rowB
    for (let j = 0; j <= n; j++) prev[j] = j === 0
    for (let i = 0; i < m; i++) {
      const seg = rule.segments[i]
      for (let j = 0; j <= n; j++) cur[j] = false
      if (seg === '**') {
        cur[0] = prev[0]
        for (let j = 1; j <= n; j++) cur[j] = prev[j] || cur[j - 1]
      } else if (!rule.wild[i]) {
        for (let j = 1; j <= n; j++) cur[j] = prev[j - 1] && seg === segs[j - 1]
      } else {
        for (let j = 1; j <= n; j++) cur[j] = prev[j - 1] && matchSegment(seg, segs[j - 1])
      }
      const swap = prev; prev = cur; cur = swap
    }
    for (let j = 0; j <= n; j++) if (prev[j]) return true
    return false
  }
  const matchAnyDepth = (rule, segs) => {
    const seg = rule.segments[0]
    if (!rule.hasWild) return segs.includes(seg)
    for (const s of segs) if (matchSegment(seg, s)) return true
    return false
  }

  const matches = relativePath => {
    if (typeof relativePath !== 'string' || !relativePath) return false
    let p = relativePath.replace(/\\/g, '/').toLowerCase().replace(/^(?:\.\/)+/, '')
    if (p.endsWith('/')) p = p.slice(0, -1)
    const segs = p.split('/').filter(Boolean)
    if (!segs.length) return false
    for (const rule of prepared) {
      if (rule.anchored ? matchPrefix(rule, segs) : matchAnyDepth(rule, segs)) return true
    }
    return false
  }

  return { rules: compiled.map(r => r.text), matches }
}