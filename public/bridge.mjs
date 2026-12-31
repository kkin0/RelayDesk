import { makeBook } from '../core/model.mjs'
import { checkBook, MAX_BOOK } from '../core/validate.mjs'
import { LIMITS, excluded, newReport, importance } from '../core/scope.mjs'
import { analyze, inspectEntries } from '../core/analyze.mjs'

const session=document.querySelector('meta[name=relay]').content
export const standalone=session==='standalone'
// 数据库名保持稳定。内容版本由 checkBook 识别，旧数据在实际保存时才会升级。
export const dbKey='relaydesk.projects.v1'
export async function api(method,data={}) {
  if(standalone)throw Error('此功能需要启动接续本机版。')
  let response
  try {
    response=await fetch('/api/'+method,{method:'POST',headers:{'Content-Type':'application/json','X-Relay-Session':session},
      body:JSON.stringify(data),credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'})
  } catch {throw Error('连接中断。请保留本页，重新启动本机版并备份当前改动。')}
  const result=await response.json()
  if(!response.ok)throw Object.assign(Error(result.error||'请求失败。'),{status:response.status})
  return result
}
let dbPromise
function database(){
  if (!dbPromise) dbPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open(dbKey,1)
    req.onupgradeneeded=()=>req.result.createObjectStore('data')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(Error('浏览器未开放本机存储。请使用普通窗口或本机版。'))
  })
  return dbPromise
}
async function localBook(next){
  const db=await database()
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('data',next?'readwrite':'readonly')
    const storage=tx.objectStore('data')
    const read=storage.get('book')
    let result
    read.onsuccess=()=>{
      try {
        const old=checkBook(read.result||makeBook())
        if(!next){result=old;return}
        if(next.revision!==old.revision)throw Error('其他窗口已更新工作台。请先备份当前改动，再重新载入。')
        const checked=checkBook(next)
        if(new Blob([JSON.stringify(checked,null,2)]).size>MAX_BOOK)throw Error('数据超过 36 MB 上限，请先导出备份。')
        checked.revision++
        storage.put(checked,'book')
        result={revision:checked.revision}
      } catch(err){reject(err);tx.abort()}
    }
    tx.oncomplete=()=>resolve(result)
    tx.onerror=()=>reject(Error('本机存储不可用或空间不足，请导出备份。'))
    tx.onabort=()=>reject(Error('未能保存本机数据，请导出备份。'))
  })
}
export async function loadData(){
  if(!standalone)return api('load')
  return {book:await localBook(),home:'此浏览器的本地数据库（IndexedDB）',canPick:false}
}
export function saveData(book) {
  return standalone ? localBook(book) : api('save',book)
}
export function saveFile(name,text,mime='text/markdown'){
  const url=URL.createObjectURL(new Blob([text],{type:mime+';charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url;a.download=name.replace(/[\\/:*?"<>|\r\n]/g,'_')
  document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),4000)
}
export async function copyText(value){
  try {await navigator.clipboard.writeText(value);return}
  catch{
    const active=document.activeElement
    const field=document.createElement('textarea')
    field.className='clip'
    field.value=value
    ;(document.querySelector('dialog[open]')||document.body).append(field)
    field.select()
    let copied=false
    try{copied=document.execCommand('copy')}finally{field.remove();active?.focus()}
    if(!copied)throw Error('剪贴板不可用，请选中文字后按 Ctrl+C。')
  }
}
// 浏览器的目录访问授权只用于这次读取。句柄不进入备份，也不在下次打开时自动申请。
const handles=new Map()
export const canRepick=id=>handles.has(id)
export function linkHandle(id,handle){if(handle)handles.set(id,handle)}
export function dropHandle(id){handles.delete(id)}
export async function portableFolder(previousId,skip=()=>false,preview=false,chosen=null){
  const source=chosen||handles.get(previousId)||await window.showDirectoryPicker({mode:'read'})
  const report=newReport(), entries=[], queue=[['',source,0]]
  let visited=0
  walk:for(let i=0;i<queue.length;i++){
    const [prefix,dir,depth]=queue[i]
    try{
      const batch=[]
      for await(const item of dir.values()){
        if(++visited>LIMITS.entries){report.limited=true; break}
        batch.push(item)
      }
      batch.sort((a,b)=>importance(a.name)-importance(b.name)||a.name.localeCompare(b.name))
      for(const item of batch){
        if(entries.length>=LIMITS.files){report.limited=true;break walk}
        const file=prefix+item.name
        if(excluded(file)){report.skipped++;continue}
        if(skip(file)){report.skipped++;report.customSkipped++;continue}
        if(item.kind==='directory'){
          if(depth>=LIMITS.depth){report.limited=true;continue}
          queue.push([file+'/',item,depth+1])
        }else{
          try {
            const blob=await item.getFile()
            entries.push({path:file,size:blob.size,time:Math.max(blob.lastModified,0),blob})
          } catch {report.errors++}
        }
      }
      if(visited>LIMITS.entries)break
    } catch(e){if(i===0)throw e;report.errors++}
  }
  if(preview)return {name:source.name,root:source.name,inspection:inspectEntries(entries,report),handle:source}
  const snapshot=await analyze(entries,readBlob,report)
  return {name:source.name,root:source.name,snapshot,handle:source}
}
async function readBlob(f){return new Uint8Array(await f.blob.arrayBuffer())}
export async function portableList(list,skip=()=>false,preview=false){
  const report=newReport(), entries=[]
  let name=''
  let visited=0
  for(const blob of list) {
    if(++visited>LIMITS.entries){report.limited=true;break}
    const [first,...parts]=blob.webkitRelativePath.split('/')
    if(!name)name=first
    if(first!==name||!parts.length)throw Error('请一次选择一个项目文件夹。')
    if(entries.length>=LIMITS.files){report.limited=true;break}
    const file=parts.join('/')
    if(parts.length>LIMITS.depth+1){report.limited=true;continue}
    if(excluded(file)){report.skipped++;continue}
    if(skip(file)){report.skipped++;report.customSkipped++;continue}
    entries.push({path:file,size:blob.size,time:Math.max(blob.lastModified,0),blob})
  }
  if(!name)throw Error('目录为空。可以先新建一个手动项目。')
  if(preview)return {name,root:name,inspection:inspectEntries(entries,report)}
  return {name,root:name,snapshot:await analyze(entries,readBlob,report)}
}
