// 交接稿只保存用户核对过的正文。日志和待办引用同一项目中的交接稿，
// 同一交接稿可以对应多轮回复，不再复制回复全文。
export function reference(project, handoffId) {
  if (!handoffId) return {}
  if (!project.handoffs.some(h => h.id === handoffId)) throw Error('找不到对应的交接稿，请重新选择。')
  return { handoffId }
}
export function setReference(project, row, handoffId) {
  if (handoffId) Object.assign(row, reference(project, handoffId))
  else delete row.handoffId
}
export function related(project, handoffId) {
  const linked = item => !!handoffId && item.handoffId === handoffId
  return { notes: project.notes.filter(linked), tasks: project.tasks.filter(linked) }
}
export function linkCounts(project) {
  const counts = new Map()
  for (const row of [...project.notes,...project.tasks]) {
    if (!row.handoffId) continue
    const cur = counts.get(row.handoffId) || { notes:0, tasks:0, done:0 }
    if (row.body !== undefined) cur.notes++
    else { cur.tasks++; if (row.doneAt) cur.done++ }
    counts.set(row.handoffId,cur)
  }
  return counts
}
export function detach(project, handoffId) {
  for (const row of [...project.notes,...project.tasks]) {
    if (row.handoffId === handoffId) delete row.handoffId
  }
}
// 按已分组的资料行精简。固定的本次任务与说明不参与删减，不会在半句话处截断结论。
// 每条资料先分配必要的短版本，再按资料优先级和原有顺序补齐详情。
export function fitDraft(parts,requested=0) {
  const cap=Number.isInteger(requested)&&requested>0?Math.min(requested,120000):120000
  const render=(all=false)=>parts.map(part=>{
    if(typeof part==='string')return part
    const rows=part.rows.map(item=>all?item.text:item.kept).filter(Boolean)
    return rows.length?'\n## '+part.name+'\n'+rows.map(row=>'- '+row).join('\n'):null
  }).filter(v=>v!==null).join('\n').trim()
  const original=render(true)
  if(original.length<=cap)return {text:original,original,omitted:0,shortened:0,over:0}
  // 使用独立副本，便于在不同的字数选择之间反复比较。
  parts=parts.map(part=>typeof part==='string'?part:{...part,rows:part.rows.map(row=>({...row,kept:''}))})
  const candidates=parts.flatMap(part=>typeof part==='string'?[]:part.rows)
  const footer='\n\n部分资料已按篇幅精简，请按需核对原始记录。'
  const allocation=[]
  for(const row of candidates){
    allocation.push({row,value:row.brief||row.text,order:row.priority})
    if(row.brief&&row.brief!==row.text)allocation.push({row,value:row.text,order:row.priority+10})
  }
  allocation.sort((a,b)=>a.order-b.order)
  for(const {row,value,order} of allocation){
    const prev=row.kept
    row.kept=value
    // 优先待办标题必须保留。若与本次任务合计超限，界面会解释原因。
    if(order!==0 && render().length+footer.length>cap)row.kept=prev
  }
  const omitted=candidates.filter(row=>!row.kept).length
  const shortened=candidates.filter(row=>row.kept&&row.kept!==row.text).length
  const text=render()+(omitted||shortened?footer:'')
  return {text,original,omitted,shortened,over:Math.max(0,text.length-cap)}
}
// 从确认后的正文取标题，避免从用户已删掉的配置字段恢复内容。
export function draftTitle(text, fallback) {
  const lines = text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
  const n = lines.indexOf('## 本次交给你的任务')
  const focus = n >= 0 && lines[n+1] && !lines[n+1].startsWith('#') ? lines[n+1] : ''
  const title = (focus || lines[0] || '').replace(/^#+\s*/,'').trim() || fallback
  const symbols = Array.from(title)
  return symbols.length > 72 ? symbols.slice(0,71).join('') + '…' : title
}
