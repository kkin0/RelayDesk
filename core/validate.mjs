import { VERSION, types, modes, tones, marks, kinds, presets, milestoneLimit } from './model.mjs'
import { LIMITS, excluded } from './scope.mjs'
import { compileExclusions } from './ignore.mjs'

export const MAX_BOOK=36*1024*1024
export function checkBook(value) {
  function ok(condition,msg='文件结构错误或数据过长') {
    if (!condition) throw new Error('不能载入工作台。'+msg+'。')
  }
  const str=(v,n=500)=>{ok(typeof v==='string'&&v.length<=n&&!v.includes('\0'));return v}
  const bool=v=>{ok(typeof v==='boolean');return v}
  const num=(v,max=8640000000000000)=>{ok(Number.isSafeInteger(v)&&v>=0&&v<=max);return v}
  const choice=(v,m)=>{ok(typeof v==='string'&&Object.hasOwn(m,v));return v}
  const arr=(values,n,fn)=>{
    ok(Array.isArray(values)&&values.length<=n,'列表无效或条目数超过 '+n)
    return values.map(v=>fn(v))
  }
  const filePath=v=>{ok(!excluded(v),'备份中有不允许的相对路径');return v}
  const identifier=v=>{ok(typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v));return v}
  const unique=values=>{ok(new Set(values.map(x=>x.id)).size===values.length,'记录编号重复');return values}
  const source=s=>({path:filePath(s.path),kind:choice(s.kind,kinds),line:num(s.line,1e8),text:str(s.text,300)})
  function change(s) {
    return {path:filePath(s.path),status:choice(s.status,marks),
      ...(s.previous ? {previous:filePath(s.previous)} : {}),
      ...(s.staged !== undefined ? {staged:bool(s.staged)} : {}),
      ...(s.size !== undefined ? {size:num(s.size)} : {}),
      ...(s.oldSize !== undefined ? {oldSize:num(s.oldSize)} : {})}
  }
  function git(g) {
    return !g ? null : {available:bool(g.available),branch:str(g.branch,180),warning:str(g.warning),total:num(g.total),
      changes:arr(g.changes,LIMITS.changes,change),commits:arr(g.commits,LIMITS.commits,c=>({
        hash:str(c.hash,16),time:num(c.time),title:str(c.title,300)}))}
  }
  function fileIndex(input){
    const rows=arr(input,LIMITS.files,f=>({path:filePath(f.path),size:num(f.size),time:num(f.time)}))
    ok(new Set(rows.map(f=>f.path)).size===rows.length,'同一快照中出现重复路径')
    return rows
  }
  function milestone(m){
    const exclusions=str(m.exclusions??'',3000)
    try {compileExclusions(exclusions)}
    catch(e){ok(false,'快照排除规则有误。'+e.message)}
    ok(str(m.name,60).trim(),'缺少命名快照名称')
    return {id:identifier(m.id),name:m.name,createdAt:num(m.createdAt),scannedAt:num(m.scannedAt),
      git:bool(m.git),exclusions,report:{limited:bool(m.report.limited),errors:num(m.report.errors)},files:fileIndex(m.files)}
  }
  function snapshot(s) {
    if(s===null)return null
    const r=s.report, a=s.about
    const files=fileIndex(s.files)
    ok(s.count===files.length)
    return {files,count:s.count,latest:num(s.latest),scannedAt:num(s.scannedAt),totalBytes:num(s.totalBytes),git:git(s.git),
      languages:arr(s.languages,500,l=>({name:str(l.name,100),count:num(l.count)})),signals:arr(s.signals,LIMITS.signals,source),
      about:{summary:str(a.summary,300),stack:arr(a.stack,20,v=>str(v,100)),
        commands:arr(a.commands,12,c=>({command:str(c.command,200),label:str(c.label,80)}))},
      report:{errors:num(r.errors),skipped:num(r.skipped),customSkipped:num(r.customSkipped??0),sampled:num(r.sampled),textBytes:num(r.textBytes),
        limited:bool(r.limited),textLimited:bool(r.textLimited),signalLimited:bool(r.signalLimited)}}
  }
  function delta(d) {
    return {time:num(d.time),since:num(d.since),changes:arr(d.changes,LIMITS.changes,change),total:num(d.total),
      uncertain:bool(d.uncertain),counts:{modified:num(d.counts.modified),deleted:num(d.counts.deleted),added:num(d.counts.added)}}
  }
  function project(p) {
    ok(tones.includes(p.tone))
    const exclusions = str(p.exclusions??'',3000)
    try {compileExclusions(exclusions)}
    catch(e){ok(false,'项目排除规则有误。'+e.message)}
    const link=r=>r.handoffId===undefined?{}:{handoffId:identifier(r.handoffId)}
    const tasks=unique(arr(p.tasks,5000,t=>{
      ok(t.due===''||typeof t.due==='string'&&/^\d{4}-\d\d-\d\d$/.test(t.due))
      return {id:identifier(t.id),text:str(t.text,300),createdAt:num(t.createdAt),doneAt:num(t.doneAt),star:bool(t.star),due:t.due,
        detail:str(t.detail,4000),source:t.source ? source(t.source):null,...link(t)}
    }))
    const notes=unique(arr(p.notes,5000,n=>({id:identifier(n.id),body:str(n.body,10000),createdAt:num(n.createdAt),updatedAt:num(n.updatedAt),
      type:choice(n.type,types),next:str(n.next,1000),...link(n)})))
    const handoffs=unique(arr(p.handoffs,1000,h=>({id:identifier(h.id),createdAt:num(h.createdAt),title:str(h.title,180),
      text:str(h.text,120000),preset:choice(h.preset,presets)})))
    const milestones=unique(arr(p.milestones??[],milestoneLimit,milestone))
    ok(!milestones.length||p.snapshot,'缺少当前文件快照')
    const known=new Set(handoffs.map(h=>h.id))
    for(const row of [...notes,...tasks])ok(!row.handoffId||known.has(row.handoffId),'有记录指向不存在的交接稿')
    return {id:identifier(p.id),name:str(p.name,100),mode:choice(p.mode,modes),goal:str(p.goal,1500),root:str(p.root,2048),
      tone:p.tone,exclusions,createdAt:num(p.createdAt),updatedAt:num(p.updatedAt),pinned:bool(p.pinned),archived:bool(p.archived),
      ...(p.originId?{originId:identifier(p.originId)}:{}),
      snapshot:snapshot(p.snapshot),scans:arr(p.scans,20,delta),milestones,tasks,notes,handoffs,dismissed:arr(p.dismissed,10000,v=>str(v,900))}
  }
  try {
    ok(value?.format==='RelayDesk'&&(value.version===1||value.version===VERSION),'需要接续数据格式 v1 或 v'+VERSION+' 的 JSON 备份')
    return {format:'RelayDesk',version:VERSION,revision:num(value.revision),current:value.current?identifier(value.current):'',
      projects:unique(arr(value.projects,150,project)),demoHidden:bool(value.demoHidden)}
  } catch (e) {
    if(String(e.message).startsWith('不能载入工作台')) throw e
    throw new Error('不能载入工作台。备份字段缺失或格式不正确。')
  }
}
