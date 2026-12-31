import { LIMITS, canRead, importance, utf8, redact, cleanText } from './scope.mjs'
import { extractSignals, describeProject, languageOf } from './signals.mjs'

function sorted(entries) {
  return entries.sort((a,b)=>importance(a.path)-importance(b.path) || b.time-a.time || a.path.localeCompare(b.path))
}
// 预览只处理文件名和元数据。此函数不接收文件读取回调，也不保留文件句柄。
export function inspectEntries(entries,report,git=null){
  let readable=0,bytes=0
  const counts=new Map()
  const paths=sorted(entries).map(({path,size})=>{
    const name=languageOf(path)||'其他'
    const group=counts.get(name)||{name,count:0,readable:0}
    group.count++
    counts.set(name,group)
    const eligible=canRead(path,size)&&bytes+size<=LIMITS.textBytes
    if(eligible){group.readable++;readable++;bytes+=size}
    return {path,eligible}
  })
  const groups=[...counts.values()].sort((a,b)=>b.count-a.count)
  return {count:paths.length,readable,bytes,paths,groups,report,git:!!git?.available,notice:git?.warning||''}
}
// 两个版本共用的处理链。读入的正文只在本次分析期间使用，快照不保存源文件。
export async function analyze(entries, readBytes, report, git = null) {
  sorted(entries)
  const inputs = [], signals = [], languages = new Map()
  let latest = 0, totalBytes = 0
  for (let i = 0; i < entries.length; i++) {
    const f = entries[i], name = f.path
    latest = Math.max(latest, f.time)
    totalBytes += f.size
    const lang = languageOf(name) || '其他'
    languages.set(lang,(languages.get(lang)||0)+1)
    let text = ''
    if (canRead(name, f.size)) {
      if (f.size + report.textBytes > LIMITS.textBytes) report.textLimited = true
      else {
        try {
          const bytes = await readBytes(f)
          if (bytes.length > LIMITS.fileBytes || report.textBytes + bytes.length > LIMITS.textBytes) report.textLimited = true
          else {
            text = utf8(bytes)
            report.textBytes += bytes.length
            if (text) report.sampled++
          }
        } catch { report.errors++ }
      }
    }
    if (text && signals.length < LIMITS.signals) {
      const found = extractSignals(name, text)
      for (const item of found) {
        if (signals.length === LIMITS.signals) { report.signalLimited=true; break }
        const body = cleanText(redact(item.text), 180).trim()
        if (!body) continue
        signals.push({ path:name, text:body, line:item.line, kind:item.kind })
      }
      if (found.length >= 40) report.signalLimited = true
    } else if (text) report.signalLimited = true
    // 项目说明和入口推断只需要根级文本，嵌套文件只提供名称。
    inputs.push({path:name, text:name.includes('/') ? '' : text})
    if (i%200===199) await new Promise(resolve=>setTimeout(resolve,0))
  }
  const summary = describeProject(inputs)
  const about = { summary:cleanText(redact(summary.summary),200),
    stack:summary.stack.slice(0,10).map(s=>cleanText(redact(s),48)),
    commands:summary.commands.slice(0,8).map(s=>({label:cleanText(s.label,50),command:cleanText(redact(s.command),140)})) }
  const files = entries.map(({path,time,size})=>({path,time,size})).sort((a,b)=>b.time-a.time || a.path.localeCompare(b.path))
  return { scannedAt:Date.now(), count:files.length, latest, totalBytes, files,
    languages:[...languages].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count),
    signals, about, git, report }
}
