// 小型离线打包器。只支持本项目使用的命名导入、声明式导出，不混淆源码。
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { Script } from 'node:vm'
const project=fileURLToPath(new URL('../',import.meta.url))
const destination=process.argv[2]?path.resolve(process.argv[2]):path.join(project,'dist','接续工作台.html')
const source=async filename=>(await readFile(path.join(project,filename),'utf8')).replace(/\r\n/g,'\n')
const modules=new Map(),bundled=[]
async function bundle(file){
  if(modules.has(file))return modules.get(file)
  const name='module_'+path.basename(file,'.mjs')
  if(!/^[a-zA-Z_]\w*$/.test(name))throw Error('模块名称异常 '+name)
  const text=await source(file),deps=[]
  for(const hit of text.matchAll(/^import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]\s*$/gm)){
    const dependency=path.posix.normalize(path.posix.join(path.posix.dirname(file),hit[2]))
    if(!/^(?:public|core)\/[\w-]+\.mjs$/.test(dependency))throw Error('不支持的导入 '+dependency)
    const ref=await bundle(dependency)
    deps.push('const {'+hit[1]+'} = '+ref)
  }
  const names=[...text.matchAll(/^export\s+(?:async\s+)?(?:const|let|function|class)\s+(\w+)/gm)].map(hit=>hit[1])
  const body=text.replace(/^import\s*\{[^}]+\}\s*from\s*['"][^'"]+['"]\s*$/gm,'').replace(/^export\s+/gm,'').trim()
  bundled.push('// '+file+'\nconst '+name+' = (() => {\n'+deps.join('\n')+'\n\n'+body+'\n\nreturn { '+names.join(', ')+' }\n})();')
  modules.set(file,name)
  return name
}
await bundle('public/app.mjs')
const script='"use strict";\n\n'+bundled.join('\n\n')
new Script(script,{filename:'relaydesk-bundle.js'})
if (/<\/script/i.test(script))throw Error('请转义 HTML 脚本结束标记。')
let html=await source('public/index.html')
const license=(await source('LICENSE')).trim()
if (!license.startsWith('MIT License') || license.includes('--')) throw Error('请检查 LICENSE 内容。')
// 单文件版会单独分发，随文件保留完整的版权与许可声明。
html=html.replace('</head>',()=>'\n<!--\n'+license+'\n-->\n</head>')
for(const css of ['app','features']){
  const data=await source('public/'+css+'.css')
  html=html.replace('<link rel="stylesheet" href="./'+css+'.css">',()=>'<style>\n'+data+'\n</style>')
}
const policy="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"
html=html.replace('<meta name="relay"',()=>'<meta http-equiv="Content-Security-Policy" content="'+policy+'">\n<meta name="relay"')
html=html.replace('<script type="module" src="./app.mjs"></script>',()=>'<script>\n{\n'+script+'\n}\n</script>')
await mkdir(path.dirname(destination),{recursive:true})
await writeFile(destination,html,'utf8')
console.log('已生成可读的单文件版，包含 '+modules.size+' 个模块，共 '+Buffer.byteLength(html)+' 字节。')
