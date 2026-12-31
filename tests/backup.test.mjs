import test from 'node:test'
import assert from 'node:assert/strict'
import { makeBook, makeProject, task, note, id } from '../core/model.mjs'
import { checkBook } from '../core/validate.mjs'
import { compareBackup, mergeSelections, exportableBook } from '../core/backup.mjs'
function fixture(){
  const project=makeProject({name:'修复旧记录',mode:'local',root:'C:\\Users\\Demo\\我的笔记'})
  const first={id:id(),createdAt:Date.now(),text:'开发记录',title:'出发',preset:'resume'}
  project.handoffs.push(first)
  project.notes.push(note('完成一项工作',{handoffId:first.id}))
  project.tasks.push(task('检查备份',{handoffId:first.id}),task('待修正'),task('相同项'))
  const book=checkBook({...makeBook(),projects:[project]})
  return {book,backup:structuredClone(project),local:book.projects[0]}
}
test('本机路径默认不导出，跨版导入后再导出也不残留盘符或用户目录',()=>{
  const {book,backup}=fixture()
  const clean=exportableBook(book)
  assert.equal(clean.projects[0].mode,'portable')
  assert.equal(clean.projects[0].root,'')
  assert.equal(exportableBook(book,true).projects[0].root,backup.root)
  const old=structuredClone(book)
  old.projects[0].mode='portable'
  assert.equal(exportableBook(old).projects[0].root,'')
  const copied=mergeSelections(makeBook(),[{project:backup,action:'copy'}],{standalone:true})
  assert.equal(copied.book.projects[0].root,'')
  assert.equal(copied.book.projects[0].mode,'portable')
  assert.doesNotMatch(JSON.stringify(copied.book),/Users|Demo/)
  assert.equal(mergeSelections(makeBook(),[{project:backup,action:'copy'}]).book.projects[0].root,backup.root)
  assert.equal(mergeSelections(book,[{project:backup,action:'copy'}]).book.projects[0].root,'')
  for(const path of ['/home/demo','//net/share','C:/data','..','C:folder','a/b']){
    old.projects[0].root=path
    assert.equal(exportableBook(old).projects[0].root,'')
  }
  old.projects[0].root='文件夹名称'
  assert.equal(exportableBook(old).projects[0].root,'文件夹名称')
})
test('只补回本机缺少的记录，保留当前修改、完整关联和本机新增内容',()=>{
  const {book,backup,local}=fixture()
  local.tasks.shift();local.notes.length=0;local.handoffs.length=0
  local.tasks[0].text='以本机为准'
  local.tasks.push(task('当前新增'))
  local.name='已经改名'
  const delta=compareBackup(book,backup)
  assert.equal(delta.same,1)
  assert.equal(delta.localOnly,1)
  assert.equal(delta.different.length,1)
  assert.equal(delta.missing.length,3)
  const before=JSON.stringify(book)
  const result=mergeSelections(book,[{project:backup,action:'missing'}])
  assert.equal(result.restored,3)
  assert.equal(result.copies,0)
  const after=result.book.projects[0]
  assert.equal(after.name,'已经改名')
  assert.equal(after.root,local.root)
  assert.equal(after.handoffs.length,1)
  assert.equal(after.notes[0].handoffId,after.handoffs[0].id)
  assert.equal(after.tasks.length,4)
  assert.ok(after.tasks.some(t=>t.text==='以本机为准'))
  assert.ok(after.tasks.some(t=>t.text==='当前新增'))
  assert.equal(compareBackup(result.book,backup).missing.length,0)
  assert.equal(JSON.stringify(book),before)
  assert.throws(()=>mergeSelections(result.book,[{project:backup,action:'missing'}]),/没有可以补回/)
})
test('仅同名不匹配，只有唯一来源副本可补回，重复副本不会被任意选中',()=>{
  const {backup}=fixture()
  const unrelated=makeProject({name:backup.name})
  const start={...makeBook(),projects:[unrelated]}
  const one=mergeSelections(start,[{project:backup,action:'copy'}]).book
  const two=mergeSelections(one,[{project:backup,action:'copy'}]).book
  assert.equal(compareBackup(start,backup),null)
  assert.equal(compareBackup(one,backup).current.id,one.projects[0].id)
  assert.equal(compareBackup(two,backup),null)
  assert.notEqual(two.projects[0].name,two.projects[1].name)
  assert.throws(()=>mergeSelections(two,[{project:backup,action:'missing'}]),/目标项目/)
  const invalid=[{project:backup,action:'copy'},{project:backup,action:'copy'}]
  assert.throws(()=>mergeSelections(start,invalid),/只能选择一次/)
})
test('旧格式和对象属性顺序不制造差异，导入错误不会改动现有记录',()=>{
  const {book,backup}=fixture()
  backup.tasks=backup.tasks.map(t=>Object.fromEntries(Object.entries(t).reverse()))
  assert.equal(compareBackup(book,backup).same,5)
  const before=JSON.stringify(book)
  backup.tasks.push(task('坏引用',{handoffId:'missing'}))
  assert.throws(()=>mergeSelections(book,[{project:backup,action:'missing'}]),/不存在的交接稿/)
  assert.equal(before,JSON.stringify(book))
  assert.throws(()=>mergeSelections(book,[]),/至少/)
})
