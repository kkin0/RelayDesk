import { lstat, realpath, readdir, open, stat } from 'node:fs/promises'
import path from 'node:path'
import { homedir } from 'node:os'
import { LIMITS, excluded, newReport, importance } from './scope.mjs'
import { repository } from './history.mjs'
import { analyze, inspectEntries } from './analyze.mjs'
import { compileExclusions } from './ignore.mjs'

export class SafeError extends Error {
  constructor(message,status=400){ super(message); this.status = status }
}
const norm = p => process.platform==='win32' ? p.toLowerCase() : p
function within(base,child) {
  const rel=path.relative(base,child)
  return rel==='' || (rel!=='..' && !rel.startsWith('..'+path.sep) && !path.isAbsolute(rel))
}
// 对输入目录和存档目录使用同一种路径表示，消除 Windows 短文件名和目录联接的差异。
// 首次保存之前存档目录可能不存在，此时解析最近的已有父目录，再接回缺失部分。
async function storagePath(home) {
  if (!home) return null
  let dir=path.resolve(home)
  const missing=[]
  for (;;) {
    try {return path.join(await realpath(dir), ...missing)}
    catch (e) {
      const parent=path.dirname(dir)
      if (e.code!=='ENOENT' || parent===dir)
        throw new SafeError('无法确认应用数据目录的位置，请检查存储目录和权限。')
      missing.unshift(path.basename(dir))
      dir=parent
    }
  }
}
async function resolveSelection(raw, dataHome) {
  if (typeof raw!=='string' || !raw.trim() || raw.length>2048 || /[\x00-\x1f]/.test(raw))
    throw new SafeError('请选择一个本地项目文件夹。')
  const value = raw.trim().replace(/^"(.*)"$/,'$1')
  if (!path.isAbsolute(value) || /^[\\/]{2}/.test(value) || process.platform==='win32' && !/^[a-z]:[\\/]/i.test(value))
    throw new SafeError('请填写本地文件夹的完整路径，暂不支持网络共享。')
  let target
  try {
    target = await realpath(value)
    if (!(await stat(target)).isDirectory()) throw Error()
  } catch { throw new SafeError('找不到该文件夹或没有读取权限，请检查路径。') }
  const home = await storagePath(dataHome)
  const root = path.parse(target).root
  const folders = [root,homedir(),...(process.platform==='win32' ?
    [process.env.WINDIR,process.env.ProgramData,process.env.LOCALAPPDATA,process.env.APPDATA,process.env.ProgramFiles] :
    ['/etc','/var','/proc','/sys','/dev','/usr','/home','/Users'])]
  if (folders.filter(Boolean).some(x=>norm(target)===norm(x)) || /^[\\/]{2}/.test(target) ||
      target.split(/[\\/]/).some(part=>/^\.(?:git|ssh|aws|gnupg|codex|kube|azure|config)$/i.test(part)) ||
      home && within(home,target))
    throw new SafeError('请选择具体的项目子目录。不能选择整个磁盘、个人主目录或应用数据目录。')
  return {root:target,home}
}
export async function folder(raw, dataHome) {
  return (await resolveSelection(raw,dataHome)).root
}
export async function scan(raw, { dataHome, skipGit=false, exclusions='', preview=false }={}) {
  if(typeof exclusions!=='string'||exclusions.length>3000)throw new SafeError('请检查排除规则，最长 3000 字。')
  let filter
  try {filter=compileExclusions(exclusions)}
  catch(e){throw new SafeError(e.message)}
  const {root,home} = await resolveSelection(raw,dataHome)
  const containsHome=home && within(root,home)
  const isStoredFile=file=>containsHome && within(home,path.join(root,file))
  const skipPath=file=>filter.matches(file) || isStoredFile(file)
  const {git,allowed} = skipGit ? {git:null} : await repository(root,skipPath,preview)
  const report=newReport(), entries=[], queue=[['',0]]
  let visited=0
  walk: for (let index=0; index<queue.length; index++) {
    const [dir,depth]=queue[index]
    let content
    try {
      const abs = path.join(root,dir)
      if (!within(root,await realpath(abs))) {report.skipped++;continue}
      content = await readdir(abs,{withFileTypes:true})
    } catch {
      if (!dir) throw new SafeError('无法列出目录，请确认已获得读取权限。')
      report.errors++; continue
    }
    content.sort((a,b)=>importance(a.name)-importance(b.name)||a.name.localeCompare(b.name))
    for (const item of content) {
      const file=dir ? dir+'/'+item.name : item.name
      if (++visited>LIMITS.entries || entries.length>=LIMITS.files) { report.limited=true; break walk }
      if (excluded(file) || item.isSymbolicLink()) {report.skipped++;continue}
      if (filter.matches(file)) {report.skipped++;report.customSkipped++;continue}
      if (isStoredFile(file)) {report.skipped++; continue}
      const abs=path.join(root,file)
      if (item.isDirectory()) {
        if (depth>=LIMITS.depth) { report.limited=true; continue }
        queue.push([file,depth+1])
      } else if (item.isFile()) {
        if (allowed && !allowed.has(file)) {report.skipped++;continue}
        try {
          const f=await lstat(abs)
          if (!f.isFile() || f.nlink>1) {report.skipped++;continue}
          entries.push({path:file, size:f.size, time:Math.max(0,Math.round(f.mtimeMs)), dev:f.dev, ino:f.ino})
        } catch { report.errors++ }
      }
    }
  }
  if(preview)return {root,name:path.basename(root),inspection:inspectEntries(entries,report,git)}
  async function readBytes(f) {
    const abs=path.join(root,f.path)
    if (!within(root,await realpath(abs))) throw Error()
    const handle=await open(abs, 'r')
    try {
      const st=await handle.stat()
      if (!st.isFile() || st.size>LIMITS.fileBytes || st.ino!==f.ino || st.dev!==f.dev || st.nlink>1) throw Error()
      const buf=Buffer.alloc(st.size)
      const {bytesRead}=await handle.read(buf,0,st.size,0)
      return buf.subarray(0,bytesRead)
    } finally { await handle.close() }
  }
  const snapshot=await analyze(entries,readBytes,report,git)
  return {root, name:path.basename(root),snapshot}
}
