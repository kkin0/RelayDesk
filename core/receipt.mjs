import { redact } from './scope.mjs'

// 工作回执：把 AI 的中文回复解析成可编辑的进展记录与候选行动项。
// 纯函数，不做 I/O，不执行任何内容，不修改传入数据。回复文本一律当作不可信资料。

const MAX_INPUT = 60000
const REDACT_OVERLAP = 4000
const MAX_SUMMARY = 1600
const MAX_ITEM = 300
const MAX_SUGGESTIONS = 20
const LINE_SCAN = 2000
const SECTION_TEXT = 400

const FENCE = /^\s{0,3}(`{3,}|~{3,})(.*)$/
const TASK_LINE = /^\s{0,3}(?:[-*+]|\d{1,3}[.)])\s+\[([ \t xX✓✔]*)\]\s*(.*)$/
const LIST_LINE = /^\s{0,3}(?:[-*+]|\d{1,3}[.)、．]|[（(]\d{1,3}[)）]|[①-⑩])\s*(.*)$/
const INLINE_NEXT = /^(?:下一步|待办|建议|后续|尚未完成|接下来)[:：]\s*(.+)$/
const LEAD_SYMBOL = /^[\s✔✓✅☐•·▪\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F*-]+/u
const COMMAND = /^(?:[$>]\s*)?(?:npm|npx|yarn|pnpm|bun|node|git|python3?|pip3?|cargo|make|dotnet|docker|curl|wget|rm|mv|cp|mkdir|cd|ls|cat|echo|sh|bash|zsh|powershell|cmd|pytest|jest|vitest)\b/i
const DISCLAIMER = /(?:仅供参考|不构成|免责|自行判断|不作为.{0,12}依据|建议咨询专业)/
const VAGUE = /^(?:继续努力|加油|保持沟通|注意质量|持续关注|后续跟进|再接再厉|保持进度|继续推进|做好跟进|注意风险|保持关注|加强协作|提升质量|无|暂无|略|待定|N\/A)$/i
const DONE_PREFIX = /^(?:已完成|已修复|已解决|已处理|已实现)/

const SECTION_WORDS = [
  ['done', /^(?:已完成|已完成工作|已完成事项|完成内容|完成的工作|本次修改|修改内容|本次改动|改动内容|已实现|实现内容|工作成果|成果)$/],
  ['verify', /^(?:验证|验证结果|验证情况|测试结果|测试|自测|验收)$/],
  ['risk', /^(?:阻碍|风险|阻碍\s*[/／]\s*风险|风险与阻碍|问题|阻塞|遗留问题|已知问题|遗留)$/],
  ['next', /^(?:下一步|下一步计划|下一步工作|待办|待办事项|建议|后续|后续工作|后续计划|尚未完成|未完成|未完成事项|接下来|待跟进|TODO)$/i],
  ['other', /^(?:总结|概述|说明|背景|目标|小结|备注)$/]
]

function cut(value, max) {
  const s = String(value)
  if (s.length <= max) return s
  let end = max
  const code = s.charCodeAt(end - 1)
  if (code >= 0xd800 && code <= 0xdbff) end--
  return s.slice(0, end)
}
function norm(value) {
  return String(value).toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
}
function sentences(value) {
  return String(value).split(/(?<=[。！？!?])/).map(s => s.trim()).filter(Boolean)
}
function fenceChange(line, fence) {
  const m = FENCE.exec(line)
  if (!m) return fence
  const run = m[1]
  if (!fence) return { ch: run[0], len: run.length }
  if (run[0] === fence.ch && run.length >= fence.len && !m[2].trim()) return null
  return fence
}
function cleanItem(raw) {
  let t = String(raw)
  t = t.replace(/^\s*(?:[-*+]|\d{1,3}[.)、．]|[（(]\d{1,3}[)）]|[①-⑩])\s*/, '')
  t = t.replace(/^\[[ xX✓✔]?\]\s*/, '')
  t = t.replace(/^(?:TODO|FIXME|待办|建议|下一步|后续)[:：]\s*/i, '')
  t = t.replace(/\*\*|__|`/g, '')
  t = t.replace(LEAD_SYMBOL, '')
  return t.replace(/\s+/g, ' ').trim()
}
// 纯路径判定要容纳中文目录名与文件名，不能只看 \w。
function isPathOnly(t) {
  if (!t || /\s/.test(t) || !/[/\\]/.test(t)) return false
  if (/^(?:https?|ftp):\/\//i.test(t)) return false
  if (/^(?:[a-zA-Z]:[\\/]|\\\\|\/|\.\/|~\/)/.test(t)) return true
  if (/\.[A-Za-z0-9]{1,8}$/.test(t)) return true
  return (t.match(/[/\\]/g) || []).length >= 2
}
// 中文两字词（复测、发布、甲项）是明确行动项，只丢单字碎片；套话交给词表判断。
function isNoise(t) {
  return !t || t.length < 2 || VAGUE.test(t) || DISCLAIMER.test(t) || isPathOnly(t)
}
function isSkippable(t) {
  return isNoise(t) || DONE_PREFIX.test(t) || COMMAND.test(t)
}
function sectionKind(s) {
  for (const [kind, re] of SECTION_WORDS) if (re.test(s)) return kind
  return null
}
// 识别 ATX 标题、星号粗体小标题、中文编号标题和带冒号的短标题。
function headingOf(raw) {
  const s0 = raw.trim()
  if (!s0 || s0.length > 60) return null
  if (/^(?:[-*+]|\d{1,3}[.)])\s/.test(s0)) return null
  let s = s0, strong = false
  const atx = /^#{1,6}\s+(.+)$/.exec(s)
  if (atx) { s = atx[1]; strong = true }
  const bold = /^\*\*(.+?)\*\*[:：]?$/.exec(s) || /^__(.+?)__[:：]?$/.exec(s)
  if (bold) { s = bold[1]; strong = true }
  s = s.replace(/^【(.+)】$/, '$1').replace(/[:：]\s*$/, '').trim()
  s = s.replace(/^[一二三四五六七八九十\d]{1,3}[、.．)）]\s*/, '').trim()
  s = s.replace(/^\*+|\*+$/g, '').trim()
  const kind = sectionKind(s)
  if (kind) {
    if (!strong && s.length > 20) return null
    return { kind, title: s }
  }
  // 明确的标题即使不在词表里也要断开当前小节，避免把附录当成行动项来源。
  if (strong) return { kind: 'other', title: s }
  return null
}
// 进展记录只引用小节里的真实文字，命令行与「已完成」前缀在这里不算噪声。
function sectionText(section) {
  let out = ''
  for (const item of section.items) {
    const t = cleanItem(item.text)
    if (isNoise(t)) continue
    out += out ? (item.list ? '，' : ' ') + t : t
  }
  return out
}

export function parseReceipt(text, existingTasks = []) {
  if (typeof text !== 'string' || !text.trim()) {
    return { summary: '', next: '', suggestions: [], warnings: ['没有可解析的文本。'] }
  }
  const warnings = []
  // 先遮盖凭据再截断，避免截断把凭据的前半截露出来。多留一段重叠覆盖边界。
  const bounded = text.length > MAX_INPUT + REDACT_OVERLAP ? text.slice(0, MAX_INPUT + REDACT_OVERLAP) : text
  const masked = redact(bounded)
  if (masked !== bounded) warnings.push('已遮盖疑似凭据，请自行核对原文。')
  let body = masked.replace(/\r\n?/g, '\n')
  if (body.length > MAX_INPUT) body = cut(body, MAX_INPUT)
  if (text.length > MAX_INPUT) warnings.push('文本超过 ' + MAX_INPUT + ' 字，只处理了前部。')

  const existing = new Set()
  for (const t of Array.isArray(existingTasks) ? existingTasks : []) {
    if (t && typeof t === 'object' && typeof t.text === 'string') {
      const key = norm(t.text)
      if (key) existing.add(key)
    }
  }

  const lines = body.split('\n')
  const sections = []
  const bodyLines = []
  const suggestions = []
  const seen = new Set()
  let section = null
  let fence = null
  let overflow = false

  const add = (rawText, no) => {
    if (suggestions.length >= MAX_SUGGESTIONS) { overflow = true; return }
    const t = cut(cleanItem(rawText), MAX_ITEM).trim()
    if (isSkippable(t)) return
    const key = norm(t)
    if (!key || seen.has(key)) return
    seen.add(key)
    suggestions.push({ text: t, line: no, duplicate: existing.has(key) })
  }

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]
    const line = rawLine.length > LINE_SCAN ? cut(rawLine, LINE_SCAN) : rawLine
    const no = i + 1
    const trimmed = line.trim()
    if (fence) {
      if (fenceChange(line, fence) !== fence) fence = null
      continue
    }
    const opened = fenceChange(line, null)
    if (opened) { fence = opened; continue }
    if (!trimmed || /^>/.test(trimmed)) continue
    const head = headingOf(line)
    if (head) {
      section = { kind: head.kind, title: head.title, items: [] }
      sections.push(section)
      continue
    }
    const task = TASK_LINE.exec(line)
    if (task) {
      if (!task[1].trim()) add(task[2], no)
      continue
    }
    const inline = INLINE_NEXT.exec(trimmed.replace(/\*\*|__/g, ''))
    if (inline) {
      add(inline[1], no)
      section = { kind: 'next', title: '下一步', items: [] }
      sections.push(section)
      continue
    }
    if (!section || section.kind === 'other') {
      if (bodyLines.length < 6) bodyLines.push(trimmed)
      continue
    }
    const list = LIST_LINE.exec(line)
    if (section.kind === 'next') {
      if (list) {
        section.items.push({ text: list[1], list: true })
        add(list[1], no)
      } else {
        section.items.push({ text: trimmed, list: false })
        for (const piece of sentences(trimmed)) add(piece, no)
      }
      continue
    }
    section.items.push({ text: list ? list[1] : trimmed, list: Boolean(list) })
  }

  const parts = []
  for (const s of sections) {
    if (s.kind !== 'done' && s.kind !== 'verify' && s.kind !== 'risk') continue
    const t = sectionText(s)
    if (t) parts.push(s.title + ' ' + cut(t, SECTION_TEXT))
  }
  let summary = parts.join('\n')
  if (!summary) summary = sentences(bodyLines.map(cleanItem).filter(t => t && !isNoise(t)).join(' ')).slice(0, 2).join('')
  if (summary.length > MAX_SUMMARY) warnings.push('进展记录超过 ' + MAX_SUMMARY + ' 字，已截断。')
  summary = cut(summary, MAX_SUMMARY).trim()
  if (!summary) warnings.push('没有识别出进展内容。')
  if (!suggestions.length) warnings.push('没有识别出可导入的行动项。')
  if (overflow) warnings.push('行动项超过 ' + MAX_SUGGESTIONS + ' 条，只保留前 ' + MAX_SUGGESTIONS + ' 条。')

  const first = suggestions.find(s => !s.duplicate)
  return { summary, next: first ? first.text : '', suggestions, warnings }
}