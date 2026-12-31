// 给两个浏览器文件夹接口注入可计数的读取函数。若排除项触发一次读取，测试即失败。
import test from 'node:test'
import assert from 'node:assert/strict'
import { compileExclusions } from '../core/ignore.mjs'
globalThis.document={querySelector:()=>({content:'standalone'})}
const {portableFolder,portableList,canRepick,linkHandle,dropHandle}=await import('../public/bridge.mjs')
const skip=compileExclusions('个人资料\n*.csv').matches
function fixtures(){
  const accesses=[]
  const file=(name,text)=>{
    const blob=new File([text],name.split('/').at(-1))
    Object.defineProperty(blob,'webkitRelativePath',{value:'示例/'+name})
    const read=blob.arrayBuffer.bind(blob)
    blob.arrayBuffer=()=>{accesses.push('正文 '+name);return read()}
    return {name:blob.name,kind:'file',blob,getFile:async()=>{accesses.push('元数据 '+name);return blob}}
  }
  const dir=(name,children)=>({name,kind:'directory',async *values(){accesses.push('遍历 '+name);yield*children}})
  const files=[file('README.md','# 读书\n\n只看公开内容。\n- [ ] 复查参考资料'),
    file('个人资料/名单.md','- [ ] 私密文字不能进入'),file('.env','密钥内容'),file('结果.csv','原始数据'),file('图.jpg','模拟图片')]
  const root=dir('示例',[files[0],dir('个人资料',[files[1]]),...files.slice(2)])
  return {accesses,root,files}
}
test('浏览器句柄预览不取正文，不进入被排除目录，不保存选择权限',async ()=>{
  const {accesses,root}=fixtures()
  let prompts=0
  globalThis.window={showDirectoryPicker:async options=>{
    prompts++;assert.deepEqual(options,{mode:'read'});return root
  }}
  const preview=await portableFolder(null,skip,true)
  assert.deepEqual(accesses,['遍历 示例','元数据 README.md','元数据 图.jpg'])
  assert.equal(preview.inspection.count,2)
  assert.equal(preview.inspection.readable,1)
  assert.equal(canRepick('test'),false)
  const result=await portableFolder(null,skip,false,preview.handle)
  assert.equal(result.snapshot.report.customSkipped,2)
  assert.equal(result.snapshot.signals[0].text,'复查参考资料')
  assert.doesNotMatch(JSON.stringify(result.snapshot),/私密文字|名单|结果.csv|密钥内容/)
  assert.deepEqual(accesses.filter(x=>x.startsWith('正文')),['正文 README.md'])
  linkHandle('test',result.handle)
  assert.equal(canRepick('test'),true)
  await portableFolder('test',skip)
  assert.equal(prompts,1)
  dropHandle('test')
  assert.equal(canRepick('test'),false)
})
test('普通目录选择只解析明确允许的文本，取消预览不调用正文读取',async ()=>{
  const {files,accesses}=fixtures()
  const list=files.map(f=>f.blob)
  assert.equal((await portableList(list,skip,true)).inspection.readable,1)
  assert.deepEqual(accesses,[])
  const read=await portableList(list,skip)
  assert.equal(read.snapshot.count,2)
  assert.equal(read.snapshot.report.customSkipped,2)
  assert.equal(read.snapshot.report.skipped,3)
  assert.deepEqual(accesses,['正文 README.md'])
  await assert.rejects(portableList([],skip),/目录为空/)
  await assert.rejects(portableList([list[0],{webkitRelativePath:'别的项目/文件'}],skip),/一个项目/)
})
