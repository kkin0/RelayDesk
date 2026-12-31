// 压测长文件名、中文排版、窄屏和两个同时写入的工作台。测试数据独立。
import {createRequire} from 'node:module'
import {existsSync} from 'node:fs'
import {rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
const {chromium}=createRequire(import.meta.url)('playwright')
import {createRelay} from '../server.mjs'
import {mkdtemp,writeFile,mkdir} from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {makeBook,task,makeMilestone} from '../core/model.mjs'
import {example} from '../public/demo.mjs'
import assert from 'node:assert/strict'
const root=await mkdtemp(path.join(tmpdir(),'relaydesk-layout-'))
const store=path.join(root,'cache')
await mkdir(store)
const b=makeBook(),p=example()
p.mode='local'; p.name='一个正在开发的很长的中文笔记项目 🌄 Test long title '.repeat(2);p.id='real'
p.goal='让长期记录在非常宽和非常窄的屏幕里都能够保持可读性。'.repeat(13)
p.root='D:\\Demo\\long path\\'+'路径'.repeat(30)
p.tasks[0].text='Abcd1234'.repeat(31)
p.notes[0].body='连接很长的监测网络处理页需要兼容'.repeat(72)
p.notes[0].next='NextStep1234'.repeat(22)
p.snapshot.git.branch='feature/very-long-branch-title-that-keeps-going'.repeat(2)
p.snapshot.signals[0].text='验证全屏内容显示'.repeat(16)
p.snapshot.files[0].path='src/'+'verylongname'.repeat(12)+'.ts'
p.snapshot.git.changes[0].path=p.snapshot.files[0].path
const mark=makeMilestone(p,'测试对比'.repeat(13))
mark.files[0].size+=100
p.milestones.push(mark)
p.handoffs.push({id:'handover',title:'长标题'.repeat(48),text:'我的工作记录'.repeat(80),createdAt:Date.now()-100000,preset:'resume'})
p.tasks[0].handoffId='handover'
p.notes[0].handoffId='handover'
b.projects=[p,example()];b.demoHidden=true;b.current=p.id;b.revision=1
await writeFile(path.join(store,'projects.json'),JSON.stringify(b))
const server=createRelay({home:store})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const origin='http://127.0.0.1:'+server.address().port
const executablePath=process.env.RELAY_TEST_BROWSER || (process.platform==='win32'?[
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
].find(existsSync):undefined)
let browser
const issues=[]
const errors=[]
try{
browser=await chromium.launch({executablePath,headless:true})
const context=await browser.newContext({locale:'zh-CN'})
const page=await context.newPage()
page.setDefaultTimeout(5000)
page.on('pageerror',e=>errors.push(e.message))
await page.goto(origin)
await page.locator('.hero').waitFor()
let looks=0
async function audit(pageView,size){
  const result=await page.evaluate(()=>{
    const root=document.documentElement
    const modal=document.querySelector('dialog[open]')
    const overflow=Array.from(document.querySelectorAll('.toolbar,.hero,.hero-info,.panel,.card-top,.panel-head,.facts,.editor,.draft-top,.top,.signal,.task-row,.dialog-body,.dialog-bottom,.week-project,.week-stats,.hint-card,.week-detail,.week-switch,.file-row,.card-bottom,.dialog-head,.draft-top,.guide-card,.day-caption,.two,.warning,.quick-row,.page-heading,.mark-row,.backup-check,.import-project,.backup-pair,.linked-head,.linked-row,.inspect-row,.exclusions,.config,.match-handoff')).filter(el=>el.scrollWidth>el.clientWidth+3).map(el=>[el.className,el.scrollWidth-el.clientWidth])
    const progress=document.querySelector('.resume .tag.progress')
    if(progress&&progress.getBoundingClientRect().height<16)overflow.push(['进展标签隐藏',0])
    if(overflow.length||root.scrollWidth>innerWidth+1||modal&&modal.scrollWidth>modal.clientWidth+2)return [root.scrollWidth,innerWidth,overflow.slice(0,4)]
    return null
  })
  if(result)issues.push([pageView,size,result])
  looks++
}
const widths=[320,360,390,460,550,680,751,820,900,910,960,1024,1101,1241,1366,1560]
async function widthsOf(view){
  for(const width of widths){await page.setViewportSize({width,height:Math.min(920,Math.max(580,width*2))});await audit(view,width)}
}
await widthsOf('home')
for(const act of ['manage','compose','receipt','task','note','search']){
  await page.locator('[data-act='+act+']:visible').first().click()
  if(act==='receipt'){
    await page.locator('[data-act=pasteExample]').click()
    await page.locator('button[type=submit]').click()
  }
  await widthsOf(act)
  await page.keyboard.press('Escape')
}
for(const tab of ['files','signals','notes','history']){
  await page.locator('.tabs [data-tab='+tab+']').click()
  await widthsOf(tab)
}
await page.locator('.tabs [data-tab=history]').click()
await page.locator('[data-act=readDraft]').first().click()
await widthsOf('readDraft')
await page.keyboard.press('Escape')
await page.locator('.tabs [data-tab=files]').click()
for(const act of ['viewMark','newMark','attach']){
  await page.locator('[data-act='+act+']:visible').first().click()
  if(act==='attach'){
    const demo=path.join(root,'测试选取文件')
    await mkdir(demo)
    await writeFile(path.join(demo,'long'.repeat(24)+'.md'),'假想场景')
    await page.locator('[name=root]').fill(demo)
    await page.locator('.exclusions summary').click()
    await page.locator('[data-act=inspect]').click()
    await page.locator('.inspect-row').waitFor()
  }
  await widthsOf(act)
  await page.keyboard.press('Escape')
}
await page.locator('nav [data-view=data]').first().click()
const copy=structuredClone(b)
copy.projects[0].tasks.push(task('仅在备份中出现'.repeat(24)))
copy.projects[0].notes[0].body='同一条日志在备份中的另一种内容'
const exportPath=path.join(root,'演练.json')
await writeFile(exportPath,JSON.stringify(copy))
await page.locator('#backupInput').setInputFiles(exportPath)
await page.locator('.backup-check summary').click()
await widthsOf('import')
await page.keyboard.press('Escape')
for(const view of ['all','tasks','notes','history','review','data','guide']){
  await page.locator('nav [data-view='+view+']').click()
  await widthsOf('global-'+view)
}
console.log('layout checks',looks,'issues',issues.length)
console.log('Detailed',JSON.stringify(issues.slice(0,10)))
console.log('Unique',JSON.stringify([...new Set(issues.map(([v,w,[sw,iw,detail]])=>v+':'+detail.map(([n])=>n).join('+')+(sw>iw?' PAGE':'')))]))
if(issues.length){
 await page.setViewportSize({width:issues[0][1],height:740})
 await page.reload()
 await page.waitForSelector('.hero')
 await page.screenshot({path:path.resolve('test-results','layout.png')})
}
assert.deepEqual(errors,[])
for(const [n,url] of [['local',origin],['single',pathToFileURL(path.resolve(process.env.RELAY_TEST_HTML||'dist/接续工作台.html')).href]]){
  const ctx=await browser.newContext()
  const a=await ctx.newPage(),b=await ctx.newPage()
  for(const tab of [a,b]){
    tab.setDefaultTimeout(6000);await tab.goto(url);await tab.locator('.hero').waitFor()
    tab.on('dialog',d=>d.accept())
  }
  await a.locator('[data-act=task]').first().click()
  await a.locator('[name=text]').fill('来自第一个窗口的记录')
  await a.locator('button[type=submit]').click()
  await a.waitForFunction(()=>document.querySelector('#sync').textContent==='已保存在本机')
  await b.locator('[data-act=task]').first().click()
  await b.locator('[name=text]').fill('来自第二个窗口的记录')
  await b.locator('button[type=submit]').click()
  await b.locator('#saveAlert').waitFor({state:'visible'})
  assert.match(await b.locator('#saveAlert').innerText(),/窗口/)
  await a.reload()
  await a.locator('.hero').waitFor()
  assert.match(await a.locator('.task-list').innerText(),/第一个窗口/)
  assert.doesNotMatch(await a.locator('.task-list').innerText(),/第二个窗口/)
  await ctx.close()
  console.log(n,'多窗口冲突保护通过')
}
}finally{
  await browser?.close();server.close()
  if(path.dirname(root)===path.resolve(tmpdir()) && path.basename(root).startsWith('relaydesk-layout-')){
    await rm(root,{recursive:true,force:true,maxRetries:3})
  }
}
if(issues.length)process.exitCode=1
