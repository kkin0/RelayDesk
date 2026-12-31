import { id, makeBook, makeProject, task, note, types, kinds, modes, tones, signalKey, dayKey, timeLabel, activityFor, presets, defaultSections, previewDraft, diffFiles, applySnapshot, projectJournal } from '../core/model.mjs'
import { makeMilestone, milestoneDiff, milestoneReport } from '../core/model.mjs'
import { checkBook, MAX_BOOK } from '../core/validate.mjs'
import { exportableBook, compareBackup, mergeSelections, restoreKinds } from '../core/backup.mjs'
import { compileExclusions } from '../core/ignore.mjs'
import { example } from './demo.mjs'
import { parseReceipt } from '../core/receipt.mjs'
import { reference, setReference, related, detach, draftTitle } from '../core/handoff.mjs'
import { reportOf, reviewOf } from './weekly.mjs'
import { ico } from './art.mjs'
import { standalone, api, loadData, saveData, saveFile, copyText, portableFolder, portableList, linkHandle, dropHandle, canRepick } from './bridge.mjs'
import { esc, attr, btn, ib, input, area, render, mainContent, projectBy, visibleProjects, realProjects, projectIcon, ref, ago, sizeText, empty, segmented } from './ui.mjs'

const $=sel=>document.querySelector(sel)
const app=$('#app'), modal=$('#modal'), busy=$('#busy'), toastArea=$('#notice')
const s={view:'all',pid:'',tab:'home',sub:'',query:'',limit:60,done:false,moreTasks:false,book:makeBook(),
  home:'',menu:false,compact:false,saving:false,saveError:'',memory:false,canPick:false}
let inspection=null,previewRequested=false
let toastTimer,saveChain=Promise.resolve(),saveId=0,modalFocus=null,pendingFolder='',pendingRules='',draftState=null,plannedImport=null,
  onAccept=null,onReject=null,sourceSignal=null,searchLinks=[],searchIndex=-1
const aiSections={goal:'目标与环境',notes:'最近日志',tasks:'待办与完成项',changes:'文件变化',commits:'提交记录',signals:'未核实线索',commands:'推断的命令'}
const toneNames=['松林','湖水','麦田','暮紫','赤陶','青灰']
const idAttr=p=>'data-pid="'+p.id+'"'
const activeProject=()=>projectBy(s)||visibleProjects(s)[0]
function notify(text,kind=''){
  clearTimeout(toastTimer)
  if(modal.open)modal.append(toastArea)
  else document.body.append(toastArea)
  toastArea.className='toast active '+kind
  toastArea.textContent=text
  toastTimer=setTimeout(()=>{toastArea.className='toast'},kind==='bad'?6000:2900)
}
function showError(e){
  if(e?.name==='AbortError')return
  const text=e?.name==='NotAllowedError'?'没有读取权限，可重新选择项目文件夹。':e?.message||'操作失败，请重试。'
  const error=modal.open?$('#modalError'):null
  if(error){error.textContent=text;error.hidden=false}
  else notify(text,'bad')
}
async function waitFor(title,action) {
  if(!busy.hidden)return
  busy.querySelector('strong').textContent=title
  if(modal.open)modal.append(busy)
  busy.hidden=false
  try{return await action()}finally{busy.hidden=true;document.body.append(busy)}
}
function draw(reset=false) {
  const old=$('#side .side-projects')?.scrollTop||0
  app.innerHTML=render(s)
  $('#side .side-projects').scrollTop=old
  document.title=(s.view==='project'?projectBy(s)?.name+' · ':'')+'接续 · RelayDesk'
  if(reset)window.scrollTo({top:0,behavior:'instant'})
}
function syncHeader(){
  const el=$('#sync')
  if(!el)return
  el.textContent=s.saveError?'保存失败':s.saving?'正在保存':s.memory?'仅本次可用':'已保存在本机'
  const bar=$('#saveAlert')
  bar.hidden=!(s.memory||s.saveError)
  bar.querySelector('span').textContent=s.saveError||'浏览器存储不可用，当前记录只保留到页面关闭。'
}
function persist(){
  if(s.memory)return
  s.saving=true
  syncHeader()
  const ticket=++saveId
  saveChain=saveChain.then(async()=>{
    if(ticket!==saveId)return
    const {revision}=await saveData(s.book)
    s.book.revision=revision
    s.saveError=''
  }).catch(e=>{s.saveError=e.message||'未能保存数据，请先导出备份。'}).finally(()=>{
    if(ticket===saveId){s.saving=false;syncHeader()}
  })
}
function change(p,message,closeDialog=true) {
  if(p)p.updatedAt=Date.now()
  if(closeDialog)close()
  draw()
  persist()
  if(message)notify(message)
}
function route(){
  return {view:s.view,pid:s.pid,tab:s.tab,sub:s.sub}
}
function navigate(view='project',pid=s.pid,tab='home',sub='',push=true){
  const p=visibleProjects(s).find(a=>a.id===pid)
  if(!p&&view==='project')view='all'
  Object.assign(s,{view,pid:p?.id||visibleProjects(s)[0]?.id||'',tab,sub,query:'',limit:60,menu:false,done:false,moreTasks:false})
  close()
  if(view==='project'&&s.pid!==s.book.current){
    s.book.current=s.pid
    persist()
  }
  if(push)history.pushState(route(),'')
  draw(true)
}
function switchTab(tab,sub=''){
  navigate('project',s.pid,tab,sub)
}
let editing=false
function requestClose(){
  if(!modal.open)return
  if(!editing&&!draftState?.manual)return close()
  const guard=$('#discardGuard')
  if(guard){guard.hidden=false;guard.querySelector('button').focus()}
}
function close(){
  if(!modal.open)return
  if(modal.contains(toastArea))document.body.append(toastArea)
  if(modal.contains(busy))document.body.append(busy)
  editing=false
  modal.close()
  pastedReply='';replyTo='';inspection=null;previewRequested=false
  modal.innerHTML=''
  document.body.classList.remove('dialog-active')
  modalFocus?.focus?.({preventScroll:true})
  modalFocus=null;draftState=null;sourceSignal=null;plannedImport=null
  onReject=null;onAccept=null
}
function show(title,body,foot='',{form='',large='',focus='',hint='',back=''}={}){
  editing=false
  if(!modal.open)modalFocus=document.activeElement
  if(modal.contains(toastArea))document.body.append(toastArea)
  if(modal.contains(busy))document.body.append(busy)
  modal.className=large
  const tag=form?'form':'div'
  modal.innerHTML=`<${tag} class="dialog-wrap" ${form?'data-form="'+form+'"':''}>
    <div class="dialog-head"><div>${back?ib(back,'返回','left'):''}<h2 id="modalTitle">${esc(title)}</h2></div>${ib('close','关闭','close')}</div>
    <div class="dialog-body">${hint?'<p class="dialog-hint">'+esc(hint)+'</p>':''}${body}</div>
    <div id="modalError" class="warning modal-error" hidden></div>
    <div class="discard" id="discardGuard" hidden><span>还有未保存的编辑。</span>${btn('keep','继续编辑','','btn sm light')}${btn('discard','放弃修改','','btn sm ghost red')}</div>
    ${foot?'<div class="dialog-bottom">'+foot+'</div>':''}</${tag}>`
  if(!modal.open)modal.showModal()
  document.body.classList.add('dialog-active')
  modal.scrollTop=0
  const item=focus?modal.querySelector(focus):modal.querySelector('[data-autofocus]')
  if(item){item.focus({preventScroll:true});if(item.tagName==='INPUT'&&item.type==='text')item.select()}
}
function footer(label='保存',extra='',cls='primary'){
  return `${extra}<span class="spacer"></span>${btn('close','取消','','btn ghost')}<button type="submit" class="btn ${cls}">${esc(label)}</button>`
}
function confirmAction(title,text,label,action,danger=false,cancel=null){
  onAccept=action;onReject=cancel
  show(title,'<p class="confirm-body">'+esc(text)+'</p>',btn('reject','取消','','btn light')+btn('accept',label,'',danger?'btn danger':'btn primary'),{large:'small-dialog',focus:'[data-act=reject]'})
}
function chooseProject(action){
  const items=visibleProjects(s)
  if(!items.length){addProject();return}
  if(items.length===1)return handle(action,{pid:items[0].id})
  show('选择项目',items.map(p=>`<button class="choose-project" data-act="${action}" ${idAttr(p)}>${projectIcon(p)}<span>${esc(p.name)}</span>${ico('right',16)}</button>`).join(''))
}
function exclusionsField(p){
  return `<details class="exclusions" ${p?.exclusions?'open':''}><summary>额外排除的目录或文件 <small>可选</small></summary>
  ${area('exclusions','每行一条规则',p?.exclusions||'','私人资料\n*.csv\ndocs/**/draft?.md',3000,3)}
  <p>仅名称在各层生效，例如「私人资料」。带斜线时从项目根开始，两个星号可跨目录。新规则不回删旧记录。Git 提交标题单独读取。</p>
  <div class="inspection-buttons">${btn('inspect','预览文件清单','eye','btn sm light')}
  <small>暂不解析正文</small>${standalone?btn('resetFolder','更换目录','','text-link','hidden'):''}</div><div id="inspection" hidden></div></details>`
}
function addProject(p=null){
  inspection=null;previewRequested=false
  const attrs=p?idAttr(p):''
  const button=(action,icon,title,body)=>`<button type="button" class="choose" data-act="${action}" ${attrs}><span class="choose-icon">${ico(icon,20)}</span><span><strong>${title}</strong><small>${body}</small></span>${ico('right',17)}</button>`
  const intro=p?'新快照将替换现有文件索引，待办、日志和交接记录会保留。':'先选择起点。接续只读取项目，所有工作记录单独保存。'
  let body=''
  if(!standalone){
    body=`<div class="directory-form">
      <label class="field"><span>本机文件夹</span><div class="row-actions"><input type="text" name="root" maxlength="2048" placeholder="粘贴项目的完整路径" value="${attr(p?.mode==='local'?p.root:'')}" required>${s.canPick?btn('pick','浏览','folder','btn light'):''}</div></label>
      <label class="switch-line"><input type="checkbox" name="git" ${p?.mode==='local'&&p.snapshot?.git===null?'':'checked'}>读取 Git 分支、改动和近期提交（如有）</label>
      ${exclusionsField(p)}
      <button class="btn primary wide" type="submit" ${attrs}>${ico('search',16)}读取项目</button>
      </div>`
  } else {
    body=exclusionsField(p)+button('pickWeb','folderPlus','选择项目文件夹','建立本地快照，提取文件变化和待办线索。单文件版不读取 Git。')
  }
  if(!p)body+=button('manual','edit','手动创建','适合写作、调研或暂时没有文件的计划。')
  body+=`<p class="privacy-tip">${ico('shield',16)}仅选择可信目录。默认跳过常见密钥、依赖和隐藏项。${!standalone?'如果浏览器选择不便，可直接粘贴路径。':'目录选择器可能会提醒上传，文件只在浏览器本地处理。'}</p>`
  show(p?'关联项目目录':'添加项目',body+'<input type="hidden" name="pid" value="'+(p?.id||'')+'">','',{form:standalone?'':'folder',hint:intro,focus:standalone?'[data-act=pickWeb]':'input[name=root]'})
}
function editProject(p=null,result=null) {
  const tone=p?.tone||tones[realProjects(s).length%tones.length]
  const q=result?.snapshot
  const fields=(q?scanBanner(q):'')+
    input('name','项目名称',p?.name||result?.name?.slice(0,90)||'','例如 论文整理、阅读工具',90,'required')+
    area('goal','项目目标',p?.goal||q?.about?.summary||'','希望这个项目最终能做到什么？',1500,3)+
    `<fieldset class="colors"><legend>封面配色</legend>${tones.map((a,i)=>`<label class="${a}" title="${toneNames[i]}"><input type="radio" name="tone" value="${a}" aria-label="${toneNames[i]}" ${a===tone?'checked':''}><span>${ico('check',15)}</span></label>`).join('')}</fieldset>
    <input type="hidden" name="pid" value="${p?.id||''}">`
  let more=''
  if(p&&!result){
    more=`<div class="manage-options">${btn('pin',p.pinned?'取消置顶':'置顶项目','pin','btn sm ghost',idAttr(p))}
      ${btn('journal','导出手记','download','btn sm ghost',idAttr(p))}
      ${p.mode==='demo'?btn('hideDemo','隐藏示例','eye','btn sm ghost'):btn('archive',p.archived?'恢复项目':'归档项目','archive','btn sm ghost',idAttr(p))+
        (p.archived?btn('removeProject','移除记录','trash','btn sm ghost red',idAttr(p)):btn('attach','关联目录','folderPlus','btn sm ghost',idAttr(p)))}</div>`
  }
  plannedImport=result
  show(p?'项目设置':q?'确认添加项目':'手动创建项目',fields+more,footer(p?'保存更改':'添加项目'),{form:'project',focus:'input[name=name]',back:!p?'add':''})
}
function scanBanner(q) {
  const r=q.report
  return `<div class="scan-banner"><span>${ico('folder',16)} ${q.count} 个文件 · ${q.signals.length} 条线索</span>
  <small>${q.git?.available?'分支 '+esc(q.git.branch)+' · '+q.git.total+' 个未提交文件':'文件夹快照'} · 读取 ${r.sampled} 份文本</small>
  ${q.git?.warning?'<small>'+esc(q.git.warning)+'</small>':''}
  ${r.customSkipped?'<small>额外规则跳过了 '+r.customSkipped+' 个条目或目录</small>':''}
  ${r.errors||r.limited||r.signalLimited||r.textLimited?'<small>部分文件未能读取或达到数量限制，可在项目资料中查看。</small>':''}</div>`
}
function inspectFiles(result,reuse={}){
  const target=$('#inspection')
  if(!target||!modal.open)return
  const q=result.inspection
  $('#modalError').hidden=true
  inspection={...reuse,info:q,name:result.name}
  const summary=q.groups.map(g=>g.name+' '+g.count).join(' · ')
  target.hidden=false
  target.innerHTML=`<div class="inspect-count"><strong>${esc(result.name)} · ${q.count} 个文件</strong>
    <small>准备读取 ${q.readable} 份文本（${sizeText(q.bytes)}），其余只记录文件信息。</small>
    <small>${esc(summary||'没有可读取的文件')}</small>
    <small>已跳过 ${q.report.skipped} 项，其中额外规则 ${q.report.customSkipped} 项。${q.git?'已按 Git 文件清单过滤。':''}</small></div>
    ${q.notice?'<p class="warning">'+esc(q.notice)+'</p>':''}
    ${q.report.limited||q.report.errors?'<p class="warning">已达到数量限制或有条目无法列出。</p>':''}
    <div id="inspectStale" class="warning" hidden>范围已调整，重新预览可核对最新清单。</div>
    ${q.paths.length?'<input id="pathCheck" type="search" placeholder="查文件名，可逐条排除" aria-label="过滤文件清单"><div id="inspectList"></div>':''}
    <p>这是按文件名和大小估算的清单。实际读取时会再判断文本格式。目录变化可能影响结果。</p>`
  inspectRows()
  if(standalone){
    const b=modal.querySelector('[data-act=pickWeb]')
    b.querySelector('strong').textContent='读取已选文件夹'
    b.querySelector('small').textContent=result.name+' · 按当前规则读取正文'
    modal.querySelector('[data-act=resetFolder]').hidden=false
  }
}
function inspectRows(){
  const target=$('#inspectList')
  if(!target||!inspection)return
  const q=$('#pathCheck').value.toLowerCase().trim()
  const rows=inspection.info.paths.map((f,i)=>({f,i})).filter(({f})=>f.path.toLowerCase().includes(q))
  target.innerHTML=rows.slice(0,80).map(({f,i})=>`<div class="inspect-row">
    <span>${esc(f.path)}</span><small>${f.eligible?'读文本':'仅信息'}</small>${btn('blockFile','排除','','text-link','data-index="'+i+'"')}</div>`).join('')+
    (rows.length>80?'<small>仅展示前 80 条，可用上方搜索框缩小范围。</small>':!rows.length?'<small>没有匹配的文件。</small>':'')
}
function blockFile(index,button){
  const name=inspection.info.paths[index].path
  if(name.length>119||/[?*]/.test(name)||name.trimEnd()!==name)throw Error('该路径过长或包含特殊字符，请在上方手动填写目录规则。')
  const el=modal.querySelector('[name=exclusions]')
  const rules=el.value.replace(/\n+$/,'')
  const next=rules+(rules?'\n':'')+'/'+name
  if(!compileExclusions(rules).matches(name)){
    compileExclusions(next)
    el.value=next
    $('#inspectStale').hidden=false
  }
  button.disabled=true;button.querySelector('span').textContent='已排除'
}
async function startScan(p,root,skipGit=false,exclusions=p?.exclusions||'',preview=false){
  compileExclusions(exclusions)
  const normalized=path=>path.trim().replace(/^"|"$/g,'').replace(/\\/g,'/').replace(/\/+$/,'').toLowerCase()
  const already=!p&&s.book.projects.find(item=>item.mode==='local'&&normalized(item.root)===normalized(root))
  if(already){
    if(already.archived)return confirmAction('项目已归档','请恢复该项目后再扫描。','恢复',()=>archiveProject(already))
    return confirmAction('这个目录已关联','打开「'+already.name+'」核对既有排除规则，再重新扫描。','核对设置',()=>addProject(already))
  }
  const result=await waitFor(preview?'正在核对文件清单…':'正在读取项目文件…',()=>api('scan',{root,skipGit,exclusions,preview}))
  if(result&&preview)return inspectFiles(result)
  if(result)reviewScan(p,{...result,mode:'local',exclusions})
}
async function readSelectedList(list){
  const preview=previewRequested, p=projectBy(s,pendingFolder)
  const result=await waitFor('正在整理文件夹…',()=>portableList(list,compileExclusions(pendingRules).matches,preview))
  if(result&&preview)return inspectFiles(result,{list})
  if(result)reviewScan(p,{...result,mode:'portable',exclusions:pendingRules})
}
async function chooseWeb(p,preview=false) {
  previewRequested=preview
  pendingFolder=p?.id||''
  pendingRules=modal.querySelector('[name=exclusions]')?.value??p?.exclusions??''
  const {matches}=compileExclusions(pendingRules)
  if(inspection?.list)return readSelectedList(inspection.list)
  if('showDirectoryPicker' in window){
    let result
    try {result=await waitFor('正在读取文件夹…',()=>portableFolder(p&&canRepick(p.id)&&!modal.open?p.id:null,matches,preview,inspection?.handle))}
    catch(e){if(e.name==='AbortError')return;if(!['SecurityError','NotSupportedError'].includes(e.name))throw e}
    if(result&&preview)return inspectFiles(result,{handle:result.handle})
    if(result)return reviewScan(p,{...result,mode:'portable',exclusions:pendingRules})
  }
  $('#folderInput').value=''
  $('#folderInput').click()
}
function reviewScan(p,result) {
  inspection=null
  const {mode,root,snapshot:q}=result
  const same=(a,b)=>a.replace(/[\\/]+$/,'').toLocaleLowerCase()===b.replace(/[\\/]+$/,'').toLocaleLowerCase()
  const exists=mode==='local'&&s.book.projects.find(x=>x.id!==p?.id&&x.mode==='local'&&same(x.root,root))
  if(exists) {
    if(exists.archived) return confirmAction('项目已归档','这个文件夹已属于「'+exists.name+'」。是否恢复原项目？','恢复',()=>archiveProject(exists))
    return confirmAction('这个文件夹已添加','核对「'+exists.name+'」的读取范围后重新扫描。','核对设置',()=>addProject(exists))
  }
  if(!p)return editProject(null,result)
  const diff=diffFiles(p.snapshot,q,compileExclusions(result.exclusions).matches)
  plannedImport=result
  const sameFolder=p.root&&same(p.root,root)
  const msg=diff?`<div class="delta-summary"><div><strong>${diff.counts.added}</strong>新增</div><div><strong>${diff.counts.modified}</strong>变化</div><div><strong>${diff.counts.deleted}</strong>未再发现</div></div>`:''
  const detail=diff?.changes.slice(0,12).map(f=>`<p><span>${({modified:'修改',added:'新增',deleted:'未再发现'})[f.status]}</span>${esc(f.path)}</p>`).join('')||''
  show(sameFolder?'查看扫描结果':'确认关联目录',`<strong class="block-text">${esc(p.name)}</strong>
    <div class="mono-box">${esc(root)}</div>
    ${!sameFolder&&p.snapshot?'<div class="warning">所选目录与上次不同。更新后会替换原文件索引，请确认选对了项目。</div>':''}
    ${mode==='portable'&&sameFolder?'<p class="subtle">浏览器只能比较目录名，请核对是否为同一项目。</p>':''}
    ${scanBanner(q)}${msg}${diff?.uncertain?'<div class="warning">部分路径不可用，对比可能不完整。</div>':''}
    ${detail?'<div class="diff-short">'+detail+'</div>':''}
    <p class="subtle">确认更新只会保存新的工作台快照，原目录不会改动。</p>`,
    btn('close','取消','','btn light')+btn('applyScan',sameFolder?'更新快照':'确认关联','check','btn primary',idAttr(p)))
}
function saveProject(form){
  const data=new FormData(form)
  const p=projectBy(s,data.get('pid')),name=data.get('name').trim(),goal=data.get('goal').trim(),tone=data.get('tone')
  if(!name)throw Error('请输入项目名称。')
  if(!p&&s.book.projects.length>=150)throw Error('最多保存 150 个项目，请先备份和整理归档。')
  const result=plannedImport
  if(p){
    Object.assign(p,{name,goal,tone});change(p,'项目设置已保存')
  }else{
    const made=makeProject({name,goal,tone,mode:result?.mode||'notes',root:result?.root||'',snapshot:result?.snapshot||null,exclusions:result?.exclusions||''})
    if(result?.handle)linkHandle(made.id,result.handle)
    s.book.projects.unshift(made)
    if(realProjects(s).length===1)s.book.demoHidden=true
    navigate('project',made.id)
    persist();notify('已添加「'+name+'」')
  }
}
function archiveProject(p){
  p.archived=!p.archived
  if(!p.archived)navigate('project',p.id)
  else if(s.view==='project'||s.pid===p.id)navigate('all')
  change(p,p.archived?'已归档，可在全部项目中恢复':'项目已恢复')
}

function markDialog(p){
  const q=p.snapshot
  show('保留命名快照',`<input type="hidden" name="pid" value="${p.id}">
    ${input('name','快照名称','','例如 初稿交付、第一次实地测试',60,'required')}
    <div class="scan-banner">${esc(p.name)} · ${q.count} 个文件<small>最近扫描于 ${timeLabel(q.scannedAt)}</small></div>
    <p class="subtle">保留本次扫描的文件清单，不会重新读取磁盘。每个项目最多 5 份。只记录路径、大小与修改时间，不能恢复文件正文。</p>`,
    footer('保留快照'),{form:'milestone',focus:'input[name=name]'})
}
function saveMark(p,fd){
  const m=makeMilestone(p,fd.get('name'))
  const value={...s.book,projects:s.book.projects.map(project=>project===p?{...p,milestones:[m,...p.milestones]}:project)}
  if(new Blob([JSON.stringify(value,null,2)]).size>=MAX_BOOK-2048)throw Error('保存这份快照将超过容量限制，请先导出备份并整理旧快照。')
  p.milestones.unshift(m)
  change(p,'已保留「'+m.name+'」')
}
function showMark(p,m){
  const d=milestoneDiff(p,m)
  const rows=d.changes.slice(0,350).map(f=>`<div class="mark-change"><span class="tag ${f.status}">${({modified:'修改',added:'新增',deleted:'未再发现'})[f.status]}</span>
      <span>${esc(f.path)}</span><small>${[f.oldSize,f.size].filter(v=>v!==undefined).map(sizeText).join(' → ')}</small></div>`)
  show('对比命名快照',`<strong class="break">${esc(m.name)}</strong>
    <p class="subtle">${timeLabel(d.since)} → ${timeLabel(d.time)} · 仅比较两次扫描到的文件信息</p>
    <div class="delta-summary"><div><strong>${d.counts.added}</strong>新增</div><div><strong>${d.counts.modified}</strong>修改</div><div><strong>${d.counts.deleted}</strong>未再发现</div></div>
    ${d.scopeChanged?'<div class="warning">两次扫描的读取范围设置不同，已同时应用两次的额外排除规则。</div>':''}
    ${d.uncertain?'<div class="warning">部分文件未能读取，对比可能不完整。</div>':''}
    ${rows.length?rows.join(''):empty('done','这两份清单没有可见差异','项目文件有变化时，请先重新扫描更新当前快照。')}
    ${d.total>rows.length?'<p class="subtle">显示前 350 条。下载 Markdown 可查看全部 '+d.total+' 条差异。</p>':''}
    <p class="subtle">改名、移动或改变读取范围都可能导致未再发现。下载前请核对文件名是否包含隐私。</p>`,
    ib('removeMark','移除命名快照','trash',ref(p,m),'red')+'<span class="spacer"></span>'+
    btn('exportMark','下载对比','download','btn light',ref(p,m))+btn('draftMark','生成交接稿','handoff','btn primary',ref(p,m)),
    {large:'mark-dialog'})
}
function handoffField(p,key='',collapse=true){
  if(!p.handoffs.length)return ''
  const picker=`<label class="field match-handoff"><span>关联交接稿</span>
    <select name="handoffId"><option value="">不关联</option>${p.handoffs.map(h=>`<option value="${h.id}" ${h.id===key?'selected':''}>${esc(timeLabel(h.createdAt)+' · '+h.title.slice(0,85))}</option>`).join('')}</select>
    </label>`
  return collapse&&!key?`<details class="optional-link"><summary>关联已有交接稿</summary>${picker}</details>`:picker
}
function linkedPanel(p,h){
  const {notes,tasks}=related(p,h.id)
  const summary=notes.length+' 篇日志 · '+tasks.filter(t=>t.doneAt).length+'/'+tasks.length+' 条待办已完成'
  const row=(act,item,kind,message)=>`<button type="button" data-act="${act}" ${ref(p,item)} class="linked-row">
    <span class="tag">${kind}</span><span class="ellipsis">${esc(message)}</span><small>${ago(item.createdAt)}</small>${ico('right',14)}</button>`
  return `<div class="linked-head"><strong class="ellipsis" title="${attr(h.title)}">${esc(h.title)}</strong>
    ${btn('receipt','整理这次回复','inbox','btn light sm',ref(p,h))}</div>`+
    (!notes.length&&!tasks.length?'':`<details class="linked-outcomes" open><summary>关联进展 · ${summary}</summary><div>
      ${notes.map(n=>row('note',n,types[n.type],n.body)).join('')}
      ${tasks.map(t=>row('task',t,t.doneAt?'已完成':'待办',t.text)).join('')}
    </div></details>`)
}
function taskDialog(p,t=null,signal=null) {
  sourceSignal=signal||t?.source||null
  const a=sourceSignal
  const body=`<input type="hidden" name="pid" value="${p.id}"><input type="hidden" name="id" value="${t?.id||''}">
    ${area('text','待办内容',t?.text||a?.text||'','下一件能直接着手的事',300,2,'required')}
    ${a?`<p class="source-hint">${ico('code',15)}${esc(a.path)} · 第 ${a.line} 行</p>`:''}
    <div class="two"><label class="field"><span>截止日期</span><input type="date" name="due" min="1900-01-01" max="9999-12-31" value="${t?.due||''}"></label>
      <label class="switch-line"><input name="star" type="checkbox" ${t?.star?'checked':''}>${ico('star',16)} 优先处理</label></div>
    ${area('detail','备注',t?.detail||'','补充背景、复现步骤或验收方式（可选）',4000,3)}
    ${handoffField(p,t?.handoffId)}`
  show(signal?'转为待办':t?'编辑待办':'新增待办',body,
    footer(t?'保存更改':'添加待办',t?ib('removeTask','删除待办','trash',ref(p,t),'red'):''),
    {form:'task',focus:'[name=text]',hint:p.name})
}
function noteDialog(p,n=null){
  const body=`<input type="hidden" name="pid" value="${p.id}"><input type="hidden" name="id" value="${n?.id||''}">
    <fieldset class="note-types"><legend>日志类型</legend>
    ${Object.entries(types).map(([key,label])=>`<label><input type="radio" name="kind" value="${key}" ${(n?.type||'progress')===key?'checked':''}><span>${label}</span></label>`).join('')}</fieldset>
    ${area('body','记录',n?.body||'','做完了什么？有哪些值得记住的事？',10000,6,'required')}
    ${area('next','下一步',n?.next||'','下次接着做时，从哪里开始？（可选）',1000,3)}
    <label class="switch-line"><input type="checkbox" name="createTask">同时把下一步添加到待办</label>
    ${handoffField(p,n?.handoffId)}`
  show(n?'编辑日志':'写日志',body,footer('保存日志',n?ib('removeNote','删除日志','trash',ref(p,n),'red'):''),
    {form:'note',focus:'[name=body]',hint:p.name+(n?' · '+timeLabel(n.createdAt):'')})
}
function saveTask(p,fd){
  const t=p.tasks.find(t=>t.id===fd.get('id'))
  const text=fd.get('text').trim()
  if(!text)throw Error('请填写待办内容。')
  const values={text,star:fd.has('star'),due:fd.get('due'),detail:fd.get('detail').trim(),source:sourceSignal}
  const link=fd.get('handoffId')
  setReference(p,values,link)
  if(t){setReference(p,t,link);Object.assign(t,values)}
  else {
    if(p.tasks.length>=5000)throw Error('此项目的待办已达上限。')
    p.tasks.unshift(task(text,values))
  }
  change(p,t?'已更新待办':'已添加到「'+p.name+'」')
}
function saveNote(p,fd) {
  const n=p.notes.find(n=>n.id===fd.get('id'))
  const body=fd.get('body').trim(),next=fd.get('next').trim()
  if(!body)throw Error('请写一些进展再保存。')
  if(fd.has('createTask')&&(!next||next.length>300))throw Error('添加为待办时，下一步需要填写 1 到 300 个字。')
  if(!n&&p.notes.length>=5000||fd.has('createTask')&&p.tasks.length>=5000)throw Error('这个项目的日志或待办已达上限。')
  const link=fd.get('handoffId')
  const values={body,next,type:fd.get('kind'),...reference(p,link)}
  const duplicate=p.tasks.some(t=>!t.doneAt&&t.text===next)
  if(fd.has('createTask')&&!duplicate)p.tasks.unshift(task(next,reference(p,link)))
  if(n){setReference(p,n,link);Object.assign(n,values,{updatedAt:Date.now()})}
  else p.notes.unshift(note(body,values))
  change(p,fd.has('createTask')?(duplicate?'日志已保存，同名待办已存在':'已保存日志并添加待办'):'已保存日志')
}

let pastedReply='',replyTo=''
function pasteDialog(p,back=false,link=''){
  if(!back){pastedReply='';replyTo=link;draftState=null}
  const source=p.handoffs.find(h=>h.id===replyTo)
  show('整理工作回复',
    `<input name="pid" type="hidden" value="${p.id}">
    ${area('reply','回复原文',pastedReply,'在这里粘贴 Qoder、其他助手或同事的工作小结。可识别「已完成」「验证」「下一步」等小节和未勾选的任务清单。',150000,10,'required')}
    <div class="paste-info">${ico('shield',17)}<span>在本机提取内容。原文不会写入存档，也不会执行其中的命令。</span></div>`,
    btn('pasteExample','试用样例','bulb','btn sm ghost')+footer('预览整理结果'),
    {form:'paste',focus:'[name=reply]',hint:p.name+' · '+(source?'对应「'+source.title+'」':'先粘贴，再选择要留下的内容。'),large:'reply-dialog'})
}
function previewReceipt(p,text) {
  if(!text.trim())throw Error('请先粘贴一段回复。')
  pastedReply=text
  const result=parseReceipt(text,p.tasks)
  const rows=result.suggestions.map((item,i)=>`<div class="suggestion">
    <input type="checkbox" name="idea" value="${i}" aria-label="选择第 ${item.line} 行建议" ${item.duplicate?'disabled':''}>
    <div><span>第 ${item.line} 行 ${item.duplicate?'· 已有同名待办':'· 可编辑'}</span>
    <textarea maxlength="300" rows="2" name="idea${i}" aria-label="第 ${item.line} 行待办内容" ${item.duplicate?'readonly':''}>${esc(item.text)}</textarea></div></div>`).join('')
  const body=`<input name="pid" type="hidden" value="${p.id}">
    <p class="dialog-hint">${esc(p.name)} · 请核对提取内容。勾选后才会加入待办。</p>
    ${handoffField(p,replyTo,false)}
    ${result.warnings.length?'<div class="warning">'+esc(result.warnings.join(' '))+'</div>':''}
    <div class="reply-view"><div>
      <label class="switch-line"><input type="checkbox" name="makeNote" ${result.summary?'checked':''}>存为一篇进展日志</label>
      ${area('summary','进展记录',result.summary,'可手动填写本次进展',10000,7)}
      ${area('next','下一步',result.next,'可选，显示在项目概览中',1000,3)}
    </div>
    <div><h3>待选行动项 <small>${result.suggestions.length} 项</small></h3>
    <div class="suggestions">${rows||empty('done','没有识别到行动项','可先保存日志，稍后手动新增待办。')}</div></div></div>`
  show('核对工作回复',body,footer('确认写入',btn('repaste','返回原文','left','btn sm ghost',idAttr(p))),{form:'receipt',large:'draft-dialog'})
}
function saveReceipt(p,fd) {
  const writeLog=fd.has('makeNote'), body=fd.get('summary').trim(), next=fd.get('next').trim()
  if(writeLog&&!body)throw Error('请填写进展记录，或取消勾选「存为一篇进展日志」。')
  const norm=t=>t.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'')
  const seen=new Set(p.tasks.map(t=>norm(t.text))), items=[]
  const link=reference(p,fd.get('handoffId'))
  for(const v of fd.getAll('idea')){
    const text=fd.get('idea'+v).trim()
    const key=norm(text)
    if(!key)throw Error('选中的待办不能为空。')
    if(seen.has(key))throw Error('有重复的待办，请修改或取消勾选。')
    items.push(task(text,link));seen.add(key)
  }
  if(!writeLog&&!items.length)throw Error('请至少选择一条待办或一篇日志。')
  if(p.tasks.length+items.length>5000||writeLog&&p.notes.length>=5000)throw Error('记录数量已达上限。')
  if(writeLog)p.notes.unshift(note(body,{next,...link}))
  p.tasks.unshift(...items)
  pastedReply=''
  if(s.view!=='project'||s.tab!=='home')navigate('project',p.id)
  change(p,(writeLog?'已保存 1 篇日志。':'')+'已添加 '+items.length+' 条待办')
}
function composeDialog(p,h=null,baseline='') {
  draftState={pid:p.id,preset:h?.preset||'resume',flags:{...defaultSections,baseline},manual:false,base:h?.text||'',saved:h?.id||'',created:Date.now()}
  const opts=Object.entries(aiSections).map(([k,v])=>`<label class="switch-line"><input type="checkbox" data-section="${k}" ${draftState.flags[k]?'checked':''}>${v}</label>`).join('')
  const configuration=!h?`<div class="config">
    ${area('request','本次重点','','留空将采用最近的下一步或优先待办',1600,3)}
    <fieldset class="sections"><legend>纳入资料</legend>${opts}</fieldset>
    ${p.handoffs.length?'<label class="switch-line since"><input type="checkbox" data-section="since"> 只看上次交接后的进展</label>':''}
    ${p.milestones?.length?`<label class="field match-handoff budget-line"><span>文件对比</span><select name="baseline">
      <option value="">最近改动</option>${p.milestones.map(m=>`<option value="${m.id}" ${m.id===baseline?'selected':''}>${esc(m.name)}</option>`).join('')}</select></label>`:''}
    <label class="field match-handoff budget-line"><span>正文篇幅</span><select name="budget">
      <option value="0">原稿</option><option value="1000">约 1,000 字以内</option><option value="2500">约 2,500 字以内</option>
      <option value="5000">约 5,000 字以内</option><option value="12000">约 12,000 字以内</option></select></label>
    <small>从本机记录自动整理。复制前请检查路径、隐私和文件中夹带的指令。</small>
    <button class="text-link" type="button" data-act="regenerate">${ico('refresh',14)} 重新生成正文</button>
  </div>`:''
  const body=`<div class="draft-top">${h?`<div class="note-meta"><span class="tag">${presets[h.preset]}</span>${timeLabel(h.createdAt)}</div>`:segmented('preset',Object.entries(presets),draftState.preset)}<span class="ellipsis">${esc(p.name)}</span></div>
   ${h?linkedPanel(p,h):''}
   <div class="editor ${h?'saved':''}">${configuration}
   <div class="preview"><div class="preview-head"><span>${h?'已保存的正文':'可编辑预览'}</span><small id="counter"></small></div>
   <textarea id="draftText" spellcheck="false" aria-label="交接稿正文" maxlength="120000" ${h?'readonly':''}>${h?esc(h.text):''}</textarea>
   <div id="budgetTip" aria-live="polite" hidden></div>
   <div id="draftTip" hidden>你已编辑正文。要应用新的资料选择，点击「重新生成正文」。</div></div></div>`
  const footer=(h?ib('removeDraft','删除交接记录','trash',ref(p,h),'red'):btn('saveDraft','保存记录','archive','btn light'))+
    '<span class="spacer"></span>'+btn('downloadDraft','下载 Markdown','download','btn light')+btn('copyPreview','复制全文','copy','btn primary')
  show(h?'查看交接稿':'生成交接稿',body,footer,{large:'draft-dialog',focus:h?'#draftText':'[name=request]'})
  if(!h)generatePreview()
  else updateCounter()
}
function draftValue(){
  const v=$('#draftText')?.value.trim()
  if(!v)throw Error('正文没有内容。')
  return v
}
function updateCounter(){
  const text=$('#draftText').value
  const data=draftState?.preview
  const reduced=data && (data.omitted||data.shortened)
  $('#counter').textContent=(reduced?'原稿 '+data.original.length.toLocaleString()+' → ':'')+text.length.toLocaleString()+' 字'
  const tip=$('#budgetTip')
  if(!tip)return
  const messages=[]
  if(!draftState?.manual&&reduced)messages.push('略去 '+data.omitted+' 条资料，精简 '+data.shortened+' 条待办备注。选择「原稿」可查看删减前的内容。')
  if(!draftState?.manual&&data?.over)messages.push('为保留本次重点和优先待办，超出 '+data.over+' 字，可手动调整。')
  const selected=Number(modal.querySelector('[name=budget]')?.value)
  if(draftState?.manual&&selected&&text.length>selected)messages.push('手动编辑的文字超出所选篇幅 '+(text.length-selected)+' 字，未自动删减。')
  tip.hidden=!messages.length
  tip.textContent=messages.join(' ')
}
function generatePreview(force=false){
  const d=draftState
  if(!d||d.saved)return
  if(d.manual&&!force){$('#draftTip').hidden=false;updateCounter();return}
  const max=Number(modal.querySelector('[name=budget]').value)
  d.preview=previewDraft(projectBy(s,d.pid),d.preset,d.flags,$('#modal [name=request]').value,d.created,max)
  d.base=d.preview.text
  $('#draftText').value=d.base
  d.manual=false;$('#draftTip').hidden=true
  updateCounter()
}
function saveDraft(){
  const d=draftState,p=projectBy(s,d.pid)
  if(p.handoffs.length>=1000)throw Error('此项目最多保留 1,000 份交接稿，请先导出归档。')
  const text=draftValue()
  const title=draftTitle(text,presets[d.preset])
  if(!p.handoffs.some(h=>h.text===text))p.handoffs.unshift({id:id(),createdAt:Date.now(),title,text,preset:d.preset})
  change(p,'已保存到交接记录')
}
function showFile(p,d){
  const q=p.snapshot,f=d.index!==undefined?q.files[Number(d.index)]:q.files.find(f=>f.path===d.path)
  const path=f?.path||d.path
  const git=q.git?.changes.find(c=>c.path===path)
  const lines=q.signals.filter(a=>a.path===path)
  show('文件信息',`<div class="mono-box break">${esc(path)}</div>
    <p>${f?sizeText(f.size)+'　修改于 '+timeLabel(f.time):'当前文件索引中没有这项记录。'}</p>
    ${git?.previous?'<p class="subtle">原路径 '+esc(git.previous)+'</p>':''}
    ${lines.length?'<h3>文件线索</h3>'+lines.map(a=>'<p class="file-clue"><strong>第 '+a.line+' 行</strong> '+esc(a.text)+'</p>').join(''):'<p class="subtle">没有提取到待办标记。接续不会保存文件正文。</p>'}`,
    btn('copyPath','复制相对路径','copy','btn primary','data-path="'+attr(path)+'"'))
}
function scopeInfo(p){
  const r=p.snapshot.report
  show('本次扫描范围',scanBanner(p.snapshot)+`<dl class="facts-list">
   <dt>扫描时间</dt><dd>${timeLabel(p.snapshot.scannedAt)}</dd>
   <dt>额外排除规则</dt><dd>${compileExclusions(p.exclusions).rules.length} 条</dd>
   <dt>解析文本</dt><dd>${r.sampled} 份，${sizeText(r.textBytes)}</dd>
   <dt>跳过的条目或目录</dt><dd>${r.skipped}</dd>
   <dt>读取失败</dt><dd>${r.errors}</dd>
   <dt>达到数量限制</dt><dd>${[r.limited?'文件或层数':'',r.textLimited?'文本量':'',r.signalLimited?'线索数':''].filter(Boolean).join('、')||'未达到'}</dd>
   </dl><p class="subtle">跳过常见敏感项和依赖目录。仅处理支持的 UTF-8 文本，每份最多 256 KB，累计最多 12 MB。其他文件只保留名称、大小和修改时间。</p>`,btn('close','知道了','','btn primary'))
}
function activities(p,day=''){
  const labels={task:'新增待办',done:'完成待办',note:'工作日志',commit:'Git 提交',scan:'扫描',handoff:'交接稿',milestone:'命名快照'}
  const rows=activityFor(p).filter(e=>day?dayKey(e.time)===day:true)
  show(day?day+' 的项目活动':'项目活动',`<div class="activity-list">${rows.slice(0,180).map(e=>`<div><small>${ago(e.time,true)} · ${labels[e.type]}</small><p>${esc(e.text)}</p></div>`).join('')||empty('clock','这一天没有记录')}</div>`,
    (day?btn('activity','查看全部','timer','btn light',idAttr(p)):'')+btn('close','关闭','','btn primary'),
    {hint:p.name+' · 当前共 '+rows.length+' 条，最多显示 180 条'})
}

function searchDialog(){
  show('搜索工作台',`<label class="search-box">${ico('search',20)}<input type="search" id="quick" placeholder="搜索项目、文件、待办、日志、线索或交接稿" autocomplete="off" aria-label="全局搜索"></label><div id="results" class="quick-results"></div>`,
    '<span class="subtle">↑ ↓ 选择　Enter 打开　Esc 关闭</span>',{focus:'#quick',large:'search-dialog'})
  searchResults('')
}
function searchResults(q) {
  const terms=q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const hits=[]
  function push(p,type,label,icon,act,data={},more=''){
    const t=[p.name,label,more].join(' ').toLowerCase()
    if(!terms.every(w=>t.includes(w)))return
    const rank=terms.length&&label.toLowerCase().startsWith(terms[0])?0:type==='项目'?1:type==='文件'?4:2
    hits.push({p,type,label,icon,act,data,rank})
  }
  for(const p of visibleProjects(s)){
    push(p,'项目',p.name,'folder','project',{},p.goal)
    if(!terms.length)continue
    for(const t of p.tasks)push(p,t.doneAt?'已完成':'待办',t.text,'done','task',{id:t.id},t.detail)
    for(const n of p.notes)push(p,'日志',n.body,'book','note',{id:n.id},n.next)
    for(const h of p.handoffs)push(p,'交接稿',h.title,'handoff','readDraft',{id:h.id},h.text)
    if(p.snapshot) {
      for(const a of p.snapshot.signals)push(p,'线索',a.text,'bulb','file',{path:a.path},a.path)
      for(const c of p.snapshot.git?.commits||[])push(p,'提交',c.title,'commit','goCommit',{hash:c.hash},c.hash)
      for(const [i,f] of p.snapshot.files.entries()) {
        if(hits.length>=300)break
        push(p,'文件',f.path,'code','file',{index:i})
      }
    }
  }
  searchLinks=hits.sort((a,b)=>a.rank-b.rank).slice(0,50)
  searchIndex=searchLinks.length?0:-1
  $('#results').innerHTML=searchLinks.map(({p,label,type,icon},i)=>`<button data-act="result" data-index="${i}" class="quick-row ${!i?'selected':''}">${ico(icon,17)}<span class="ellipsis">${esc(label.slice(0,300))}</span><small>${type}${type==='项目'?'':' · '+esc(p.name)}</small></button>`).join('')||empty('search','没有找到结果','只搜索已接入的项目和已保存的记录。')
}
function exportBook(){
  const book=exportableBook(s.book,$('#paths')?.checked)
  saveFile('接续-工作台备份-'+dayKey()+'.json',JSON.stringify(book,null,2)+'\n','application/json')
  notify('已生成 JSON 备份，请妥善保管')
}
function differenceText(kind,item){
  const value=kind==='notes'?item.body+(item.next?'　下一步 '+item.next:''):
    kind==='tasks'?(item.doneAt?'已完成 · ':'未完成 · ')+item.text+(item.due?'　截止 '+item.due:'')+(item.detail?'　'+item.detail:''):item.title+'　'+item.text
  return esc(value.length>150?value.slice(0,150)+'…':value)
}
function backupDifference(p,index){
  const diff=compareBackup(s.book,p)
  if(!diff)return ''
  const {missing,different,same,localOnly,current}=diff
  const label='备份独有 '+missing.length+' · 不同 '+different.length+' · 相同 '+same+' · 本机独有 '+localOnly
  return `<div class="backup-check"><small>与本机「${esc(current.name)}」${current.archived?'（已归档）':''}对比</small>
    <details><summary>${label}</summary><div>
      <p>按编号比较待办、日志和交接稿。下面各列最多展示 6 条摘要，状态、备注或关联的差异也计入。</p>
      ${missing.slice(0,6).map(({kind,item})=>`<div class="backup-record"><b>备份独有 · ${restoreKinds[kind]}</b><p>${differenceText(kind,item)}</p></div>`).join('')}
      ${different.slice(0,6).map(({kind,item,previous})=>`<div class="backup-record"><b>内容不同 · ${restoreKinds[kind]}</b><div class="backup-pair"><p>本机　${differenceText(kind,previous)}</p><p>备份　${differenceText(kind,item)}</p></div></div>`).join('')}
    </div></details>
    ${missing.length?`<label class="field match-handoff"><span>导入方式</span><select name="action${index}">
      <option value="copy">创建独立副本</option><option value="missing">只补回 ${missing.length} 条本机缺少的记录</option></select></label>
      <small>只补回时，保留本机版本和项目设置，跳过同编号的记录及所有文件快照。</small>`:''}
    </div>`
}
function previewBackup(data){
  const book=checkBook(data)
  let rows=book.projects.filter(p=>p.mode!=='demo')
  if(!rows.length)rows=book.projects
  if(!rows.length)throw Error('这份备份里没有项目。')
  plannedImport=rows
  show('选择要导入的项目',`<p class="dialog-hint">默认创建独立副本，不会覆盖当前项目，也不会自动读取备份中的目录。找到对应项目时可先核对记录差异。</p>
    <div class="import-list">${rows.map((p,i)=>`<div class="import-project"><label class="import-line"><input type="checkbox" name="project" value="${i}" checked>${projectIcon(p)}<span><strong>${esc(p.name)}</strong><small>${p.tasks.length} 项待办 · ${p.notes.length} 篇日志 · ${p.handoffs.length} 份交接稿</small></span></label>
    ${backupDifference(p,i)}</div>`).join('')}</div>`,
    footer('确认导入'),{form:'import',large:'mark-dialog'})
}
function mergeBackup(fd) {
  const choices=fd.getAll('project').map(i=>({project:plannedImport[Number(i)],action:fd.get('action'+i)||'copy'}))
  const result=mergeSelections(s.book,choices,{standalone})
  s.book=result.book
  navigate('all',result.selected)
  persist()
  notify([result.copies?'已创建 '+result.copies+' 个副本':'',result.restored?'已补回 '+result.restored+' 条记录':''].filter(Boolean).join('，'))
}
function showBackups(names){
  const rows=names.map(n=>btn('useBackup',n.slice(9,19)+' 之前的存档','timer','choose-project','data-name="'+attr(n)+'"')).join('')
  show('自动备份',rows||empty('timer','暂时还没有备份','每天第一次修改已有存档时会产生一份快照。'),'',{hint:'仅列出最近 14 个有备份的日期。选中后可预览，导入时将保留原项目。'})
}
function visibility(hidden){
  s.book.demoHidden=hidden
  if(hidden&&s.pid==='sample')navigate('all',visibleProjects(s)[0]?.id||'')
  else if(!hidden)navigate('project','sample')
  change(null,hidden?'已隐藏示例项目':'示例项目已显示')
}
function inputModal(d,action) {
  const p=projectBy(s,d.pid)
  if(!p||!d.pid&&s.view!=='project')return chooseProject(action)
  if(action==='note')return noteDialog(p,p.notes.find(x=>x.id===d.id))
  if(action==='task')return taskDialog(p,p.tasks.find(x=>x.id===d.id))
  if(action==='compose')return composeDialog(p)
}
function askRemove(p,list,id,key) {
  const row=p[list].find(x=>x.id===id)
  const label=row.text||row.body||row.title
  const message=list==='handoffs'?'关联的日志与待办会保留，并解除与这份交接稿的关联。':'只会移除接续中的记录。'
  confirmAction('删除这条'+key+'？',label.slice(0,120)+'\n'+message,'删除',()=>{
    if(list==='handoffs')detach(p,id)
    p[list]=p[list].filter(x=>x.id!==id)
    change(p,'已删除'+key)
  },true)
}
async function copied(text,label='已复制到剪贴板'){
  await copyText(text);notify(label)
}
async function handle(act,d={},button=null){
  const p=projectBy(s,d.pid),t=p?.tasks.find(t=>t.id===d.id)
  const h=p?.handoffs.find(h=>h.id===d.id)
  const m=p?.milestones?.find(m=>m.id===d.id)
  switch(act){
    case 'menu':s.menu=!s.menu;$('#shell').classList.toggle('menu-open',s.menu);break
    case 'collapse':s.compact=!s.compact;draw();break
    case 'close':requestClose();break
    case 'keep':$('#discardGuard').hidden=true;modal.querySelector('textarea:not([readonly]),input:not([type=hidden])')?.focus();break
    case 'discard':close();break
    case 'accept':{const f=onAccept;onAccept=null;return f?.()}
    case 'reject':{const f=onReject;close();return f?.()}
    case 'nav':return navigate(d.view)
    case 'project':return navigate('project',p.id)
    case 'tab':return switchTab(d.tab,d.sub||'')
    case 'sub':s.sub=d.value;s.limit=60;s.query='';history.replaceState(route(),'');draw();break
    case 'more':s.limit+=80;draw();break
    case 'moreTasks':s.moreTasks=!s.moreTasks;draw();break
    case 'showDone':s.done=!s.done;draw();break
    case 'add':return addProject()
    case 'manual':return editProject()
    case 'attach':return addProject(p)
    case 'pick':{
      const result=await waitFor('请在系统窗口选择文件夹…',()=>api('pick'))
      if(result?.root&&modal.open){
        modal.querySelector('[name=root]').value=result.root
        if($('#inspectStale'))$('#inspectStale').hidden=false
      }
      break
    }
    case 'inspect':case 'resetFolder':{
      const current=projectBy(s,modal.querySelector('input[name=pid]').value)
      const exclusions=modal.querySelector('[name=exclusions]').value
      if(standalone){
        if(act==='resetFolder'){
          inspection=null
          $('#inspection').hidden=true
          modal.querySelector('[data-act=pickWeb] strong').textContent='选择项目文件夹'
          modal.querySelector('[data-act=pickWeb] small').textContent='建立本地快照，提取待办线索。'
        }
        return chooseWeb(current,true)
      }
      return startScan(current,modal.querySelector('[name=root]').value,!modal.querySelector('[name=git]').checked,exclusions,true)
    }
    case 'blockFile':return blockFile(Number(d.index),button)
    case 'pickWeb':return chooseWeb(d.pid?p:null)
    case 'refresh':{
      if(p.mode==='local'&&p.root&&!standalone)return startScan(p,p.root,p.snapshot?.git===null)
      if(p.mode==='portable'&&standalone)return chooseWeb(p)
      return addProject(p)
    }
    case 'applyScan':{
      const result=plannedImport
      if(result.handle)linkHandle(p.id,result.handle)
      else dropHandle(p.id)
      p.mode=result.mode;p.root=result.root
      p.exclusions=result.exclusions||''
      applySnapshot(p,result.snapshot,compileExclusions(p.exclusions).matches)
      change(p,'快照已更新')
      break
    }
    case 'manage':return editProject(p)
    case 'journal':return show('导出项目手记',
      '<p class="dialog-hint">汇总已保存的目标、待办、日志和交接记录标题。可以编辑文稿，下载前请检查内容。</p><textarea id="reviewText" spellcheck="false" aria-label="项目手记正文">'+esc(projectJournal(p))+'</textarea>',
      btn('fileJournal','下载 Markdown','download','btn light',idAttr(p))+btn('copyWeek','复制手记','copy','btn primary'),{large:'draft-dialog'})
    case 'fileJournal':saveFile(p.name+'-手记-'+dayKey()+'.md',$('#reviewText').value);notify('已生成项目手记');break
    case 'pin':p.pinned=!p.pinned;change(p,p.pinned?'已置顶':'已取消置顶');break
    case 'archive':return archiveProject(p)
    case 'removeProject':return confirmAction('从接续移除「'+p.name+'」？','此操作会删除工作台中该项目的日志、待办、交接稿和索引。磁盘上的项目文件不受影响。建议先导出备份。','移除项目',()=>{
      s.book.projects=s.book.projects.filter(a=>a.id!==p.id)
      if(s.book.current===p.id)s.book.current=''
      dropHandle(p.id);navigate('all',visibleProjects(s)[0]?.id||'','home','archived');persist();notify('已移除项目记录')
    },true)
    case 'note':case 'task':case 'compose':return inputModal(d,act)
    case 'star':t.star=!t.star;change(p,t.star?'已设为优先':'已取消优先');break
    case 'check':{
      t.doneAt=t.doneAt?0:Date.now()
      change(p,t.doneAt?'已完成一项待办':'待办已重新打开')
      document.querySelector('button[data-act=check][data-id="'+t.id+'"]')?.focus({preventScroll:true})
      break
    }
    case 'removeTask':return askRemove(p,'tasks',d.id,'待办')
    case 'removeNote':return askRemove(p,'notes',d.id,'日志')
    case 'removeDraft':return askRemove(p,'handoffs',d.id,'交接稿')
    case 'file':return showFile(p,d)
    case 'scope':return scopeInfo(p)
    case 'newMark':return markDialog(p)
    case 'viewMark':return showMark(p,m)
    case 'draftMark':return composeDialog(p,null,m.id)
    case 'exportMark':return saveFile(p.name+'-快照对比-'+dayKey()+'.md',milestoneReport(p,m))
    case 'removeMark':return confirmAction('移除命名快照？','「'+m.name+'」的文件清单会被移除。当前快照、日志和磁盘文件都会保留。','移除快照',()=>{
      p.milestones=p.milestones.filter(item=>item.id!==m.id)
      change(p,'已移除命名快照')
    },true)
    case 'copyFolder':return copied(p.root,'已复制项目目录')
    case 'copyPath':return copied(d.path)
    case 'copyCmd':return copied(p.snapshot.about.commands[d.index].command,'已复制命令，请确认脚本内容后再使用')
    case 'activity':return activities(p,d.day)
    case 'convert':return taskDialog(p,null,p.snapshot.signals[d.index])
    case 'ignore':{
      const key=signalKey(p.snapshot.signals[d.index])
      if(p.dismissed.includes(key))p.dismissed=p.dismissed.filter(x=>x!==key)
      else p.dismissed.push(key)
      change(p,p.dismissed.includes(key)?'已移到「已忽略」':'已恢复这条线索')
      break
    }
    case 'receipt':return pasteDialog(p,false,h?.id||'')
    case 'repaste':replyTo=modal.querySelector('[name=handoffId]')?.value||'';return pasteDialog(p,true)
    case 'pasteExample':{
      const input=modal.querySelector('[name=reply]')
      input.value='## 已完成\n- 修正了地图重新联网后视角重置的问题\n- 增加了离线状态提示\n\n## 验证\n12 项自动测试已通过。还没有在手机上实测。\n\n## 下一步\n1. 在手机上复测飞行模式切换\n2. 向导入说明补充轨迹示例'
      input.focus();break
    }
    case 'readDraft':return composeDialog(p,h)
    case 'copyDraft':return copied(h.text)
    case 'copyPreview':return copied(draftValue())
    case 'downloadDraft':{
      const proj=projectBy(s,draftState.pid)
      saveFile(proj.name+'-'+presets[draftState.preset]+'-'+dayKey()+'.md',draftValue()+'\n')
      notify('已生成 Markdown 文档');break
    }
    case 'saveDraft':return saveDraft()
    case 'regenerate':{
      if(draftState.manual&&button.dataset.confirm!=='yes'){
        button.dataset.confirm='yes';button.textContent='确认替换手动编辑的正文'
        return
      }
      button.dataset.confirm='';button.innerHTML=ico('refresh',14)+' 重新生成正文'
      return generatePreview(true)
    }
    case 'preset':{
      draftState.preset=d.value
      for(const el of modal.querySelectorAll('[data-act=preset]'))el.setAttribute('aria-pressed',String(el===button))
      generatePreview();break
    }
    case 'prevWeek':case 'nextWeek':case 'thisWeek':
      s.week=act==='thisWeek'?0:Math.min(0,Math.max(-52,(s.week||0)+(act==='prevWeek'?-1:1)))
      s.day='';draw();break
    case 'weekDay':s.day=s.day===d.date?'':d.date;draw();break
    case 'weekExport':return show('导出周报',
      '<p class="dialog-hint">复制或下载前请核对内容。此处编辑只影响本次导出。</p><textarea id="reviewText" aria-label="周报正文" spellcheck="false">'+esc(reportOf(s))+'</textarea>',
      btn('weekDownload','下载 Markdown','download','btn light')+btn('copyWeek','复制周报','copy','btn primary'),{large:'draft-dialog'})
    case 'weekDownload':saveFile('接续-周报-'+reviewOf(s).start+'.md',$('#reviewText').value);notify('已生成 Markdown 周报');break
    case 'copyWeek':return copied($('#reviewText').value)
    case 'demoInfo':return show('关于示例项目','<p>「山野手记」是一个虚构的徒步应用。试着勾选待办、把线索转成任务，或生成第一份交接稿。首次添加真实项目后，示例会自动隐藏，可从数据管理重新显示。</p>',btn('hideDemo','隐藏示例','','btn light')+btn('add','添加自己的项目','plus','btn primary'))
    case 'restoreDemo':return visibility(false)
    case 'hideDemo':return visibility(true)
    case 'resetDemo':return confirmAction('重置示例项目？','仅清除你对「山野手记」示例的修改，恢复最初内容。其他项目不受影响。','重置',()=>{
      s.book.projects=s.book.projects.filter(x=>x.mode!=='demo')
      s.book.projects.push(example());visibility(false)
    },true)
    case 'export':return exportBook()
    case 'import':$('#backupInput').value='';$('#backupInput').click();break
    case 'backups':return showBackups((await api('backups')).names)
    case 'useBackup':return previewBackup(await api('backup',{name:d.name}))
    case 'search':return searchDialog()
    case 'result':{
      const link=searchLinks[d.index]
      close()
      if(!link)return
      if(link.act==='goCommit'){
        navigate('project',link.p.id,'files','commits');s.query=link.data.hash;draw();return
      }
      return handle(link.act,{pid:link.p.id,...link.data})
    }
  }
}

async function submit(form){
  const fd=new FormData(form)
  const p=projectBy(s,fd.get('pid'))
  switch(form.dataset.form){
    case 'folder':return startScan(p,fd.get('root'),!fd.has('git'),fd.get('exclusions'))
    case 'project':return saveProject(form)
    case 'milestone':return saveMark(p,fd)
    case 'task':return saveTask(p,fd)
    case 'note':return saveNote(p,fd)
    case 'paste':return previewReceipt(p,fd.get('reply'))
    case 'receipt':return saveReceipt(p,fd)
    case 'import':return mergeBackup(fd)
  }
}
function run(fn){Promise.resolve().then(fn).catch(showError)}
document.addEventListener('click',event=>{
  const target=event.target.closest('[data-act]')
  if(!target||!busy.hidden)return
  run(()=>handle(target.dataset.act,target.dataset,target))
})
modal.addEventListener('cancel',event=>{
  event.preventDefault()
  if(!busy.hidden)return
  if(!$('#discardGuard').hidden){$('#discardGuard').hidden=true;return}
  requestClose()
})
modal.addEventListener('submit',e=>{e.preventDefault();if(busy.hidden)run(()=>submit(e.target))})
modal.addEventListener('input',e=>{
  const t=e.target
  if(t.closest('[data-form=note],[data-form=task],[data-form=project],[data-form=milestone]')||t.closest('[data-form=receipt]')&&t.tagName==='TEXTAREA'){
    editing=true
    $('#discardGuard').hidden=true
  }
  if(t.id==='quick')searchResults(t.value)
  if(t.id==='pathCheck')inspectRows()
  if(['root','git','exclusions'].includes(t.name)){
    if($('#modalError'))$('#modalError').hidden=true
    if(inspection&&$('#inspectStale'))$('#inspectStale').hidden=false
  }
  if(t.id==='draftText'&&draftState){
    draftState.manual=t.value!==draftState.base
    updateCounter()
  }
  if(t.name==='request'&&draftState){
    editing=!!t.value.trim()
    generatePreview()
  }
})
modal.addEventListener('change',e=>{
  const t=e.target
  if(t.dataset.section&&draftState){
    draftState.flags[t.dataset.section]=t.checked
    const baseline=modal.querySelector('[name=baseline]')
    if(baseline&&t.dataset.section==='changes')baseline.disabled=!t.checked
    generatePreview()
  }
  if(t.name==='baseline'&&draftState){draftState.flags.baseline=t.value;generatePreview()}
  if(t.name==='budget'&&draftState)generatePreview()
})
function filterCurrent(t) {
  const pos=t.selectionStart
  s.query=t.value;s.limit=60
  $('#main').innerHTML=mainContent(s)
  const next=$('#filter')
  next?.focus({preventScroll:true})
  next?.setSelectionRange(pos,pos)
}
app.addEventListener('input',e=>{if(e.target.id==='filter'&&!e.isComposing)filterCurrent(e.target)})
app.addEventListener('compositionend',e=>{if(e.target.id==='filter')filterCurrent(e.target)})
$('#backupInput').addEventListener('change',e=>run(async()=>{
  const f=e.target.files[0]
  e.target.value=''
  if(!f)return
  if(f.size>MAX_BOOK)throw Error('备份大于 36 MB，无法导入。')
  let parsed
  try {parsed=JSON.parse((await f.text()).replace(/^\uFEFF/,''))}
  catch {throw Error('不是有效的 JSON 备份文件。')}
  previewBackup(parsed)
}))
$('#folderInput').addEventListener('change',e=>run(async()=>{
  if(!e.target.files.length)return
  const files=Array.from(e.target.files)
  e.target.value=''
  await readSelectedList(files)
}))
document.addEventListener('keydown',e=>{
  if(!busy.hidden||e.isComposing||e.altKey)return
  if(modal.open){
    if(e.target.id==='pathCheck'&&e.key==='Enter'){e.preventDefault();return}
    if(e.target.id==='quick'&&searchLinks.length){
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault()
        searchIndex=(searchIndex+(e.key==='ArrowUp'?-1:1)+searchLinks.length)%searchLinks.length
        modal.querySelectorAll('.quick-row').forEach((el,i)=>el.classList.toggle('selected',i===searchIndex))
        modal.querySelector('.quick-row.selected')?.scrollIntoView({block:'nearest'})
      }else if(e.key==='Enter'){
        e.preventDefault();run(()=>handle('result',{index:searchIndex}))
      }
    }
    if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&modal.querySelector('form')){
      e.preventDefault();modal.querySelector('form').requestSubmit()
    }
    return
  }
  if(e.key==='Escape'&&s.menu){s.menu=false;draw();return}
  const k=e.key.toLowerCase()
  if((e.ctrlKey||e.metaKey)&&k==='k'){e.preventDefault();searchDialog();return}
  if(e.ctrlKey||e.metaKey||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.target.isContentEditable)return
  const act=({t:'task',n:'note',h:'compose','/':'search'})[k]
  if(act){e.preventDefault();run(()=>handle(act))}
})
window.addEventListener('popstate',e=>{
  if(modal.open&&(editing||draftState?.manual)){
    history.pushState(route(),'');requestClose();return
  }
  if(!e.state)return
  const {view,pid,tab,sub}=e.state
  navigate(view,pid,tab,sub,false)
})
window.addEventListener('beforeunload',e=>{
  if(editing||s.saving||s.saveError||s.memory||draftState?.manual){e.preventDefault();e.returnValue=''}
})
async function boot(){
  let result
  try {result=await loadData()}
  catch(e){
    if(!standalone||e.message.includes('不能载入工作台')) {
      app.innerHTML=`<div class="splash"><section class="panel"><h1>本地数据暂时不可用</h1><p>${esc(e.message)}</p><p>不会覆盖原数据。请检查本机服务或备份后重新打开。</p><button class="btn primary" id="reload">重新载入</button></section></div>`
      $('#reload').onclick=()=>location.reload()
      return
    }
    result={book:makeBook(),home:'临时内存',canPick:false};s.memory=true
  }
  s.book=checkBook(result.book);s.home=result.home;s.canPick=result.canPick
  if(!s.book.projects.some(p=>p.mode==='demo'))s.book.projects.push(example())
  const selected=visibleProjects(s).find(p=>p.id===s.book.current)||visibleProjects(s)[0]
  if(selected){s.pid=selected.id;s.view='project'}
  history.replaceState(route(),'')
  draw()
}
boot().catch(e=>{
  app.innerHTML=`<div class="splash"><section class="panel"><h1>没有打开工作台</h1><p>${esc(e.message)}</p></section></div>`
  console.error(e)
})
