import test from 'node:test'
import assert from 'node:assert/strict'
import { makeBook, makeMilestone, milestoneLimit, milestoneDiff, milestoneReport, applySnapshot, compose, defaultSections } from '../core/model.mjs'
import { checkBook } from '../core/validate.mjs'
import { example } from '../public/demo.mjs'

function setup(){
  const project=example()
  const first=makeMilestone(project,'待验收的初稿')
  project.milestones.unshift(first)
  const book={...makeBook(),projects:[project]}
  return {first,project,book}
}
test('命名快照与滚动扫描独立，不保留源码、提交、线索或本机目录',()=>{
  const {first,project,book}=setup()
  assert.deepEqual(Object.keys(first.files[0]).sort(),['path','size','time'])
  for(const key of ['signals','root','about','commits','changes'])assert.equal(Object.hasOwn(first,key),false)
  assert.equal(milestoneDiff(project,first).total,0)
  const n=first.files[0].size
  for(let i=1;i<=25;i++){
    const next=structuredClone(project.snapshot)
    next.files[0].size++
    next.scannedAt+=1000
    applySnapshot(project,next)
  }
  assert.equal(first.files[0].size,n)
  assert.equal(project.scans.length,20)
  const d=milestoneDiff(project,first)
  assert.deepEqual(d.counts,{modified:1,added:0,deleted:0})
  assert.equal(d.changes[0].oldSize,n)
  assert.equal(d.changes[0].size,n+25)
  assert.deepEqual(checkBook(JSON.parse(JSON.stringify(book))),book)
})
test('对比只用两个快照都允许的路径，排除规则收紧或放宽不产生误报',()=>{
  const {first,project}=setup()
  first.exclusions='旧排除'
  first.files.push({path:'新排除/秘密.txt',time:10,size:99})
  project.exclusions='新排除'
  project.snapshot.files.push({path:'旧排除/秘密.txt',time:10,size:99})
  project.snapshot.files.push({path:'正常/说明.txt',time:10,size:99})
  const diff=milestoneDiff(project,first)
  assert.equal(diff.scopeChanged,true)
  assert.deepEqual(diff.counts,{modified:0,added:1,deleted:0})
  const text=milestoneReport(project,first)
  assert.match(text,/两次的读取范围设置不同/)
  assert.match(text,/正常\/说明/)
  assert.doesNotMatch(text,/秘密/)
})
test('命名快照与 Git 改动二选一，生成交接稿遵从勾选项',()=>{
  const {first,project}=setup()
  project.snapshot.files[0].size+=20
  project.snapshot.files.pop()
  project.snapshot.report.errors=1
  const flags={...defaultSections,baseline:first.id}
  const text=compose(project,'resume',flags)
  assert.match(text,/对比命名快照/)
  assert.match(text,/修改 1，未再发现 1/)
  assert.match(text,/范围可能不一致/)
  assert.doesNotMatch(text,/工作区改动（最多/)
  assert.doesNotMatch(compose(project,'resume',{...flags,changes:false}),/命名快照|待验收的初稿/)
  assert.match(compose(project),/工作区改动（最多/)
})
test('命名、重复、数量上限与非法备份路径检查',()=>{
  const {first,project,book}=setup()
  assert.throws(()=>makeMilestone(project,'  '),/1 到 60/)
  assert.throws(()=>makeMilestone(project,first.name),/同名/)
  assert.throws(()=>makeMilestone({...project,snapshot:null},'检查'),/先读取/)
  for(let i=1;i<milestoneLimit;i++)project.milestones.push(makeMilestone(project,'第 '+i+' 版'))
  assert.throws(()=>makeMilestone(project,'超额'),/最多保留/)
  first.files[0].path='../试图越界'
  assert.throws(()=>checkBook(book),/不允许/)
  delete project.milestones
  assert.deepEqual(checkBook(book).projects[0].milestones,[])
})
test('大于 350 处变化的命名对比可完整导出，支持零字节文件',()=>{
  const {first,project}=setup()
  for(let i=0;i<401;i++)project.snapshot.files.push({path:'src/file'+i+'.js',time:20,size:0})
  const d=milestoneDiff(project,first)
  assert.equal(d.changes.length,401)
  assert.equal(d.counts.added,401)
  assert.match(milestoneReport(project,first),/file400.js · 0 B/)
})
