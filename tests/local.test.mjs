import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, lstat, readdir, rm, rename, realpath, symlink } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { scan, folder } from '../core/scan.mjs'
import { parseLog,parseStatus } from '../core/history.mjs'
import { storeAt } from '../core/store.mjs'
import { makeProject,makeBook,applySnapshot,compose,task,note,dayKey } from '../core/model.mjs'
import { checkBook } from '../core/validate.mjs'
import { cleanText,excluded,redact } from '../core/scope.mjs'
import { createRelay } from '../server.mjs'
import { compileExclusions } from '../core/ignore.mjs'

async function sandbox(t) {
  const parent=path.resolve(tmpdir())
  const root=await mkdtemp(path.join(parent,'relaydesk-test-'))
  t.after(async()=>{
    if(path.dirname(root)===parent && path.basename(root).startsWith('relaydesk-test-'))await rm(root,{recursive:true,force:true,maxRetries:3})
  })
  return root
}
async function put(dir,name,text) {
  const abs=path.join(dir,name)
  await mkdir(path.dirname(abs),{recursive:true})
  await writeFile(abs,text)
}
function runGit(dir,...args) {
  return execFileSync('git',['-C',dir,'-c','user.name=Relay Tester','-c','user.email=relay@example.invalid',
    '-c','commit.gpgsign=false','-c','core.autocrlf=false','-c','core.hooksPath=','-c','core.excludesfile=',...args],
    {windowsHide:true,encoding:'utf8',env:{...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null'}})
}
test('真实仓库读取分支、中文路径、暂存、删除和未跟踪，仓库索引未变化',async t=>{
  try{execFileSync('git',['--version'],{windowsHide:true})}catch{return t.skip('需要本机 Git')}
  const d=await sandbox(t)
  runGit(d,'init','-b','main')
  await put(d,'README.md','# 旅途\n\n离线整理旧文件。\n- [ ] 复查路线\n')
  await put(d,'src/入口.ts','// TODO: 补齐回归测试\n')
  await put(d,'旧 函数.ts','const old = 1\n')
  await put(d,'.gitignore','temp-notes.md\n')
  runGit(d,'add','--all')
  runGit(d,'commit','-m','加入第一条路线')
  runGit(d,'switch','-q','-c','work/stage')
  await put(d,'src/入口.ts','// FIXME：修复坐标\n')
  runGit(d,'add','src/入口.ts')
  await rename(path.join(d,'旧 函数.ts'),path.join(d,'新 函数.ts'))
  await put(d,'temp-notes.md','- [ ] 不应收集')
  await put(d,'.env','DUMMY_KEY=ignore')
  await put(d,'新记录.md','- [ ] 周末出发')
  const idx=path.join(d,'.git','index')
  const before=await readFile(idx)
  const beforeTime=(await lstat(idx)).mtimeMs
  const result=await scan(d)
  const {git:g,signals,files}=result.snapshot
  assert.equal(g.available,true,g.warning)
  assert.equal(g.branch,'work/stage')
  assert.equal(g.commits[0]?.title,'加入第一条路线')
  assert.equal(g.changes.find(f=>f.path==='src/入口.ts')?.staged,true)
  assert.equal(g.changes.find(f=>f.path==='旧 函数.ts')?.status,'deleted')
  assert.equal(g.changes.find(f=>f.path==='新记录.md')?.status,'untracked')
  assert.equal(g.total,4)
  assert.equal(files.some(f=>f.path==='temp-notes.md'),false)
  assert.equal(signals.length,3)
  assert.deepEqual(await readFile(idx),before)
  assert.equal((await lstat(idx)).mtimeMs,beforeTime)
  assert.equal((await readFile(path.join(d,'src/入口.ts'),'utf8')),'// FIXME：修复坐标\n')
  assert.deepEqual(checkBook({...makeBook(),projects:[makeProject({...result,mode:'local'})]}).projects[0].snapshot.git,g)
})
test('文件夹模式支持中文线索和前后对比，省略隐私、二进制和过大正文',async t=>{
  const d=await sandbox(t)
  await put(d,'README.md','# 论文\n\n野外记录。\n- [ ] 备份照片\n- [x] 已经办妥')
  await put(d,'src/观测.py','# TODO：检查数据\r\n# FIXME：测试密码=hello123')
  for(const name of ['.env','.private/key.txt','.ssh/id_ed25519','credentials.json','api-key.txt','secret.txt','node_modules/a.md','dist/hello.js','token.py','keys/a.md','src/test.pem'])await put(d,name,'// TODO: 不应进入\n')
  await put(d,'a.txt',new Uint8Array([0,32,32,32]))
  await put(d,'large.md','- [ ] 不读\n'+'a'.repeat(262144))
  const first=await scan(d)
  assert.equal(first.snapshot.count,4)
  assert.equal(first.snapshot.signals.length,3)
  assert.equal(first.snapshot.about.summary,'野外记录。')
  assert.doesNotMatch(JSON.stringify(first),/hello123|不应进入|不读/)
  const p=makeProject({...first,mode:'local'})
  await put(d,'src/观测.py','# TODO：检查数据和报告')
  await rename(path.join(d,'a.txt'),path.join(d,'b.txt'))
  const second=await scan(d)
  const delta=applySnapshot(p,second.snapshot)
  assert.deepEqual(delta.counts,{modified:1,added:1,deleted:1})
  assert.equal(applySnapshot(p,second.snapshot).total,0)
  assert.equal(p.scans.length,1)
  assert.equal(checkBook({...makeBook(),projects:[p]}).projects[0].scans.length,1)
})
test('仅预览路径和类型，不生成正文摘要、Git 提交、命令或线索',async t=>{
  const d=await sandbox(t)
  await put(d,'README.md','# 不应读取标题\n\n不要分析正文\n- [ ] 任务不能出现')
  await put(d,'个人/记录.md','- [ ] 已排除')
  await put(d,'src/算法.ts','// TODO: 不在此时分析')
  await put(d,'photo.jpg','image')
  const r=await scan(d,{preview:true,skipGit:true,exclusions:'个人'})
  assert.equal(r.snapshot,undefined)
  assert.equal(r.inspection.report.textBytes,0)
  assert.equal(r.inspection.report.sampled,0)
  assert.equal(r.inspection.report.customSkipped,1)
  assert.equal(r.inspection.readable,2)
  assert.equal(r.inspection.count,3)
  assert.equal(r.inspection.paths.find(f=>f.path==='photo.jpg').eligible,false)
  assert.equal(r.inspection.groups.reduce((n,g)=>n+g.readable,0),2)
  assert.doesNotMatch(JSON.stringify(r),/标题|分析正文|任务不能出现|不在此时|记录.md/)
})
test('Git 清单预览遵守忽略规则，不获取提交标题和分支',async t=>{
  try{execFileSync('git',['--version'],{windowsHide:true})}catch{return t.skip('需要本机 Git')}
  const d=await sandbox(t)
  runGit(d,'init','-b','preview-branch')
  await put(d,'README.md','一个需要保密的名称')
  await put(d,'.gitignore','预览不应列出.md\n')
  runGit(d,'add','--all');runGit(d,'commit','-m','不应返回的标题')
  await put(d,'预览不应列出.md','没有进入索引')
  const r=await scan(d,{preview:true})
  assert.equal(r.inspection.git,true)
  assert.equal(r.inspection.count,1)
  assert.deepEqual(r.inspection.paths,[{path:'README.md',eligible:true}])
  assert.doesNotMatch(JSON.stringify(r),/不应|保密|preview-branch/)
})
test('读取正文前应用规则，摘要、文件、语言、线索和导出均遵守范围', async t=>{
  const dir=await sandbox(t)
  const exclusions='私人资料\n*.csv\ndocs/**/draft?.md\n/README.md\n/package.json'
  await put(dir,'README.md','# 不公开的说明\n\n内部资料绝不外发')
  await put(dir,'package.json',JSON.stringify({description:'内部资料',scripts:{dev:'echo 内部资料'}}))
  await put(dir,'项目/私人资料/薪资.md','- [ ] 内部资料')
  await put(dir,'docs/a/draft7.md','- [ ] 内部资料')
  await put(dir,'docs/报告.CSV','内部资料')
  await put(dir,'docs/概要.md','- [ ] 公开记录')
  const r=await scan(dir,{exclusions})
  const q=r.snapshot
  assert.equal(q.report.customSkipped,5)
  assert.equal(q.report.sampled,1)
  assert.equal(q.report.textBytes,Buffer.byteLength('- [ ] 公开记录'))
  assert.equal(q.count,1)
  assert.equal(q.languages.length,1)
  assert.deepEqual(q.about.commands,[])
  assert.deepEqual(q.signals.map(s=>s.text),['公开记录'])
  const p=makeProject({...r,mode:'local',exclusions})
  const book=checkBook({...makeBook(),projects:[p]})
  assert.equal(book.projects[0].exclusions,exclusions)
  assert.doesNotMatch(JSON.stringify(book)+compose(p),/薪资|内部资料|不公开的说明|报告.CSV|draft7/)
})
test('排除后不把旧文件误记为删除，保留用户的旧记录，交接稿隐藏旧路径',async t=>{
  const dir=await sandbox(t)
  await put(dir,'公开.md','- [ ] 归档')
  const p=makeProject({...await scan(dir),mode:'local'})
  await put(dir,'个人笔记/随笔.md','- [ ] 校对文件')
  applySnapshot(p,(await scan(dir)).snapshot)
  p.notes.unshift(note('这段日志继续保留'))
  p.tasks.unshift(task('用户改过的内容',{source:p.snapshot.signals.find(s=>s.path.includes('随笔'))}))
  assert.match(compose(p),/随笔/)
  p.exclusions='个人笔记'
  const next=await scan(dir,{exclusions:p.exclusions})
  const delta=applySnapshot(p,next.snapshot,compileExclusions(p.exclusions).matches)
  assert.equal(delta.total,0)
  assert.equal(p.scans.length,1)
  assert.equal(p.scans[0].changes[0].path,'个人笔记/随笔.md')
  assert.equal(p.snapshot.count,1)
  assert.match(compose(p),/用户改过的内容/)
  assert.match(compose(p),/这段日志继续保留/)
  assert.doesNotMatch(compose(p),/个人笔记|随笔/)
})
test('扫描与导入同时拒绝无效规则，旧备份默认为无规则',async t=>{
  const dir=await sandbox(t)
  await assert.rejects(scan(dir,{exclusions:'有效\n../错误'}),/第 2 行/)
  await assert.rejects(scan(dir,{exclusions:['abc']}),/排除规则/)
  const project=makeProject({...await scan(dir),mode:'local',exclusions:'!ignore'})
  const book={...makeBook(),projects:[project]}
  assert.throws(()=>checkBook(book),/反选/)
  delete project.exclusions
  delete project.snapshot.report.customSkipped
  const upgraded=checkBook(book).projects[0]
  assert.equal(upgraded.exclusions,'')
  assert.equal(upgraded.snapshot.report.customSkipped,0)
})
test('Git 排除不保留改名来源、已暂存和未跟踪的私密路径',async t=>{
  try{execFileSync('git',['--version'],{windowsHide:true})}catch{return t.skip('需要本机 Git')}
  const dir=await sandbox(t)
  runGit(dir,'init','-b','main')
  await put(dir,'私人资料/旧文件.md','公开正文\n')
  await put(dir,'私人资料/草稿.md','- [ ] 稿件一\n')
  await put(dir,'说明.md','拿来试用')
  runGit(dir,'add','--all')
  runGit(dir,'commit','-m','建立本地记录')
  runGit(dir,'mv','私人资料/旧文件.md','已公开.md')
  await put(dir,'私人资料/草稿.md','- [ ] 稿件二\n')
  runGit(dir,'add','私人资料/草稿.md')
  await put(dir,'私人资料/待处理.md','- [ ] 暂时不公开')
  await put(dir,'存档.csv','数据')
  const before=await scan(dir)
  assert.equal(before.snapshot.git.total,4)
  assert.ok(before.snapshot.git.changes.find(c=>c.path==='已公开.md').previous)
  const {snapshot}=await scan(dir,{exclusions:'私人资料\n*.CSV'})
  assert.equal(snapshot.git.total,1)
  assert.equal(snapshot.git.changes[0].path,'已公开.md')
  assert.equal(snapshot.git.changes[0].previous,undefined)
  assert.equal(snapshot.git.commits[0].title,'建立本地记录')
  assert.doesNotMatch(JSON.stringify(snapshot),/私人资料|旧文件|存档|待处理|稿件/)
})
test('访问边界拒绝盘符根目录、共享地址和当前数据目录',async t=>{
  const d=await sandbox(t)
  for(const str of ['','../hello',path.parse(d).root,'//127.0.0.1/missing','\\\\server\\share',d])
    await assert.rejects(folder(str,d), '应拒绝的目录类型：'+(str===d?'当前数据目录':str))
  assert.equal(excluded('中文/样例.ts'),false)
  for(const name of ['.env','.git/file','../x','/tmp/f','C:\\demo','leaf/credentials.json','logs/x','~/keys','a/secret.ts'])
    assert.equal(excluded(name),true,name)
})
// Windows 使用无需管理员权限的目录联接，在没有启用 8.3 短名的机器上也能模拟路径别名。
async function aliasedStore(t) {
  const dir=await sandbox(t)
  const root=path.join(dir,'工作目录')
  const data=path.join(root,'工作台存档')
  const alias=path.join(dir,'入口')
  await put(data,'备份/记录.md','- [ ] 存档中的私人内容')
  await put(root,'工作台存档副本/公开.md','- [ ] 允许读取')
  await symlink(root,alias,process.platform==='win32'?'junction':'dir')
  return {root,data,home:path.join(alias,'工作台存档')}
}
test('应用数据目录及其子目录使用不同路径别名时仍拒绝扫描', async t=>{
  const {root,data,home}=await aliasedStore(t)
  assert.equal(await folder(root,home),await realpath(root))
  for (const candidate of [data,home,path.join(data,'备份'),path.join(home,'备份')]) {
    await assert.rejects(folder(candidate,home),/应用数据目录/)
    await assert.rejects(scan(candidate,{dataHome:home,preview:true}),/应用数据目录/)
  }
  await assert.rejects(folder(home,data),/应用数据目录/)
})
test('预览和正式扫描跳过别名指向的存档，保留同名前缀的邻居，允许首次使用',async t=>{
  const {root,home}=await aliasedStore(t)
  const options={dataHome:home,skipGit:true}
  const preview=await scan(root,{...options,preview:true})
  assert.deepEqual(preview.inspection.paths.map(x=>x.path),['工作台存档副本/公开.md'])
  const {snapshot}=await scan(root,options)
  assert.deepEqual(snapshot.files.map(x=>x.path),['工作台存档副本/公开.md'])
  assert.doesNotMatch(JSON.stringify(snapshot),/私人内容|备份\/记录/)
  const fresh=path.join(home,'尚未创建','数据')
  assert.equal(await folder(root,fresh),await realpath(root))
  await assert.rejects(lstat(fresh),{code:'ENOENT'})
})
test('Git 变化列表也排除路径别名指向的应用存档',async t=>{
  try{execFileSync('git',['--version'],{windowsHide:true})}catch{return t.skip('需要本机 Git')}
  const {root,home}=await aliasedStore(t)
  runGit(root,'init','-b','main')
  const {snapshot}=await scan(root,{dataHome:home})
  assert.equal(snapshot.git.available,true)
  assert.deepEqual(snapshot.git.changes.map(x=>x.path),['工作台存档副本/公开.md'])
  assert.doesNotMatch(JSON.stringify(snapshot),/私人内容|备份\/记录/)
})
test('Git 解析处理改名、冲突、文件名空格和空字节分隔',()=>{
  const a=parseStatus('R  新 名.txt\0旧 名.txt\0UU z.md\0?? .env\0')
  assert.equal(a[0].previous,'旧 名.txt')
  assert.equal(a.length,2);assert.equal(a[1].status,'conflict')
  assert.equal(parseLog('123abcd\x001728000000\x00中 文\0aaaaaaa\x001728001111\x00next\0').length,2)
})
test('截断与脱敏保护代理对，交接稿避免包含默认路径和凭据',()=>{
  assert.equal(cleanText('abc🌲',4),'abc')
  assert.equal(cleanText('abc🌲',5),'abc🌲')
  const p=makeProject({name:'test',root:'C:\\private\\folder',goal:'API_KEY=someExampleCredential'})
  p.tasks.push(task('检查目录 C:\\Users\\test\\project\\src 的配置'))
  p.notes.push(note('记录 token: testPassword123',{next:'先核对第 3 行'}))
  assert.match(compose(p),/先核对第 3 行/)
  assert.doesNotMatch(compose(p),/someExampleCredential|testPassword123|C:\\/)
  assert.doesNotMatch(redact('Bearer not-a-real-key-name'),/not-a-real/)
})
test('文件保存、每日备份、旧窗口冲突、损坏文件保护',async t=>{
  const home=await sandbox(t)
  const store=storeAt(home), value=await store.load()
  const p=makeProject({name:'测试'})
  value.projects.push(p)
  assert.equal((await store.save(value)).revision,1)
  await assert.rejects(store.save(value),/另一个窗口/)
  value.revision=1;p.name='新名字'
  const results=await Promise.allSettled([store.save(value),store.save(value)])
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  const backup='projects-'+dayKey()+'.json'
  assert.deepEqual(await store.names(),[backup])
  assert.equal((await store.fromBackup(backup)).projects[0].name,'测试')
  assert.equal((await store.load()).projects[0].name,'新名字')
  await assert.rejects(store.fromBackup('../projects.json'))
  assert.equal((await readdir(home)).some(n=>n.endsWith('.tmp')),false)
  await put(home,'projects.json','incomplete')
  await assert.rejects(store.save(value),/保护原件/)
  assert.equal(await readFile(path.join(home,'projects.json'),'utf8'),'incomplete')
})
test('本地服务限制来源和会话，目录外文件不在静态资源内',async t=>{
  const home=await sandbox(t),server=createRelay({home})
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const url='http://127.0.0.1:'+server.address().port
  const html=await (await fetch(url)).text()
  const token=html.match(/name="relay" content="([^"]+)"/)?.[1]
  assert.ok(token&&token!=='standalone')
  const opts={method:'POST',body:'{}',headers:{'content-type':'application/json','x-relay-session':token}}
  assert.equal((await fetch(url+'/api/load',opts)).status,200)
  assert.equal((await fetch(url+'/api/load',{...opts,headers:{...opts.headers,origin:'https://example.invalid'}})).status,403)
  assert.equal((await fetch(url+'/api/load',{method:'POST'})).status,403)
  for(const name of ['server.mjs','core/scan.mjs','package.json','projects.json']){
    assert.equal((await fetch(url+'/'+name)).status,404)
  }
})
