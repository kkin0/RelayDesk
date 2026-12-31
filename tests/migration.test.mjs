import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { checkBook } from '../core/validate.mjs'
import { VERSION, makeMilestone } from '../core/model.mjs'
import { storeAt } from '../core/store.mjs'
import { mergeSelections } from '../core/backup.mjs'

const original=await readFile(new URL('./fixtures/book-v1.json',import.meta.url),'utf8')
test('早期存档升级可重复且不改变输入，既有字段逐项保留',()=>{
  const legacy=JSON.parse(original)
  const before=structuredClone(legacy)
  const current=checkBook(legacy)
  assert.deepEqual(legacy,before)
  assert.equal(current.version,VERSION)
  assert.equal(VERSION,2)
  assert.deepEqual(checkBook(current),current)
  assert.deepEqual(checkBook(legacy),current)
  const p=current.projects[0]
  assert.equal(p.exclusions,'')
  assert.equal(p.snapshot.report.customSkipped,0)
  assert.deepEqual(p.milestones,[])
  const stripped=structuredClone(current)
  delete stripped.projects[0].exclusions
  delete stripped.projects[0].milestones
  delete stripped.projects[0].snapshot.report.customSkipped
  stripped.version=1
  assert.deepEqual(stripped,legacy)
})
test('首次保存产生新格式，保留旧文件的逐字节副本，旧版本可重新导入',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'relaydesk-migration-'))
  t.after(async()=>{
    if(path.dirname(dir)===path.resolve(tmpdir())&&path.basename(dir).startsWith('relaydesk-migration-'))
      await rm(dir,{recursive:true,force:true,maxRetries:3})
  })
  const file=path.join(dir,'projects.json')
  await writeFile(file,original)
  const storage=storeAt(dir)
  const b=await storage.load(), p=b.projects[0]
  assert.equal(await readFile(file,'utf8'),original)
  p.milestones.push(makeMilestone(p,'第一版里程碑'))
  p.notes[0].handoffId=p.handoffs[0].id
  const saved=await storage.save(b)
  assert.equal(saved.revision,1)
  const names=await storage.names()
  assert.equal(names.length,1)
  assert.equal(await readFile(path.join(dir,'backups',names[0]),'utf8'),original)
  const after=await storage.load()
  assert.equal(after.projects[0].milestones.length,1)
  assert.equal(after.projects[0].notes[0].handoffId,'old-handoff')
  const old=(await storage.fromBackup(names[0])).projects[0]
  const merged=mergeSelections(after,[{project:old,action:'copy'}])
  assert.deepEqual(merged.book.projects[1],after.projects[0])
  assert.deepEqual(merged.book.projects[0].milestones,[])
})
test('损坏字段和未来版本无法误写成当前格式',()=>{
  const b=JSON.parse(original)
  for(const version of [0,3,99,'1',null])assert.throws(()=>checkBook({...b,version}),/数据格式/)
  delete b.projects[0].tasks[0].text
  assert.throws(()=>checkBook(b),/不能载入/)
})
