import http from 'node:http'
import { homedir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join, resolve } from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { storeAt } from './core/store.mjs'
import { scan, SafeError } from './core/scan.mjs'
import { MAX_BOOK } from './core/validate.mjs'
import { VERSION } from './core/model.mjs'

const DIR=fileURLToPath(new URL('.',import.meta.url))
export const defaultHome=resolve(process.env.RELAY_HOME || join(process.env.LOCALAPPDATA || join(homedir(),'.local','share'),'RelayDesk'))
const HOST='127.0.0.1', PORT=48635
const allowed=new Set(['/','/index.html','/app.css','/app.mjs','/ui.mjs','/art.mjs','/landscape.mjs','/demo.mjs','/bridge.mjs',
  '/core/model.mjs','/core/scope.mjs','/core/analyze.mjs','/core/signals.mjs','/core/validate.mjs','/core/review.mjs','/core/receipt.mjs',
  '/core/handoff.mjs','/core/ignore.mjs','/core/backup.mjs','/weekly.mjs','/features.css'])
const mime=path=>path.endsWith('.mjs')?'text/javascript':path.endsWith('.css')?'text/css':'text/html'
async function parse(req) {
  const chunks=[]
  let length=0
  for await(const c of req){
    length+=c.length
    if(length>MAX_BOOK)throw new SafeError('请求超过 36 MB。',413)
    chunks.push(c)
  }
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}')}
  catch{throw new SafeError('请求应为 JSON。')}
}
async function pickDirectory(){
  if(process.platform!=='win32')throw new SafeError('请直接粘贴目录的完整路径。')
  // 固定的本机目录选择器，不接受网页输入，文件路径仅作为结果读出。
  const picker = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'Add-Type -AssemblyName System.Windows.Forms',
    '$owner = New-Object System.Windows.Forms.Form',
    '$owner.TopMost = $true', '$owner.ShowInTaskbar = $false', '$owner.Opacity=0', '$owner.Show()',
    '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
    '$dialog.ShowNewFolderButton = $false',
    '$dialog.Description = "RelayDesk - Select a project folder"',
    'if($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK){[Console]::Write($dialog.SelectedPath)}',
    '$dialog.Dispose()', '$owner.Dispose()'
  ].join('\n')
  try {
    const exe=join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
    const {stdout}=await promisify(execFile)(exe,['-STA','-NoLogo','-NoProfile','-NonInteractive','-Command',picker],
      {windowsHide:true,timeout:180000,maxBuffer:16384})
    return {root:stdout.replace(/^\uFEFF/,'').trim()}
  } catch {throw new SafeError('选择器未能打开或已超时，请直接粘贴文件夹路径。')}
}
export function createRelay({home=defaultHome}={}) {
  const db=storeAt(home), token=randomUUID()
  let picking=false, scanning=false
  const server=http.createServer(async (req,res)=>{
    const host=HOST+':'+server.address().port
    const send=(status,value,contentType='application/json')=>{
      res.writeHead(status,{'Content-Type':contentType+'; charset=utf-8','Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
        'Cross-Origin-Resource-Policy':'same-origin'})
      res.end(contentType==='application/json'?JSON.stringify(value):value)
    }
    try {
      if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host) ||
         req.headers['sec-fetch-site']==='cross-site') throw new SafeError('只允许从本机工作台访问。',403)
      const route=req.url
      if(req.method==='GET'&&route==='/health')return send(200,{app:'RelayDesk',version:VERSION})
      if(req.method==='GET'&&allowed.has(route)){
        const local=route==='/'?'/index.html':route
        const file=local.startsWith('/core/')?join(DIR,local):join(DIR,'public',local)
        let text=await readFile(file,'utf8')
        if(local==='/index.html')text=text.replace('content="standalone"','content="'+token+'"')
        return send(200,text,mime(local))
      }
      if(!route.startsWith('/api/'))throw new SafeError('页面不存在。',404)
      if(req.method!=='POST'||req.headers['x-relay-session']!==token||
        req.headers['content-type']?.split(';')[0]!=='application/json')throw new SafeError('工作台连接已失效，请刷新页面。',403)
      const data=await parse(req)
      if(route==='/api/load')return send(200,{book:await db.load(),home,canPick:process.platform==='win32'})
      if(route==='/api/save')return send(200,await db.save(data))
      if(route==='/api/backups')return send(200,{names:await db.names()})
      if(route==='/api/backup')return send(200,await db.fromBackup(data.name))
      if(route==='/api/pick'){
        if(picking)throw new SafeError('另一个选择框已打开。')
        picking=true
        try {return send(200,await pickDirectory())} finally {picking=false}
      }
      if(route==='/api/scan'){
        if(scanning)throw new SafeError('已有项目正在读取，请稍后再试。',429)
        scanning=true
        try {return send(200,await scan(data.root,{dataHome:home,skipGit:data.skipGit===true,exclusions:data.exclusions,preview:data.preview===true}))}
        finally{scanning=false}
      }
      throw new SafeError('请求不存在。',404)
    } catch(e) {
      if(e instanceof SafeError)return send(e.status,{error:e.message})
      const message=['ENOSPC','EACCES','EPERM','EROFS'].includes(e.code)?
        '无法写入本地数据，请检查权限和磁盘可用空间。':'处理失败，请重试或检查本机目录。'
      return send(500,{error:message})
    }
  })
  return server
}
function browse(url) {
  const [exe,args]=process.platform==='win32' ? ['rundll32.exe',['url.dll,FileProtocolHandler',url]] :
    process.platform==='darwin'?['open',[url]]:['xdg-open',[url]]
  const child=spawn(exe,args,{detached:true,stdio:'ignore',windowsHide:true,shell:false})
  child.on('error',()=>console.log('请在浏览器打开 '+url))
  child.unref()
}
async function main(){
  const server=createRelay()
  const port=Number(process.env.RELAY_PORT||PORT)
  if (!Number.isInteger(port)||port<1024||port>65535)throw Error('RELAY_PORT 需要介于 1024 到 65535。')
  const url='http://'+HOST+':'+port+'/'
  const open=process.argv.includes('--open')
  server.on('error',async e=>{
    if(e.code==='EADDRINUSE'){
      try {
        const info=await (await fetch(url+'health',{redirect:'error',signal:AbortSignal.timeout(1200)})).json()
        if(info.app==='RelayDesk' && info.version===VERSION) {
          console.log('接续已经启动。'+url)
          if(open)browse(url)
          return
        }
        if(info.app==='RelayDesk'){
          console.error('已有其他版本的接续正在运行。请先备份并关闭旧版服务，再打开当前版本。')
          process.exitCode=1
          return
        }
      }catch{}
      console.error('端口 '+port+' 已被其他应用占用。可通过 RELAY_PORT 另选本地端口。')
    } else console.error('无法启动本地服务。'+e.code)
    process.exitCode=1
  })
  server.listen(port,HOST,()=>{
    console.log('\n  接续  RelayDesk\n\n  工作台地址  '+url+'\n  数据目录    '+defaultHome+'\n\n  使用期间请保留此窗口。关闭窗口或按 Ctrl+C 可停止服务。\n')
    if(open)browse(url)
  })
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main()
