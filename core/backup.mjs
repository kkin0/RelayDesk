import { id } from './model.mjs'
import { cleanText } from './scope.mjs'
import { checkBook, MAX_BOOK } from './validate.mjs'

// 快照清单的相对路径属于项目资料。这里仅处理本机项目目录字段，避免把盘符或用户目录带到另一版。
function directoryLabel(root) {
  return typeof root==='string' && !/[\\/:]/.test(root) && root!=='.' && root!=='..' ? root : ''
}
export function exportableBook(book, includeRoots=false) {
  return {...book,projects:book.projects.map(p=>{
    if(includeRoots)return {...p}
    return {...p,mode:p.mode==='local'?'portable':p.mode,root:p.mode==='local'?'':directoryLabel(p.root)}
  })}
}
export const restoreKinds={tasks:'待办',notes:'日志',handoffs:'交接稿'}
const categories=Object.keys(restoreKinds)
function sourceOf(p){return p.originId||p.id}
function equalFields(a,b){
  if(a===b)return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equalFields(a[k],b[k]))
}
export function compareBackup(book,backup){
  const exact=book.projects.find(p=>p.id===backup.id)
  const matches=book.projects.filter(p=>sourceOf(p)===sourceOf(backup))
  const current=exact||(matches.length===1?matches[0]:null)
  if(!current||current.mode==='demo'||backup.mode==='demo')return null
  const missing=[],different=[]
  let same=0,localOnly=0
  for(const kind of categories){
    const remaining=new Map(current[kind].map(item=>[item.id,item]))
    for(const item of backup[kind]){
      const previous=remaining.get(item.id)
      if(!previous)missing.push({kind,item})
      else if(equalFields(previous,item))same++
      else different.push({kind,item,previous})
      remaining.delete(item.id)
    }
    localOnly+=remaining.size
  }
  return {current,same,localOnly,missing,different}
}
function augmented(diff,now){
  const p=diff.current
  if(!diff.missing.length)throw Error('没有可以补回的记录。')
  const result={...p,updatedAt:now}
  for(const kind of categories){
    const add=diff.missing.filter(r=>r.kind===kind).map(r=>r.item)
    if(add.length)result[kind]=[...p[kind],...add].sort((a,b)=>b.createdAt-a.createdAt)
  }
  return result
}
function independent(p,projects,standalone,now){
  const display=cleanText(p.name,82)||'项目'
  let name=display+'（副本）', index=2
  while(projects.some(x=>x.name===name))name=display+'（副本 '+index+++'）'
  const uniqueRoot=!projects.some(x=>x.mode==='local'&&x.root.toLowerCase()===p.root.toLowerCase())
  const keepRoot=p.mode==='local' && !standalone && p.root && uniqueRoot
  const mode=p.mode==='demo'||p.mode==='local'&&!keepRoot?'portable':p.mode
  const root=keepRoot?p.root:(p.mode==='portable'?directoryLabel(p.root):'')
  return {...p,id:id(),originId:sourceOf(p),name,mode,root,updatedAt:now,pinned:false,archived:false}
}
// 操作在新对象上完成，整体通过格式、关系和容量校验后才会交给存储层。
// 补回模式只加入当前工作台缺少的编号，绝不替换已有记录或改动文件索引。
export function mergeSelections(book, choices, {standalone=false, now=Date.now()}={}){
  if(!choices.length)throw Error('请至少选择一个项目。')
  const seen=new Set(),copies=[],restored=new Map()
  let count=0
  for(const {project,action} of choices){
    if(seen.has(project.id))throw Error('同一份备份项目只能选择一次。')
    seen.add(project.id)
    if(action==='copy')copies.push(independent(project,[...book.projects,...copies],standalone,now))
    else if(action==='missing'){
      const diff=compareBackup(book,project)
      if(!diff||restored.has(diff.current.id))throw Error('无法唯一确定目标项目，请选择导入副本。')
      restored.set(diff.current.id,augmented(diff,now))
      count+=diff.missing.length
    }else throw Error('请选择导入方式。')
  }
  const projects=[...copies,...book.projects.map(p=>restored.get(p.id)||p)]
  const checked=checkBook({...book,projects,demoHidden:copies.length?true:book.demoHidden})
  if(new Blob([JSON.stringify(checked,null,2)]).size>=MAX_BOOK-2048)throw Error('合并后超过 36 MB 上限，请减少选择。')
  return {book:checked,copies:copies.length,restored:count,selected:copies[0]?.id||restored.keys().next().value}
}
