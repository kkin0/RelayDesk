// Windows 启动器的 --check 入口。仅使用临时目录和本机随机端口，不接触已有存档。
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createRelay } from '../server.mjs'
import { makeBook, makeProject } from '../core/model.mjs'

const dir=await mkdtemp(path.join(tmpdir(),'relaydesk-check-'))
const app=createRelay({home:dir})
try {
  await new Promise((resolve,reject)=>app.once('error',reject).listen(0,'127.0.0.1',resolve))
  const address='http://127.0.0.1:'+app.address().port
  const health=await (await fetch(address+'/health')).json()
  assert.equal(health.app,'RelayDesk')
  const html=await (await fetch(address+'/')).text()
  const session=html.match(/name="relay" content="([^"]+)"/)?.[1]
  assert.ok(session&&session!=='standalone')
  let modules=0
  const ready=new Set()
  async function verify(url){
    if(ready.has(url))return
    ready.add(url)
    const res=await fetch(url)
    assert.equal(res.status,200,'Missing asset '+url)
    if(url.endsWith('.mjs'))modules++
    const text=await res.text()
    for(const match of text.matchAll(/^import\s+\{[^}]+\}\s+from\s+['"]([^'"]+)['"]/gm))
      await verify(new URL(match[1],url).href)
  }
  for(const m of html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g))await verify(new URL(m[1],address).href)
  assert.ok(modules>=10)
  const api=async(name,book={})=>{
    const res=await fetch(address+'/api/'+name,{method:'POST',body:JSON.stringify(book),headers:{
      'Origin':address,'Content-Type':'application/json','X-Relay-Session':session
    }})
    assert.equal(res.status,200,'API '+name)
    return res.json()
  }
  const demo={...makeBook(),projects:[makeProject({name:'中文项目 · self-check'})]}
  assert.equal((await api('save',demo)).revision,1)
  assert.equal((await api('load')).book.projects[0].name,demo.projects[0].name)
  assert.equal(JSON.parse(await readFile(path.join(dir,'projects.json'),'utf8')).revision,1)
  console.log('RelayDesk OK | Node '+process.version+' | local server, '+modules+' modules, UTF-8 and temporary storage verified.')
  try {
    console.log(execFileSync('git',['--version'],{encoding:'utf8',windowsHide:true,timeout:5000}).trim())
  } catch {console.log('Git unavailable. Folder scanning and manual projects are supported.')}
} finally {
  if(app.listening)await new Promise(resolve=>app.close(resolve))
  if(path.dirname(dir)===path.resolve(tmpdir()) && path.basename(dir).startsWith('relaydesk-check-')){
    await rm(dir,{recursive:true,force:true,maxRetries:3})
  }
}
