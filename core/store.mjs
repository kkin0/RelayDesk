import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, readdir, rename, unlink, copyFile, constants } from 'node:fs/promises'
import { makeBook, dayKey } from './model.mjs'
import { checkBook, MAX_BOOK } from './validate.mjs'
import { SafeError } from './scan.mjs'

export function storeAt(home) {
  const file=path.join(home,'projects.json'), history=path.join(home,'backups')
  let tail=Promise.resolve()
  async function readState() {
    let raw
    try {raw=await readFile(file,'utf8')}
    catch (e) {
      if (e.code==='ENOENT')return {book:makeBook(),exists:false}
      throw new SafeError('无法读取本地数据文件。请检查存储目录。',500)
    }
    try {return {book:checkBook(JSON.parse(raw)),exists:true}}
    catch {throw new SafeError('本地数据文件格式异常，已停止写入以保护原件。请从 backups 中恢复。',500)}
  }
  async function load(){return (await readState()).book}
  async function names(){
    try { return (await readdir(history)).filter(n=>/^projects-\d{4}-\d\d-\d\d\.json$/.test(n)).sort().reverse() }
    catch(e){ if(e.code==='ENOENT')return []; throw e }
  }
  async function backup() {
    await mkdir(history,{recursive:true,mode:0o700})
    try {
      await copyFile(file,path.join(history,'projects-'+dayKey()+'.json'),constants.COPYFILE_EXCL)
    } catch (e) { if(e.code==='EEXIST') return; throw e }
    for(const name of (await names()).slice(14)){
      await unlink(path.join(history,name)).catch(()=>{})
    }
  }
  async function save(value) {
    let next
    try {next=checkBook(value)}
    catch(e){throw new SafeError(e.message)}
    const {book:prev,exists}=await readState()
    if(next.revision!==prev.revision)throw new SafeError('另一个窗口已保存更新。请先备份此处的改动，再重新载入。',409)
    next.revision++
    const json=JSON.stringify(next,null,2)+'\n'
    if(Buffer.byteLength(json)>MAX_BOOK)throw new SafeError('工作台数据已达 36 MB 上限，请先备份并移除闲置项目。',413)
    await mkdir(home,{recursive:true,mode:0o700})
    if(exists)await backup()
    const temp=path.join(home,'writing-'+randomUUID()+'.tmp')
    try {
      const handle=await open(temp,'wx',0o600)
      try {await handle.writeFile(json,'utf8'); await handle.sync()} finally {await handle.close()}
      await rename(temp,file)
    } catch(e){await unlink(temp).catch(()=>{});throw e}
    return {revision:next.revision}
  }
  return {load, names,
    async fromBackup(name){
      if(!(await names()).includes(name))throw new SafeError('找不到这份备份。')
      try{return checkBook(JSON.parse(await readFile(path.join(history,name),'utf8')))}
      catch{throw new SafeError('备份损坏，请选择另一个日期。')}
    },
    save(book){
      const run=tail.then(()=>save(book))
      tail=run.catch(()=>{})
      return run
    }}
}
