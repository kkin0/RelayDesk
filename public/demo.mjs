import { makeProject, task, note, dayKey } from '../core/model.mjs'
import { newReport } from '../core/scope.mjs'

// 教程数据与真实项目分开。演示中的提交、文件和日期均为虚构。
export function example(now=Date.now()) {
  const when=(days,hour=15,minute=0)=>{
    const d=new Date(now)
    d.setDate(d.getDate()-days)
    d.setHours(hour,minute,0,0)
    return +d
  }
  const files=[
    ['src/views/MapView.vue',5490],['src/lib/geo.ts',1832],['docs/field-test.md',865],
    ['src/components/TrailCard.vue',4393],['src/lib/tiles.ts',2217],['src/views/Notebook.vue',5938],
    ['src/assets/forest.svg',9848],['src/components/MapControls.vue',3276],['src/lib/places.ts',4218],
    ['README.md',2731],['src/lib/import.ts',3601],['src/lib/storage.ts',4037],['tests/geo.test.ts',2935],
    ['docs/路线规范.md',1231],['src/assets/contours.svg',14492],['src/styles/map.css',4739],
    ['src/styles/base.css',5863],['docs/offline.md',3217],['src/main.ts',1084],['src/App.vue',1420],
    ['package.json',1493],['index.html',858],['vite.config.ts',732],['src/lib/format.ts',701],
    ['src/components/EmptyState.vue',1732],['docs/调研记录.md',4117],['src/lib/export.ts',2892],
    ['src/views/Trip.vue',1322],['src/types.ts',782],['src/router.ts',1120]
  ].map(([path,size],i)=>({path,size,time:when(i<3?1:Math.floor(i*.85)+1,17-i%5,42-i%9*4)}))
  const isos=[
    [1,'c91b8da','把路线轨迹和观察点合并到地图图层'],[1,'ea27c31','修正海拔单位，补齐路线卡片'],
    [2,'bf31c62','增加离线瓦片缓存'],[3,'731fae6','支持导入 GPX 轨迹'],
    [5,'ff02a92','统一山径和湿地的标记样式'],[5,'56d39a1','补充野外测试清单'],
    [7,'ff7d403','加入经纬度边界测试'],[9,'8d2e106','区分已完成和计划中的路线'],
    [13,'ac18c93','接入本地存储'],[15,'d1370ab','新增路线卡片和空状态'],
    [17,'d2f3cc6','拆分相册和地图视图'],[19,'48dbefc','完成离线原型'],
    [21,'a582aba','加入手动观测点'],[24,'21de3cd','添加观察笔记列表'],
    [27,'0d631ae','确定项目结构和第一版计划']
  ]
  const signals=[
    ['fixme',0,84,'断网重连后，地图缩放级别偶尔会重置'],
    ['todo',2,9,'在林区弱网下走完一条完整路线，记录耗电'],
    ['todo',4,53,'磁盘占用超过上限时优先清理旧瓦片'],
    ['question',11,18,'数据迁移失败时是否保留只读副本？'],
    ['todo',13,21,'补充海拔小于零的样例'],
  ].map(([kind,i,line,text])=>({kind,path:files[i].path,line,text}))
  const snapshot={
    scannedAt:now-120000,count:files.length,latest:files[0].time,totalBytes:files.reduce((n,f)=>n+f.size,0),
    files,languages:[{name:'TypeScript',count:12},{name:'Vue',count:7},{name:'Markdown',count:5},
      {name:'CSS',count:2},{name:'SVG',count:2},{name:'JSON',count:1},{name:'HTML',count:1}],
    signals,about:{summary:'用地图记录徒步路线、沿途的植物和野外观察。',stack:['Vue','TypeScript','Vite'],
      commands:[{label:'本地开发',command:'npm run dev'},{label:'运行测试',command:'npm test'}]},
    git:{available:true,branch:'feat/offline-map',commits:isos.map(([days,hash,title],i)=>({hash,title,time:when(days,16-i%3,30-i%20)})),
      changes:files.slice(0,3).map((f,i)=>({path:f.path,status:i===2?'untracked':'modified',staged:i===1})),total:3,warning:''},
    report:{...newReport(),sampled:28,textBytes:55132,skipped:4}
  }
  const p=makeProject({name:'山野手记',mode:'demo',tone:'pine',goal:'为徒步爱好者做一本离线可用的自然观察手册。',snapshot})
  p.id='sample'
  p.createdAt=when(28)
  p.updatedAt=when(1,18,2)
  p.tasks=[
    task('验证离线地图在弱网下的表现',{star:true,due:dayKey(),createdAt:when(1,17,58),detail:'分别试试飞行模式、弱网切换和冷启动。检查已经下载的区域。'}),
    task('补齐轨迹导入的边界测试',{createdAt:when(2),due:dayKey(now+2*86400000),detail:'空路径、重复点、海拔缺失和超大文件。'}),
    task('整理首批自然观察点的照片',{createdAt:when(4)}),
    task('统一路线卡片的海拔单位',{createdAt:when(5),doneAt:when(1,14,26)}),
    task('为地图添加离线缓存',{createdAt:when(11),doneAt:when(2,16,19)}),
    task('设计观察笔记列表',{createdAt:when(23),doneAt:when(19,10,5)})
  ]
  p.notes=[
    note('地图已经能在离线时显示路线和观察点。切换网络后，偶尔会跳回默认缩放级别。',{createdAt:when(1,18,2),next:'从 MapView.vue 的重连事件开始排查，复现缩放重置的问题。'}),
    note('首版只保留设备端存储，导出使用通用 GPX 和 Markdown 格式。',{createdAt:when(4,11,14),type:'decision',next:'把数据格式写进路线规范。'}),
    note('野外实测时，手机在密林中无法稳定加载地图瓦片。',{createdAt:when(7,16,25),type:'block'}),
    note('用海拔曲线做路线封面，下次测试一条有明显爬升的山径。',{createdAt:when(10,9,8),type:'idea'}),
    note('第一版已经可以导入路线和记录观察点。',{createdAt:when(14,17,52)}),
  ]
  p.scans=[{time:snapshot.scannedAt,since:when(2,18,22),total:3,uncertain:false,
    counts:{modified:2,added:1,deleted:0},changes:snapshot.git.changes.map((c,i)=>({path:c.path,status:i===2?'added':'modified',size:files[i].size}))}]
  return p
}
