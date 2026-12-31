import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { checkBook } from '../core/validate.mjs'
import { milestoneDiff, signalsFor } from '../core/model.mjs'
import { related } from '../core/handoff.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const text = async name => (await readFile(path.join(root, name), 'utf8')).replace(/\r\n/g,'\n')
const files = (await text('tools/release-files.txt')).split('\n').filter(x => x && !x.startsWith('#'))
const pkg = JSON.parse(await text('package.json'))

test('公开示例不带本机目录且能复现第三轮关联与命名快照', async () => {
  const book=checkBook(JSON.parse(await text('examples/接续开发档案.json')))
  assert.equal(book.projects.length,1)
  const [p]=book.projects
  assert.equal(p.mode,'portable')
  assert.equal(p.root,'')
  assert.equal(p.handoffs.length,4)
  const replies=related(p,'brief-receipt')
  assert.equal(replies.notes.length,3)
  assert.equal(replies.tasks.filter(t=>t.doneAt).length,3)
  assert.equal(milestoneDiff(p,p.milestones[0]).total,27)
  assert.equal(signalsFor(p).length,2)
})

test('发布清单内路径唯一，包含应用源码与测试，排除个人数据与依赖目录', async () => {
  assert.equal(new Set(files.map(f=>f.toLowerCase())).size,files.length)
  for (const file of files) {
    assert.equal(path.posix.normalize(file),file)
    assert.doesNotMatch(file,/(?:^|\/)(?:\.\.|\.git|\.env|node_modules|backups|dist|projects\.json)(?:\/|$)|^\/|[\\:]/)
    assert.ok((await readFile(path.join(root,file))).length,file)
  }
  for(const dir of ['core','public','tests','tools']){
    for(const name of await readdir(path.join(root,dir))) {
      if(/\.(?:mjs|html|css)$/.test(name))assert.ok(files.includes(dir+'/'+name),name)
    }
  }
})

test('项目版本、许可证、变更记录、发行说明与开发依赖锁文件一致',async ()=>{
  const lock=JSON.parse(await text('package-lock.json')).packages['']
  assert.equal(pkg.version,lock.version)
  assert.equal(pkg.license,'MIT')
  assert.equal(pkg.license,lock.license)
  assert.equal(pkg.private,true)
  assert.deepEqual(pkg.devDependencies,lock.devDependencies)
  const notes=await text('docs/releases/v'+pkg.version+'.md')
  assert.ok((await text('CHANGELOG.md')).includes('## '+pkg.version+' — '))
  for(const ext of ['html','zip'])assert.ok(notes.includes('RelayDesk-v'+pkg.version+'.'+ext))
})

test('单文件构建附带完整 MIT 声明、禁止联网且无需外部脚本或样式',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'relaydesk-bundle-'))
  t.after(async()=>{
    if(path.dirname(dir)===path.resolve(tmpdir())&&path.basename(dir).startsWith('relaydesk-bundle-')){
      await rm(dir,{recursive:true,force:true,maxRetries:3})
    }
  })
  const file=path.join(dir,'standalone.html')
  execFileSync(process.execPath,[path.join(root,'tools','build.mjs'),file],{windowsHide:true})
  const html=await readFile(file,'utf8')
  assert.ok(html.includes((await text('LICENSE')).trim()))
  assert.ok(html.includes("connect-src 'none'"))
  assert.ok(html.includes('<meta name="relay" content="standalone">'))
  assert.doesNotMatch(html,/<script[^>]*\bsrc=|<link[^>]*\brel="stylesheet"/i)
})

test('发行包内的 Markdown 本地链接与图片均能按相对路径找到',async ()=>{
  const local=new Set(files)
  for(const name of files.filter(f=>f.endsWith('.md'))){
    const body=(await text(name)).replace(/```[\s\S]*?```/g,'')
    for(const m of body.matchAll(/!?\[[^\]\n]*\]\(([^)\n]+)\)/g)){
      const link=m[1].split('#')[0]
      if(!link||/^https?:\/\//.test(link))continue
      const dest=path.posix.normalize(path.posix.join(path.posix.dirname(name),decodeURIComponent(link)))
      assert.ok(local.has(dest),name+' → '+dest)
    }
  }
})
