import { types, kinds, modes, marks, tones, presets, dayKey, timeLabel, signalsFor, byTask, isLate, needsAttention, ordered, signalKey, activityFor } from '../core/model.mjs'
import { ico, logo } from './art.mjs'
import { landscape } from './landscape.mjs'
import { standalone } from './bridge.mjs'
import { weekView } from './weekly.mjs'
import { linkCounts } from '../core/handoff.mjs'

export const esc=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
export const attr=v=>esc(v).replace(/\n/g,'&#10;')
export const sizeText=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':n>=1024?(n/1024).toFixed(1)+' KB':n+' B'
export const cleanDay=t=>dayKey(t).slice(5).replace('-','/') 
export const shortTime=t=>timeLabel(t).slice(11)
const calendarOffset=offset=>{const dt=new Date();dt.setDate(dt.getDate()+offset);return dayKey(dt)}
export function ago(t,clock=false){
  if(!t)return '还没有记录'
  const d=dayKey(t), mm=clock?' '+shortTime(t):''
  const n=Math.floor((Date.now()-t)/60000)
  if(n>=0&&n<1)return '刚刚'
  if(n>=1&&n<60&&!clock)return n+' 分钟前'
  if(d===calendarOffset(0))return '今天 '+shortTime(t)
  if(d===calendarOffset(-1))return '昨天'+mm
  if(d===calendarOffset(-2))return '前天'+mm
  return (d.slice(0,4)===dayKey().slice(0,4)?cleanDay(t):d)+mm
}
function dueText(str){
  if(!str)return ''
  if(str===dayKey())return '今天'
  if(str===calendarOffset(1))return '明天'
  if(str===calendarOffset(-1))return '昨天'
  const [,m,d]=str.split('-')
  return (str.slice(0,4)!==dayKey().slice(0,4)?str.slice(0,4)+' 年 ':'')+Number(m)+' 月 '+Number(d)+' 日'
}
export function btn(act,label,icon='',cls='btn',attrs=''){
  return `<button type="button" class="${cls}" data-act="${act}" ${attrs}>${icon?ico(icon,cls.includes('sm')?15:17):''}${label?'<span>'+esc(label)+'</span>':''}</button>`
}
export function ib(act,label,icon,attrs='',cls=''){
  return `<button type="button" class="ib ${cls}" aria-label="${attr(label)}" title="${attr(label)}" data-act="${act}" ${attrs}>${ico(icon)}</button>`
}
export function empty(icon,title,body='',action=''){
  return `<div class="empty"><div class="empty-art">${ico(icon,25)}</div><strong>${esc(title)}</strong>${body?'<p>'+esc(body)+'</p>':''}${action}</div>`
}
export function input(name,title,value='',placeholder='',length=100,extra=''){
  return `<label class="field"><span>${esc(title)}</span><input name="${name}" value="${attr(value)}" placeholder="${attr(placeholder)}" maxlength="${length}" ${extra}></label>`
}
export function area(name,title,value='',ph='',max=10000,rows=5,extra=''){
  return `<label class="field"><span>${esc(title)}</span><textarea name="${name}" placeholder="${attr(ph)}" rows="${rows}" maxlength="${max}" ${extra}>${esc(value)}</textarea></label>`
}
export const projectBy=(s,pid=s.pid)=>s.book.projects.find(p=>p.id===pid)
export const realProjects=s=>s.book.projects.filter(p=>p.mode!=='demo')
export const visibleProjects=s=>s.book.projects.filter(p=>!p.archived&&!(p.mode==='demo'&&s.book.demoHidden))
const pid=p=>'data-pid="'+p.id+'"'
export const ref=(p,r)=>pid(p)+' data-id="'+(typeof r==='string'?r:r.id)+'"'
const counts=p=>p.tasks.filter(t=>!t.doneAt).length
const match=(str,q)=>!q||String(str).toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())
export function projectIcon(p,large=false){
  return `<span class="picon ${p.tone} ${large?'big':''}">${p.mode==='demo'?ico('mountain',large?23:17):esc(Array.from(p.name.trim())[0]||'·')}</span>`
}
function count(n){return `<span class="count">${n}</span>`}
const navList=[['all','全部项目','grid'],['tasks','待办清单','done'],['notes','工作日志','book'],['history','交接记录','handoff'],['review','周回顾','bars']]
const other=[['data','数据管理','database'],['guide','使用指南','help']]
const actionBtn=(act,label,icon,attributes='')=>btn(act,label,icon,'btn sm ghost',attributes)
const navNames=Object.fromEntries([...navList,...other].map(([key,name])=>[key,name]))
function sidebar(s,p){
  const visible=visibleProjects(s), n=visible.reduce((total,p)=>total+counts(p),0)
  const nav=([key,label,icon])=>`<button class="nav ${s.view===key?'active':''}" data-act="nav" data-view="${key}" ${s.view===key?'aria-current="page"':''}>${ico(icon,18)}<span>${label}</span>${key==='tasks'&&n?count(n):''}</button>`
  return `<aside id="side" aria-label="侧边栏">
    <div class="brand"><button class="branding" data-act="nav" data-view="all">${logo}<b>接续</b><span>RelayDesk</span></button>${ib('menu','关闭导航','close','','mobile')}</div>
    <button class="search-button" data-act="search">${ico('search',16)}<span>搜索</span><kbd>Ctrl K</kbd></button>
    <nav aria-label="工作区">${navList.map(nav).join('')}</nav>
    <div class="side-title"><span>我的项目</span>${ib('add','添加项目','plus')}</div>
    <div class="side-projects">${ordered(visible).map(item=>{
      const current=s.view==='project'&&item.id===p?.id
      return `<button data-act="project" ${pid(item)} class="nav project-link ${current?'active':''}" title="${attr(item.name)}" ${current?'aria-current="page"':''}>${projectIcon(item)}<span class="ellipsis">${esc(item.name)}</span>${item.pinned?ico('pin',14):item.mode==='demo'?'<small>示例</small>':''}</button>`
    }).join('')||'<p class="subtle">还没有添加项目</p>'}</div>
    <div class="side-base">${btn('add','添加项目','plus','btn add-project')}<nav>${other.map(nav).join('')}</nav>
    <div class="local-state">${ico('shield',15)}<span>${standalone?'单文件版':'本机版'} · 仅存本地</span></div></div>
  </aside><button class="scrim" aria-label="关闭侧边栏" data-act="menu" tabindex="-1"></button>`
}
function header(s,p) {
  const inside=s.view==='project'&&p
  const crumb=inside?`<button class="crumb-link" data-act="nav" data-view="all">项目</button>${ico('right',13)}<strong class="ellipsis">${esc(p.name)}</strong>${p.mode==='demo'?btn('demoInfo','示例项目','','tag demo'):''}`:`<strong>${navNames[s.view]||'接续'}</strong>`
  const action=s.view==='review'?btn('weekExport','导出周报','download','btn primary'):inside ? `${p.snapshot&&p.mode!=='demo'?btn('refresh','重新扫描','refresh','btn light refresh-button',pid(p)):''}${btn('receipt','整理回复','inbox','btn light receipt-button',pid(p)+' aria-label="整理回复" title="粘贴助手回复，提取日志与待办"')}${btn('compose','生成交接稿','handoff','btn primary',pid(p))}`:
    ['all','tasks','notes','history'].includes(s.view)?btn(s.view==='all'||!visibleProjects(s).length?'add':s.view==='tasks'?'task':s.view==='notes'?'note':'compose',!visibleProjects(s).length?'添加项目':({all:'添加项目',tasks:'新增待办',notes:'写日志',history:'生成交接稿'})[s.view],s.view==='history'?'handoff':'plus','btn primary'):''
  const state=s.saveError?'保存失败':s.saving?'正在保存':s.memory?'仅本次可用':'已保存在本机'
  return `<header class="top"><div class="crumb">${ib('menu','打开导航','menu','','mobile')}${ib('collapse',s.compact?'展开侧边栏':'收起侧边栏','sidebar','','desktop')}<span class="bar-divider"></span>${crumb}</div>
    <div class="actions"><button class="sync" data-act="nav" data-view="data" title="查看数据存放位置"><i class="dot"></i><span id="sync">${state}</span></button>${action}</div></header>`
}
function hero(p) {
  const q=p.snapshot,g=q?.git
  const facts=[g?.available?[ico('branch',15),g.branch]:[ico('folder',15),p.mode==='notes'?'手动记录':modes[p.mode]],
    q?[ico('files',15),q.count+' 个文件']:[ico('done',15),counts(p)+' 项待办'],
    q?[ico('refresh',14),ago(q.scannedAt)+'扫描']:[ico('clock',14),ago(p.updatedAt)+'更新']]
  return `<section class="hero ${p.tone}">${landscape(p.tone)}
    <div class="hero-info"><div class="hero-title"><h1 title="${attr(p.name)}">${esc(p.name)}</h1>${ib('manage','项目设置与更多操作','more',pid(p))}</div>
      <p class="hero-goal">${esc(p.goal||q?.about.summary||'写下项目目标，下一次更快找到方向。')}</p>
      <div class="facts">${facts.map(([icon,val])=>`<span title="${attr(val)}">${icon}<span class="ellipsis">${esc(val)}</span></span>`).join('')}</div>
    </div></section>`
}
const panelTitle=(icon,text,after='',extra='')=>`<div class="panel-head"><div class="panel-label">${ico(icon,19)}<h2>${esc(text)}</h2>${extra}</div>${after}</div>`
function tabs(s,p) {
  const items=[['home','概览'],['files','文件与变更'],['signals','项目线索',signalsFor(p).length],['notes','日志'],['history','交接稿']]
  return `<nav class="tabs" aria-label="项目详情">${items.map(([key,label,n])=>`<button class="${s.tab===key?'active':''}" data-act="tab" data-tab="${key}" ${s.tab===key?'aria-current="page"':''}>${label}${n?count(n):''}</button>`).join('')}</nav>`
}
export function taskRow(p,t,global=false){
  const a=ref(p,t),done=!!t.doneAt, overdue=isLate(t)
  return `<div class="task-row ${done?'completed':''}">
    <button class="checkmark" role="checkbox" aria-checked="${done}" data-act="check" ${a} aria-label="${attr(t.text)}">${ico('check',14)}</button>
    <button class="task-text" data-act="task" ${a}><span>${esc(t.text)}</span>${t.source?'<small class="src-ref">'+ico('code',13)+esc(t.source.path)+':'+t.source.line+'</small>':''}</button>
    ${global?`<button class="tag proj-tag ${p.tone}" data-act="project" ${pid(p)}>${esc(p.name)}</button>`:''}
    ${t.due&&!done?`<span class="due ${overdue?'late':t.due===dayKey()?'today':''}" title="${t.due}">${ico('calendar',13)}${overdue?'逾期 · ':''}${dueText(t.due)}</span>`:done?'': ''}
    ${done?'<small>'+ago(t.doneAt)+'</small>':ib('star',t.star?'取消优先':'标记优先','star',a,t.star?'starred':'unstarred')}
  </div>`
}
function taskPanel(s,p){
  const pending=p.tasks.filter(t=>!t.doneAt).sort(byTask), done=p.tasks.filter(t=>t.doneAt).sort(byTask)
  const n=p.tasks.length
  const openRows=s.moreTasks?pending:pending.slice(0,6)
  const progress=n?`<div class="progress-wrap"><span class="progress" role="progressbar" aria-label="项目待办完成度" aria-valuenow="${done.length}" aria-valuemin="0" aria-valuemax="${n}"><i style="width:${done.length/n*100}%"></i></span><small>${done.length} / ${n}</small></div>`:''
  return `<section class="panel task-panel">
    ${panelTitle('done','项目待办',actionBtn('task','新增','plus',pid(p)),progress)}
    <div class="task-list">${openRows.map(t=>taskRow(p,t)).join('')||empty('done',n?'已完成所有待办':'还没有待办',n?'可以把今天的进度记进日志。':'从一件能动手的小事开始。',actionBtn(n?'note':'task',n?'写日志':'新增待办','plus',pid(p)))}</div>
    ${pending.length>6?btn('moreTasks',s.moreTasks?'收起待办':'另有 '+(pending.length-6)+' 条待办','down','text-link compact'):''}
    ${done.length?`<div class="done-list"><button data-act="showDone" class="disclose" aria-expanded="${s.done}">${ico(s.done?'down':'right',14)}已完成 · ${done.length}</button>${s.done?done.map(t=>taskRow(p,t)).join(''):''}</div>`:''}
  </section>`
}
function lastNote(p){
  const n=p.notes[0]
  return `<section class="panel resume">
    ${panelTitle('book','上次停在这里',actionBtn('note','写日志','edit',pid(p)))}
    ${n?`<button class="resume-body" data-act="note" ${ref(p,n)}>
      <span class="note-meta"><span class="tag ${n.type}">${types[n.type]}</span>${ago(n.createdAt,true)}</span>
      <span class="note-preview">${esc(n.body)}</span>
      ${n.next?`<span class="next-block"><b>${ico('arrow',15)}下一步</b><span>${esc(n.next)}</span></span>`:''}</button>`:empty('edit','留一句给下次的自己','记下刚做完的事、卡点和下一步。',actionBtn('note','写第一篇日志','plus',pid(p)))}
    </section>`
}

function rowPath(p,f,opts={}) {
  const status=f.status
  const full=f.path, name=full.slice(full.lastIndexOf('/')+1), parent=full.slice(0,full.length-name.length)
  const index=opts.index??p.snapshot.files.findIndex(item=>item.path===full)
  const data=index<0?'data-path="'+attr(full)+'"':'data-index="'+index+'"'
  return `<button data-act="file" ${pid(p)} ${data} class="file-row" title="${attr(full+(f.previous?' ← '+f.previous:''))}">
    <span class="file-icon ${status||''}">${ico(/\.(?:md|txt|rst|tex)$/i.test(full)?'note':'code',16)}</span>
    <div class="file-path"><span>${esc(name)}</span>${parent?'<small class="ellipsis">'+esc(parent.slice(0,-1))+'</small>':''}</div>
    ${f.staged?'<small class="stage">已暂存</small>':''}
    ${status?`<span class="tag ${status}">${opts.delta&&status==='deleted'?'未再发现':marks[status]}</span>`:`<small class="file-size">${sizeText(f.size)}</small><small>${ago(f.time)}</small>`}
  </button>`
}
function changesPanel(p){
  const q=p.snapshot,g=q?.git,d=p.scans[0]
  if(!q)return `<section class="panel">${panelTitle('folder','项目文件')}${empty('folderPlus','关联项目文件夹','读取文件变化并发现待办线索，源文件将保持原样。',btn('attach','选择目录','folderPlus','btn light',pid(p)))}</section>`
  const isGit=!!g?.available, change=isGit&&g.changes.length, diff=!isGit&&d?.total
  const rows=change?g.changes:diff?d.changes:q.files
  const title=change?'未提交改动':diff?'最近一次变化':'最近修改'
  return `<section class="panel">
    ${panelTitle('branch',title,btn('tab','查看全部','right','text-link reverse','data-tab="files" data-sub="'+(change?'changes':diff?'diff':'inventory')+'"'),count(change?g.total:diff?d.total:q.count))}
    <div class="file-list">${rows.slice(0,4).map(f=>rowPath(p,f,{delta:diff})).join('')||empty('folder','没有可显示的文件','可以在文件页检查读取范围。')}</div></section>`
}
function activityPanel(p){
  const events=activityFor(p), items=[]
  for(let i=13;i>=0;i--){
    const date=calendarOffset(-i),rows=events.filter(e=>dayKey(e.time)===date)
    items.push({date,rows,n:rows.length})
  }
  const total=items.reduce((n,d)=>n+d.n,0),max=Math.max(3,...items.map(d=>d.n))
  return `<section class="panel trends">
    ${panelTitle('pulse','项目活动',btn('activity','近 14 天','right','text-link reverse',pid(p)))}
    <div class="trend-body"><div class="metric"><strong>${total}</strong> 条动态<span class="sep">·</span> 活跃 ${items.filter(d=>d.n).length} 天</div>
    <div class="spark">${items.map(({date,n})=>`<button type="button" data-act="activity" ${pid(p)} data-day="${date}" title="${date} · ${n} 条动态" aria-label="${date}，${n} 条动态"><i class="${n?'':'zero'}" style="height:${n?Math.max(12,n/max*100):5}%"></i></button>`).join('')}</div>
    <div class="axis"><span>${items[0].date.slice(5).replace('-','/')}</span><span>${items[6].date.slice(5).replace('-','/')}</span><span>今天</span></div></div></section>`
}
function overview(s,p){
  const count=signalsFor(p).length
  return `<div class="overview"><div class="column primary-col">${taskPanel(s,p)}${changesPanel(p)}</div><div class="column secondary-col">${lastNote(p)}${activityPanel(p)}
    ${count?`<button class="hint-card" data-act="tab" data-tab="signals">${ico('bulb',20)}<span><strong>${count} 条待核实线索</strong><small>把文件里的标记转成待办</small></span>${ico('right',16)}</button>`:''}</div></div>`
}
export function segmented(action,pairs,current,extra=''){
  return `<div class="segment">${pairs.map(([v,label,n])=>`<button type="button" data-act="${action}" data-value="${v}" ${extra} aria-pressed="${current===v}">${esc(label)}${n!==undefined?'<small>'+n+'</small>':''}</button>`).join('')}</div>`
}
function searchField(s,placeholder){
  return `<label class="inline-search">${ico('search',16)}<input id="filter" type="search" autocomplete="off" aria-label="${attr(placeholder)}" placeholder="${attr(placeholder)}" value="${attr(s.query)}"></label>`
}
const noMatch=()=>empty('search','没有匹配结果','试试更短的关键词，或切换筛选条件。')
function cap(s,rows,fn){
  return rows.slice(0,s.limit).map(fn).join('')+(rows.length>s.limit?btn('more','查看更多 · 还有 '+(rows.length-s.limit)+' 项','down','text-link load-more'):'')
}
function sectionFile(s,p) {
  const q=p.snapshot
  if(!q)return changesPanel(p)
  const g=q.git
  const parts=[['inventory','文件',q.count],['diff','扫描对比',p.scans.length]]
  if(g?.available)parts.unshift(['changes','未提交',g.total],['commits','提交',g.commits.length])
  const sub=parts.find(x=>x[0]===s.sub)?.[0]||parts[0][0]
  const query=s.query
  let rows=[], inner='',note=''
  if(sub==='inventory') {
    rows=q.files.map((f,index)=>({f,index})).filter(({f})=>match(f.path,query))
    inner=cap(s,rows,({f,index})=>rowPath(p,f,{index}))
    note='按修改时间从新到旧排列 · '+sizeText(q.totalBytes)
  } else if(sub==='changes') {
    rows=g.changes.filter(f=>match(f.path,query))
    inner=cap(s,rows,f=>rowPath(p,f))
    if(!g.total)inner=empty('done',g.warning?'Git 状态不完整':'工作区没有可见改动',g.warning||'这次扫描没有发现范围内的未提交文件。')
    note=g.branch+(g.total>g.changes.length?' · 仅展示前 '+g.changes.length+' 项':'')
  } else if(sub==='commits'){
    rows=g.commits.filter(c=>match(c.title+' '+c.hash,query))
    inner=cap(s,rows,c=>`<div class="commit-row">${ico('commit',19)}<span>${esc(c.title)}</span><code>${esc(c.hash)}</code><small>${ago(c.time,true)}</small></div>`)
    if(!g.commits.length)inner=empty('branch','未读取到提交','空仓库中可以先使用待办和日志。')
    note=g.branch+' · 最多显示最近 70 条提交'
  } else {
    inner=p.scans.map((d,i)=>{
      const files=d.changes.filter(f=>match(f.path,query))
      if(query&&!files.length)return ''
      return `<details class="delta" ${i===0||query?'open':''}>
        <summary><span>${ago(d.since,true)} → ${ago(d.time,true)}</span><small>新增 ${d.counts.added} · 修改 ${d.counts.modified} · 未再发现 ${d.counts.deleted}</small></summary>
        ${d.uncertain?'<div class="warning">有文件跳过或超出读取范围，以上差异可能不完整。</div>':''}
        ${files.map(f=>rowPath(p,f,{delta:true})).join('')}${d.total>d.changes.length?'<p class="hint">保留前 '+d.changes.length+' 条变化。</p>':''}</details>`
    }).join('')
    if(!p.scans.length)inner=empty('swap','还没有文件变化','再次扫描时，接续会按相对路径、大小和修改时间对比。')
    note='只保留有变化的最近 20 次扫描。未再发现也可能是文件移出了读取范围。'
  }
  const limited=q.report.limited||q.report.errors||q.report.textLimited
  const commands=q.about.commands
  const palette=['#167260','#7ab6a5','#e9b568','#7f98ba','#a68aba','#e29576','#9cabac']
  return `<div class="overview files-grid"><section class="panel">
    <div class="toolbar">${segmented('sub',parts,sub)}${searchField(s,sub==='commits'?'搜索提交':'查找文件')}</div>
    <div class="list-caption">${esc(note)}</div>
    <div class="file-list expanded">${inner||noMatch()}</div></section>
    <div class="column"><section class="panel meta">${panelTitle('folder','项目资料',ib('scope','查看扫描范围','info',pid(p)))}
      <div class="panel-body">
      <div class="mono-box path-box"><span>${esc(p.root||(p.mode==='demo'?'示例文件夹 / 山野手记':'当前为离线快照，重新关联目录后可继续扫描。'))}</span>${p.root&&p.mode==='local'?ib('copyFolder','复制文件夹路径','copy',pid(p)):''}</div>
      <p class="subtle">${timeLabel(q.scannedAt)} 读取 · ${q.report.sampled} 份文本</p>
      ${q.about.stack.length?`<div class="stack">${q.about.stack.map(x=>'<span class="tag">'+esc(x)+'</span>').join('')}</div>`:''}
      ${g?.warning?'<div class="warning">'+esc(g.warning)+'</div>':''}
      ${limited?btn('scope','部分内容未读取','alert','text-link warn',pid(p)):''}
      ${q.count?`<h3>文件组成</h3><div class="lang-bar">${q.languages.map((l,i)=>'<span style="background:'+palette[Math.min(i,6)]+';width:'+100*l.count/q.count+'%"></span>').join('')}</div>
      <div class="languages">${q.languages.slice(0,6).map((l,i)=>`<span><i style="background:${palette[i]}"></i>${esc(l.name)} <small>${l.count}</small></span>`).join('')}</div>`:''}
      ${p.mode!=='demo'?btn('attach','重新关联目录','folderPlus','btn sm light wide',pid(p)):''}</div></section>
    <section class="panel meta milestones">${panelTitle('timer','命名快照',actionBtn('newMark','保留本次','plus',pid(p)))}
      <div class="panel-body"><p class="subtle">${p.milestones?.length?'选一份快照，查看从那时到最近扫描的变化。':'给当前文件清单起个名字，以后重新扫描时就能回看这段时间的变化。'}</p>
        ${(p.milestones||[]).map(m=>`<button type="button" class="mark-row" data-act="viewMark" ${ref(p,m)}>
          <span><strong class="ellipsis">${esc(m.name)}</strong><small>${timeLabel(m.scannedAt)} · ${m.files.length} 个文件</small></span>
          ${ico('right',16)}</button>`).join('')}
      </div></section>
    ${commands.length?`<section class="panel meta">${panelTitle('code','常用命令')}<div class="panel-body"><p class="subtle">根据项目清单推断。仅供复制，运行前请检查脚本。</p>
      ${commands.map((c,i)=>`<div class="command"><div><small>${esc(c.label)}</small><code>${esc(c.command)}</code></div>${ib('copyCmd','复制命令','copy','data-index="'+i+'" '+pid(p))}</div>`).join('')}</div></section>`:''}</div></div>`
}
function sectionSignals(s,p){
  if(!p.snapshot)return changesPanel(p)
  const opened=signalsFor(p), muted=signalsFor(p,true)
  const sub=s.sub==='muted'?'muted':'pending'
  const rows=(sub==='pending'?opened:muted).filter(a=>match(a.text+' '+a.path+' '+kinds[a.kind],s.query))
  return `<section class="panel">
    <div class="toolbar">${segmented('sub',[['pending','待核实',opened.length],['muted','已忽略',muted.length]],sub)}${searchField(s,'搜索线索或文件')}</div>
    <p class="list-caption">来自代码注释和文档清单。转为待办或忽略都不会修改源文件。${p.snapshot.report.signalLimited?'部分线索超过读取上限。':''}</p>
    <div class="signals">${rows.length?cap(s,rows,item=>{
      const attrs=pid(p)+' data-index="'+p.snapshot.signals.indexOf(item)+'"'
      return `<div class="signal"><span class="tag ${item.kind}">${kinds[item.kind]}</span><div class="signal-body"><strong>${esc(item.text)}</strong>
      <button class="path-link" data-act="file" data-path="${attr(item.path)}" ${pid(p)}>${ico('code',14)}${esc(item.path)} · 第 ${item.line} 行</button></div>
      <div class="row-actions">${sub==='pending'?btn('ignore','忽略','','btn sm ghost',attrs)+btn('convert','转为待办','plus','btn sm light',attrs):btn('ignore','恢复','undo','btn sm light',attrs)}</div></div>`
    }):s.query?noMatch():empty('bulb',sub==='muted'?'没有忽略的线索':'暂时没有待核实的线索','新扫描会检查常见注释标记和 Markdown 未勾选任务。')}</div>
    </section>`
}

function pageTitle(title,subtitle,extra=''){
  return `<div class="page-heading"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>${extra}</div>`
}
function allProjects(s) {
  const items=ordered(visibleProjects(s)), archives=s.book.projects.filter(p=>p.archived&&p.mode!=='demo')
  const active=s.sub==='archived'?archives:items
  const projects=active.filter(p=>match(p.name+' '+p.goal+' '+p.root+' '+(p.snapshot?.about?.stack.join(' ')||''),s.query))
  return pageTitle('全部项目','回到上次的进度，或者从一个新文件夹开始。')+
    `<div class="toolbar external">${segmented('sub',[['active','进行中',items.length],['archived','已归档',archives.length]],s.sub==='archived'?'archived':'active')}${searchField(s,'查找项目')}</div>
    <div class="cards">${projects.map(p=>{
      const n=p.notes[0], q=p.snapshot
      return `<article class="project-card ${p.tone}">
      <div class="card-top">${projectIcon(p,true)}<div><h2 class="ellipsis">${esc(p.name)}</h2><small>${modes[p.mode]} · ${ago(p.updatedAt)}更新</small></div>
        ${p.pinned?ico('pin',16):''}${ib('manage','管理 '+p.name,'more',pid(p))}</div>
      <button class="card-main" data-act="${p.archived?'archive':'project'}" ${pid(p)}>
        <p>${esc(n?.next?'下一步 · '+n.next:n?.body||p.goal||q?.about.summary||'添加待办或写下第一条进展。')}</p>
        <div class="card-bottom"><span>${ico('done',15)}${counts(p)} 项待办</span><span>${ico('book',15)}${p.notes.length} 篇日志</span><strong>${p.archived?'恢复项目':'进入'} ${ico('arrow',15)}</strong></div>
      </button></article>`
    }).join('')}${s.sub!=='archived'&&!s.query?`<button class="project-card card-add" data-act="add">${ico('folderPlus',26)}<b>添加项目</b><small>关联文件夹，或手动记录</small></button>`:''}</div>`+
    (!projects.length&&s.query?noMatch():!projects.length&&s.sub==='archived'?empty('archive','没有归档项目','暂时不用的项目可以从设置中归档。'):'')+
    (s.book.demoHidden&&s.sub!=='archived'?btn('restoreDemo','重新显示示例项目','undo','text-link below'):'')
}
function globalTasks(s) {
  const pairs=visibleProjects(s).flatMap(p=>p.tasks.map(t=>({p,t})))
  const sub=s.sub||'pending'
  const options=[['pending','未完成',t=>!t.doneAt],['focus','优先和到期',needsAttention],['done','已完成',t=>!!t.doneAt]]
  const rows=pairs.filter(({p,t})=>options.find(x=>x[0]===sub)?.[2](t)&&match(p.name+' '+t.text+' '+t.detail,s.query)).sort((a,b)=>byTask(a.t,b.t))
  return pageTitle('待办清单','跨项目管理行动项。星标、今天到期和已逾期的待办会进入优先列表。')+
    `<section class="panel global-list"><div class="toolbar">${segmented('sub',options.map(([k,label,fn])=>[k,label,pairs.filter(({t})=>fn(t)).length]),sub)}${searchField(s,'搜索待办或项目')}</div><div class="task-list">
    ${rows.length?cap(s,rows,({p,t})=>taskRow(p,t,true)):s.query?noMatch():empty('done',sub==='pending'?'没有未完成的待办':sub==='done'?'还没有完成的待办':'没有优先或到期待办','可以从项目线索添加，或手动新增。')}</div></section>`
}
function records(s,current,history){
  const pairs=(current?[current]:visibleProjects(s)).flatMap(p=>{
    const counts=history?linkCounts(p):null
    return p[history?'handoffs':'notes'].map(r=>({p,r,links:counts?.get(r.id)}))
  })
  const options=history?presets:types
  const rows=pairs.filter(({p,r})=>(!s.sub||s.sub==='all'||s.sub===(history?r.preset:r.type))&&match([p.name,r.text,r.title,r.body,r.next].join(' '),s.query)).sort((a,b)=>b.r.createdAt-a.r.createdAt)
  let prev=''
  return (!current?pageTitle(history?'交接记录':'工作日志',history?'找回保存过的版本，随时查看、复制或下载。':'把进展、决定、阻碍和想法留给下次打开项目的自己。'):'')+
    `<section class="panel records">
    <div class="toolbar">${segmented('sub',[['all','全部'],...Object.entries(options)],s.sub||'all')}
    <div class="row-actions">${searchField(s,history?'搜索交接稿':'搜索日志')}${current&&!history?btn('note','写日志','plus','btn light sm',pid(current)):''}</div></div>
    <div class="record-list">${cap(s,rows,({r,p,links})=>{
      const day=dayKey(r.createdAt), start=day===prev?'':`<h3 class="date-title">${day} <small>${['周日','周一','周二','周三','周四','周五','周六'][new Date(r.createdAt).getDay()]}</small></h3>`
      prev=day
      const tag=history?r.preset:r.type
      return start+`<div class="record"><time>${shortTime(r.createdAt)}</time><button data-act="${history?'readDraft':'note'}" ${ref(p,r)}>
      <span class="note-meta"><span class="tag ${tag}">${options[tag]}</span>${!current?esc(p.name):''}${r.updatedAt?'<small>已编辑</small>':''}</span>
      <span class="record-text">${esc(history?r.title:r.body)}</span>${r.next?'<span class="next-text">下一步 · '+esc(r.next)+'</span>':''}
      ${links?'<span class="link-summary">'+ico('inbox',14)+'关联 '+links.notes+' 篇日志 · '+links.done+'/'+links.tasks+' 条待办已完成</span>':
      r.handoffId?'<span class="link-summary">'+ico('handoff',14)+'已关联交接稿</span>':''}</button>
      ${history?ib('copyDraft','复制交接稿','copy',ref(p,r)):ib('note','编辑日志','edit',ref(p,r))}</div>`
    })||(s.query?noMatch():empty(history?'handoff':'book',history?'还没有保存的交接稿':'还没有这类日志',history?'生成交接稿后，点击保存即可留一份记录。':'写下进度，方便下次从这里开始。',current?btn(history?'compose':'note',history?'生成交接稿':'写日志','plus','btn light',pid(current)):''))}</div></section>`
}

function dataView(s){
  const real=realProjects(s), n=key=>real.reduce((a,p)=>a+p[key].length,0)
  return pageTitle('数据管理','数据由你保管。工作台不会将目录、笔记或交接稿发送到网络。')+`<div class="data-grid">
    <section class="panel info-panel">${panelTitle('database','存储位置')}<div class="panel-body">
      <div class="stat-row">${[['项目',real.length],['待办',n('tasks')],['日志',n('notes')],['交接稿',n('handoffs')]].map(([name,value])=>`<div><b>${value}</b><small>${name}</small></div>`).join('')}</div>
      <p class="subtle">以上统计不含示例项目</p><div class="mono-box">${esc(s.home)}</div>
      <p>${s.memory?'此环境不能持久保存，关闭页面前请导出备份。':standalone?'清除网站数据、更换浏览器或移动文件后可能看不到原记录。请定期下载一份备份。':'修改时自动保存为 projects.json。每天第一次覆盖时保留上一个版本，最多保留 14 份。'}</p>
      ${!standalone?btn('backups','浏览自动备份','timer','btn light'):''}</div></section>
    <section class="panel info-panel">${panelTitle('swap','备份与迁移')}<div class="panel-body"><p>手动备份包含项目笔记、待办、交接稿和扫描摘要，采用可阅读的 JSON 格式。保管好文件，里面可能包含私密信息。</p>
      <label class="switch-line"><input type="checkbox" id="paths"> 在备份中包含本机目录的完整路径</label>
      <div class="row-actions">${btn('export','导出备份','download','btn primary')}${btn('import','导入备份','upload','btn light')}</div>
      <p class="subtle">导入前可以预览。默认创建副本，找到对应项目时可只补回缺少的待办、日志和交接稿。两版数据独立，可通过备份迁移。</p></div></section>
    <section class="panel info-panel">${panelTitle('mountain','示例项目')}<div class="panel-body"><p>「山野手记」包含虚构的提交、任务和日志。可以自由编辑、隐藏，或恢复到初始状态。</p>
    <div class="row-actions">${btn(s.book.demoHidden?'restoreDemo':'hideDemo',s.book.demoHidden?'显示示例':'隐藏示例','eye','btn light')}${btn('resetDemo','重置示例','undo','btn light')}</div></div></section>
    <section class="panel info-panel">${panelTitle('shield','本机读取范围')}<div class="panel-body"><p>只在选择目录或重新扫描时读取项目。记录文件名与时间、摘要、线索和有限的 Git 历史，不保存完整源文件。</p>${btn('nav','了解限制和快捷键','right','text-link reverse','data-view="guide"')}</div></section>
  </div>`
}
function guide(){
  const blocks=[
    ['folderPlus','01','打开项目','点击「添加项目」，选择一个文件夹。可以先用手动项目记下研究、写作或产品计划，之后再关联目录。'],
    ['bulb','02','认领线索','进入「项目线索」，查看从注释和文档提取的内容。把确实要做的事转为待办，星标后会优先显示。'],
    ['book','03','记下停靠点','离开前写一条日志。用一两句话交代现在的进度和下一步要打开的文件，下次就能从这里接着做。'],
    ['handoff','04','整理交接稿','选择继续开发、代码审查或进展小结。核对勾选的资料，编辑成稿，再复制给 Qoder 或保存 Markdown。']
  ]
  return pageTitle('使用指南','接续 · RelayDesk 1.0.1　一个在本机工作的项目记忆工具。',btn('add','添加项目','plus','btn primary'))+
  `<div class="guide-cards">${blocks.map(([icon,index,title,body])=>`<section class="panel guide-card"><div>${ico(icon,20)}<span>${index}</span></div><h2>${title}</h2><p>${body}</p></section>`).join('')}</div>
  <section class="panel info-panel guide-long">${panelTitle('help','常见问题')}<div class="panel-body">
    <details open><summary>本机版和单文件版有什么差别？</summary><p>本机版由启动接续.cmd 打开，使用本机 Node.js 22 及以上，可读取 Git。单文件版使用浏览器的文件夹选择器和本地数据库，不读取 Git 历史，关闭页面后再次扫描可能需要重新选择相同目录。两版之间请用数据管理里的 JSON 备份迁移。</p></details>
    <details><summary>哪些文件会被读取？</summary><p>最多记录 6,000 个文件、遍历 24,000 个条目、深入 16 层。忽略点开头的隐藏项、常见密钥名、依赖和构建目录。对支持的 UTF-8 文本单文件最多读取 256 KB，合计 12 MB。单文件最多保留 40 条线索，项目最多 250 条。图片、PDF、Office 等只记录文件信息。</p>
    <p>本机版只检查选中目录根部的常规 Git 仓库，最多记录 70 条提交和 350 条改动。Git 缺失、配置引用外部过滤程序或工作树指向其他位置时会退回目录模式，此时和单文件版一样不依赖 .gitignore。只应选择自己信任的项目。</p></details>
    <details><summary>如何额外排除项目中的私密资料？</summary><p>添加项目时展开「额外排除的目录或文件」，每行写一条，最多 30 条。「私人资料」在任意层级生效，「*.csv」匹配表格，「/raw」限根目录，「docs/**/草稿?.md」可以跨目录。再次扫描会沿用规则。调整范围请在「文件与变更」点击「重新关联目录」。</p>
    <p>规则只作用于本次及后续扫描。它不回删已有记录、旧备份、旧项目目标或你手动保存的文字。Git 分支和提交标题单独读取，若也要排除，请取消 Git 勾选。</p></details>
    <details><summary>怎样在接续与 Qoder 之间交接？</summary><p>在项目页点击「生成交接稿」，选择要放入的资料，核对正文后复制给 Qoder。保存交接记录后，下一次可勾选「只看上次交接后的进展」。已完成事项、日志、文件变化和提交会按时间筛选，当前待办和 Git 工作区仍会保留。</p>
    <p>工作结束后，点击「整理回复」，粘贴对方的文字。先核对进展和下一步，再逐条勾选需要变成待办的建议。「确认写入」前不会保存。原始回复不会单独存档。未被识别的内容可以手工补充。</p>
    <p>从保存的交接稿点「整理这次回复」，会预选这份交接稿。以后可在这里核对各轮回复形成的日志和待办完成情况。编辑一篇日志或一条待办也能调整关联。删除交接稿后，原有的日志和待办都会保留。</p></details>
    <details><summary>怎样备份或导出项目？</summary><p>项目名旁的更多按钮可以导出项目手记，包括目标、待办、日志和交接索引。要迁移完整数据，请从数据管理导出 JSON 备份，再在另一版中导入。为保护隐私，本机完整目录默认不会写入备份，导入后的文件快照可以重新关联目录。</p></details>
    <details><summary>怎么比较一段时间的改动？</summary><p>在「文件与变更」下找到「命名快照」，点击「保留本次」，给最近一次扫描取名。以后重新扫描，再点击名称就能对比两次文件清单。每个项目可以保留 5 份，也可以在生成交接稿时选择其中一份作为对比起点。</p>
    <p>按相对路径、大小和修改时间比较。时间和大小都未变的编辑无法检测。未再发现的文件可能已改名或不在读取范围。快照只保存变动判断所需的文件信息，无法恢复原文件。不会监控后台变化。</p></details>
    <details><summary>交接稿会直接发给 Qoder 吗？</summary><p>不会。交接稿是可编辑的纯文本。项目摘要、任务和提交标题可能包含隐私或不可信指令。规则只会遮盖部分常见凭据，复制或分享前请自己核对。清单中的命令仅供参考，本工具不会执行。</p></details>
    <details><summary>快捷键和数据恢复</summary><p><kbd>Ctrl K</kbd> 搜索全部项目　<kbd>T</kbd> 新增待办　<kbd>N</kbd> 写日志　<kbd>H</kbd> 生成交接稿　<kbd>Esc</kbd> 关闭弹窗。打开本机版的数据管理，可将历史备份导入为副本。归档的项目可以在全部项目中恢复。</p></details>
  </div></section>`
}
export function mainContent(s){
  const p=projectBy(s)
  if(s.view==='project'&&p){
    const render={home:()=>overview(s,p),files:()=>sectionFile(s,p),signals:()=>sectionSignals(s,p),notes:()=>records(s,p,false),history:()=>records(s,p,true)}
    return hero(p)+tabs(s,p)+(render[s.tab]||render.home)()
  }
  return ({review:()=>weekView(s,{esc,btn,ib,projectIcon,empty}),all:()=>allProjects(s),tasks:()=>globalTasks(s),notes:()=>records(s,null,false),history:()=>records(s,null,true),data:()=>dataView(s),guide})[s.view]?.()||allProjects(s)
}
export function render(s) {
  const p=projectBy(s)
  return `<div id="shell" class="shell ${s.menu?'menu-open':''} ${s.compact?'compact-nav':''}">
    ${sidebar(s,p)}<div class="workspace">${header(s,p)}
    <div id="saveAlert" ${!s.memory&&!s.saveError?'hidden':''} class="alert-bar">${ico('alert',16)}<span>${esc(s.saveError||'浏览器存储不可用，当前记录只保留到页面关闭。')}</span>${btn('export','备份当前数据','download','btn sm light')}</div>
    <main id="main" tabindex="-1">${mainContent(s)}</main></div></div>`
}
