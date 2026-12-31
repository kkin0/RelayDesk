import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {makeProject,makeBook,task,note,compose,projectJournal,defaultSections,signalsFor,signalKey,types} from '../core/model.mjs'
import {checkBook} from '../core/validate.mjs'
import {parseReceipt} from '../core/receipt.mjs'
import {weeklyReview,reviewMarkdown} from '../core/review.mjs'
import {example} from '../public/demo.mjs'

test('真实 Qoder 回执保留验证限定、3 条建议和原文行号',async ()=>{
  const content=await readFile(new URL('../docs/真实回执样例.md',import.meta.url),'utf8')
  const p=makeProject({name:'接续'})
  const data=parseReceipt(content)
  assert.equal(data.suggestions.length,3)
  assert.equal(data.next,data.suggestions[0].text)
  assert.deepEqual(data.suggestions.map(i=>i.line),[17,18,19])
  assert.match(data.summary,/本轮没有运行任何测试或命令/)
  assert.match(data.summary,/手工逐项推演/)
  assert.doesNotMatch(data.summary,/运行回执与周回顾全套单测/)
  p.tasks.push(task(data.next))
  const again=parseReceipt(content,p.tasks)
  assert.ok(again.suggestions[0].duplicate)
  assert.equal(again.next,again.suggestions[1].text)
  p.notes.push(note(data.summary,{next:data.next}))
  assert.match(compose(p),/不声称测试已通过/)
  assert.match(projectJournal(p),/\- \[ \] 运行回执/)
})

test('关闭资料选项后默认任务中也不使用隐藏笔记或待办',()=>{
  const p=makeProject({name:'只用指定任务',goal:'内部背景'})
  p.notes.push(note('内部笔记',{next:'内部细节'}))
  p.tasks.push(task('内部待办'))
  const off={...defaultSections,goal:false,tasks:false,notes:false}
  assert.doesNotMatch(compose(p,'resume',off),/内部/)
  assert.doesNotMatch(compose(p,'resume',off,'外部专用内容'),/内部/)
  assert.match(compose(p,'resume',{...off,tasks:true}),/内部待办/)
})
test('上次交接后过滤历史，保留未完成任务和新增进展',()=>{
  const p=makeProject({name:'持续项目'})
  const now=Date.now()
  p.handoffs.push({id:'h1',text:'上次',createdAt:now-20000,preset:'resume',title:'上次'})
  p.notes.push(note('刚刚改的',{createdAt:now-1000}),note('两周之前',{createdAt:now-14*86400000}))
  p.tasks.push(task('仍需处理',{createdAt:now-30*86400000}),task('很早完成',{createdAt:now-500000,doneAt:now-35000}))
  const next=compose(p,'resume',{...defaultSections,since:true},'',now)
  assert.match(next,/刚刚改的/)
  assert.match(next,/仍需处理/)
  assert.doesNotMatch(next,/两周之前|很早完成/)
  assert.match(compose(p),/很早完成/)
  assert.match(projectJournal(p),/\- \[x\] 很早完成/)
})
test('命令、原始线索需要主动选择，代码注释转为待办后不再重复推荐',()=>{
  const p=example()
  const s=p.snapshot.signals[0]
  assert.doesNotMatch(compose(p),/npm run dev|待核实的文件线索/)
  assert.match(compose(p,'resume',{...defaultSections,commands:true,signals:true}),/npm run dev/)
  const n=signalsFor(p).length
  p.tasks.push(task(s.text,{source:{...s,line:s.line+4}}))
  assert.equal(signalsFor(p).length,n-1)
  const next=p.snapshot.signals[1]
  p.dismissed.push(signalKey(next))
  assert.equal(signalsFor(p).length,n-2)
  assert.deepEqual(signalsFor(p,true),[next])
})
test('网址保留语义，凭据和本机路径从稿件去除，阻止意外内联图片',()=>{
  const p=makeProject({name:'草稿',goal:'https://example.com/home/page 和 D:\\docs\\names\\todo.txt'})
  p.notes.push(note('![link](https://example.com/p) <img src=test> password=privateDemo'))
  for(const text of [compose(p),projectJournal(p)]){
    assert.match(text,/https:\/\/example.com\/home\/page/)
    assert.doesNotMatch(text,/privateDemo|D:\\docs|<img|!\[link\]\(/)
  }
})
test('备份可读且自洽，损坏项目、重复编号、越界路径与未知版本被拒绝',()=>{
  const p=example()
  const book={...makeBook(),projects:[p]}
  assert.deepEqual(checkBook(JSON.parse(JSON.stringify(book))),book)
  assert.throws(()=>checkBook({...book,version:999}))
  assert.throws(()=>checkBook({...book,projects:[p,p]}))
  assert.throws(()=>checkBook({...book,projects:[{...p,id:'"><script>'}]}))
  assert.throws(()=>checkBook({...book,projects:[{...p,tasks:[{}]}]}))
  p.snapshot.files[0].path='../private/key'
  assert.throws(()=>checkBook(book))
})
test('四类日志、同名项目与周报不会混入隐藏的演示项目',()=>{
  const b=makeBook()
  const a=makeProject({name:'一组'}), c=makeProject({name:'一组'})
  a.notes.push(...Object.keys(types).map(type=>note('测试'+type,{type})))
  c.tasks.push(task('本次样例',{doneAt:Date.now()}))
  b.projects.push(a,c,example())
  const r=weeklyReview(checkBook(b).projects)
  assert.equal(r.totals.active,2)
  assert.equal(r.totals.notes,4)
  assert.equal(r.totals.done,1)
  assert.doesNotMatch(reviewMarkdown(r),/山野手记/)
})
