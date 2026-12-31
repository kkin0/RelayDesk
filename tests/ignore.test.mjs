import test from 'node:test'
import assert from 'node:assert/strict'
import { compileExclusions } from '../core/ignore.mjs'

const compile = text => compileExclusions(text)
const hit = (text, path) => compile(text).matches(path)
const bad = (text, re) => assert.throws(() => compileExclusions(text), re)

// ---------- 格式与规范化 ----------

test('默认空文本返回空规则，匹配恒为假', () => {
  const r = compileExclusions()
  assert.deepEqual(r.rules, [])
  assert.equal(r.matches('a/b.txt'), false)
  assert.equal(compile('').matches('私人资料'), false)
})

test('忽略空行与整行注释，行内井号是普通字符', () => {
  const r = compile('# 注释\n\n   \n私人资料\n# 另一条注释\na#b\n')
  assert.deepEqual(r.rules, ['私人资料', 'a#b'])
  assert.equal(r.matches('x/a#b/y'), true)
})

test('去两端空白，反斜杠转斜线，末尾斜线等价', () => {
  const r = compile('  私人资料/  \ndocs\\private\\\n')
  assert.deepEqual(r.rules, ['私人资料', 'docs/private'])
  assert.equal(r.matches('a/私人资料/b'), true)
  assert.equal(r.matches('docs/private/b'), true)
})

test('大小写归一并按归一化结果去重', () => {
  const r = compile('Docs/Private\n docs/private \nDOCS/PRIVATE/\n')
  assert.deepEqual(r.rules, ['docs/private'])
  assert.equal(r.matches('DOCS/PRIVATE/X'), true)
})

test('前导斜线保留在规则里，表示从根开始', () => {
  assert.deepEqual(compile('/raw\n/raw/\n').rules, ['/raw'])
})

test('CRLF 与单独 CR 都能分行', () => {
  assert.deepEqual(compile('甲\r\n乙\r丙').rules, ['甲', '乙', '丙'])
})

test('中文与空格规则原样保留', () => {
  const r = compile('我的 文档\n私人资料')
  assert.deepEqual(r.rules, ['我的 文档', '私人资料'])
  assert.equal(r.matches('a/我的 文档/b.txt'), true)
  assert.equal(r.matches('我的 文档'), true)
})

test('返回的规则数组被改动也不影响匹配', () => {
  const r = compile('私人资料')
  r.rules.push('别的东西')
  r.rules.length = 0
  assert.equal(r.matches('a/私人资料/b'), true)
})

// ---------- 任意深度匹配 ----------

test('单个名称在任意深度匹配文件、目录与后代', () => {
  const m = compile('私人资料').matches
  assert.equal(m('私人资料'), true)
  assert.equal(m('私人资料/a.txt'), true)
  assert.equal(m('a/私人资料'), true)
  assert.equal(m('a/b/私人资料/c/d.txt'), true)
  assert.equal(m('a/其他/b.txt'), false)
})

test('单个名称不会匹配更长的名字', () => {
  const m = compile('私人资料').matches
  assert.equal(m('私人资料2/a'), false)
  assert.equal(m('我的私人资料/a'), false)
})

test('星号在段内匹配，跨深度且不分大小写', () => {
  const m = compile('*.csv').matches
  assert.equal(m('a.csv'), true)
  assert.equal(m('x/y.CSV'), true)
  assert.equal(m('中文 名.csv'), true)
  assert.equal(m('csv'), false)
  assert.equal(m('a.csvx'), false)
  assert.equal(m('a.csv/b.txt'), true)
})

test('问号匹配一个字符', () => {
  const m = compile('draft?.md').matches
  assert.equal(m('draft1.md'), true)
  assert.equal(m('x/draftA.md'), true)
  assert.equal(m('draft.md'), false)
  assert.equal(m('draft12.md'), false)
})

// ---------- 锚定与目录前缀 ----------

test('含内部斜线的规则从项目根开始', () => {
  const m = compile('docs/private').matches
  assert.equal(m('docs/private'), true)
  assert.equal(m('docs/private/a/b.txt'), true)
  assert.equal(m('src/docs/private'), false)
  assert.equal(m('src/docs/private/a'), false)
  assert.equal(m('docs'), false)
})

test('前导斜线同样从根开始', () => {
  const m = compile('/raw').matches
  assert.equal(m('raw'), true)
  assert.equal(m('raw/a/b'), true)
  assert.equal(m('sub/raw'), false)
  assert.equal(m('sub/raw/a'), false)
})

test('目录前缀不会误匹配同名前缀的兄弟目录', () => {
  const m = compile('docs/private').matches
  assert.equal(m('docs/privateer/a'), false)
  assert.equal(m('docs/private2'), false)
})

test('带斜线与不带斜线完全等价', () => {
  const a = compile('docs/private/').matches
  const b = compile('docs/private').matches
  for (const p of ['docs/private', 'docs/private/x', 'src/docs/private', 'docs']) {
    assert.equal(a(p), b(p), p)
  }
})

// ---------- 递归通配 ----------

test('双星号匹配零个或多个路径段', () => {
  const m = compile('docs/**/draft*.md').matches
  assert.equal(m('docs/draft1.md'), true)
  assert.equal(m('docs/a/draft1.md'), true)
  assert.equal(m('docs/a/b/draft2.md'), true)
  assert.equal(m('other/draft1.md'), false)
  assert.equal(m('docs/a/draft1.txt'), false)
  assert.equal(m('docs/a/draft1.md/子文件.txt'), true)
})

test('开头的双星号等价于任意深度', () => {
  const m = compile('**/tmp').matches
  assert.equal(m('tmp'), true)
  assert.equal(m('a/tmp'), true)
  assert.equal(m('a/b/tmp/c'), true)
  assert.equal(m('a/tmp2'), false)
})

test('结尾的双星号覆盖目录自身与全部后代', () => {
  const m = compile('a/**').matches
  assert.equal(m('a'), true)
  assert.equal(m('a/b'), true)
  assert.equal(m('a/b/c/d'), true)
  assert.equal(m('ab/c'), false)
})

test('中间的双星号可跨多段', () => {
  const m = compile('a/**/b').matches
  assert.equal(m('a/b'), true)
  assert.equal(m('a/x/b'), true)
  assert.equal(m('a/x/y/b/z'), true)
  assert.equal(m('a/bc'), false)
  assert.equal(m('x/a/b'), false)
})

test('多个双星号段也能工作', () => {
  const m = compile('**/x/**/y').matches
  assert.equal(m('x/y'), true)
  assert.equal(m('a/x/b/c/y'), true)
  assert.equal(m('a/x/b/y/z'), true)
  assert.equal(m('x/z'), false)
})

// ---------- 字面量元字符 ----------

test('括号方括号点加号都按字面量', () => {
  const m = compile('file(1).txt\na+b.txt\na[1].txt\n报表 v2.xlsx').matches
  assert.equal(m('file(1).txt'), true)
  assert.equal(m('x/a+b.txt'), true)
  assert.equal(m('a[1].txt'), true)
  assert.equal(m('报表 v2.xlsx'), true)
  assert.equal(m('file1.txt'), false)
  assert.equal(m('aaxb.txt'), false)
})

test('点号不是任意字符', () => {
  const m = compile('a.txt').matches
  assert.equal(m('a.txt'), true)
  assert.equal(m('axtxt'), false)
})

// ---------- 无效输入 ----------

test('反选被拒绝', () => {
  bad('!node_modules', /第 1 行/)
  bad('私人资料\n !重要', /第 2 行/)
})

test('上级路径被拒绝', () => {
  bad('../secret', /上级路径/)
  bad('a/../b', /上级路径/)
  bad('..', /上级路径/)
})

test('盘符被拒绝', () => {
  bad('C:/data', /盘符/)
  bad('C:\\data', /盘符/)
  bad('d:\\', /盘符/)
})

test('网络路径被拒绝', () => {
  bad('\\\\server\\share', /网络路径/)
  bad('//server/share', /网络路径/)
})

test('空路径段与单独斜线被拒绝', () => {
  bad('a//b', /空路径段/)
  bad('a//', /空路径段/)
  bad('/', /斜线/)
})

test('当前目录写法被拒绝', () => {
  bad('./a', /当前目录/)
  bad('a/./b', /当前目录/)
})

test('控制字符被拒绝', () => {
  bad('a\tb', /控制字符/)
  bad('a\u0000b', /控制字符/)
})

test('不完整的双星号被拒绝', () => {
  for (const r of ['a**b', '***', '**x', 'x**', 'a/**b/c', 'docs/**/x**']) {
    bad(r, /双星号/)
  }
})

test('单条规则最长 120 字符', () => {
  assert.equal(compile('a'.repeat(120)).rules.length, 1)
  bad('a'.repeat(121), /第 1 行.*120/)
})

test('原始文本最长 3000 字符', () => {
  assert.equal(compile('甲\n'.repeat(1000)).rules.length, 1)
  bad('a'.repeat(3001), /3000/)
})

test('规则最多 30 条，重复不占条数', () => {
  const thirty = Array.from({ length: 30 }, (_, i) => '目录' + i).join('\n')
  assert.equal(compile(thirty).rules.length, 30)
  assert.equal(compile(thirty + '\n目录0').rules.length, 30)
  bad(thirty + '\n目录30', /最多 30 条/)
})

test('非字符串输入被拒绝', () => {
  for (const v of [null, 1, {}, []]) assert.throws(() => compileExclusions(v), /文本/)
})

test('错误信息是中文并带行号与原因', () => {
  assert.throws(() => compileExclusions('私人资料\n\n../x'), e => {
    assert.ok(e instanceof Error)
    assert.ok(e.message.includes('第 3 行'))
    assert.ok(e.message.includes('上级路径'))
    return true
  })
})

// ---------- 跨平台与健壮性 ----------

test('匹配输入容忍反斜杠、大小写、前导点斜线与末尾斜线', () => {
  const m = compile('docs/private\n私人资料').matches
  assert.equal(m('Docs\\Private\\X'), true)
  assert.equal(m('./docs/private/'), true)
  assert.equal(m('A/私人资料/'), true)
})

test('非法路径输入返回假而不抛错', () => {
  const m = compile('私人资料').matches
  for (const v of ['', null, undefined, 42, {}, '/']) assert.equal(m(v), false)
})

test('深度 17 的路径仍能匹配', () => {
  const deep = 'a/'.repeat(16)
  assert.equal(hit('私人资料', deep + '私人资料'), true)
  assert.equal(hit('私人资料', deep + '私人资料/x.txt'), true)
  assert.equal(hit('docs/**/draft*.md', 'docs/' + 'x/'.repeat(15) + 'draft1.md'), true)
  assert.equal(hit('私人资料', deep + '其他'), false)
})

test('接近 520 字符的路径仍能匹配', () => {
  const long = 'x'.repeat(512) + '.txt'
  assert.equal(long.length, 516)
  assert.equal(hit('*.txt', long), true)
  assert.equal(hit('私人资料', long), false)
})

test('空规则集不影响任何路径', () => {
  const m = compile('# 只有注释\n\n').matches
  assert.equal(m('a/b'), false)
  assert.equal(m('私人资料'), false)
})

// ---------- 性能 ----------

test('6000 个文件加少量规则不会明显拖慢', () => {
  const { matches } = compile('私人资料\n*.csv\ndocs/private\n/raw\ndocs/**/draft*.md')
  const paths = []
  for (let i = 0; i < 6000; i++) paths.push('src/mod' + (i % 40) + '/file' + i + '.ts')
  paths.push('a/私人资料/b.csv', 'docs/private/x.md', 'raw/x', 'docs/a/draft1.md', 'src/ok.ts')
  const start = Date.now()
  let hits = 0
  for (const p of paths) if (matches(p)) hits++
  const elapsed = Date.now() - start
  assert.equal(hits, 4)
  assert.ok(elapsed < 5000, '耗时 ' + elapsed + 'ms')
})

test('30 条规则检查 6000 个文件仍在宽裕时限内', () => {
  const text = Array.from({ length: 30 }, (_, i) => '目录' + i + '/**/草稿?.md').join('\n')
  const { matches } = compile(text)
  const start = Date.now()
  let hits = 0
  for (let i = 0; i < 6000; i++) {
    if (matches('src/mod' + (i % 40) + '/file' + i + '.ts')) hits++
  }
  const elapsed = Date.now() - start
  assert.equal(hits, 0)
  assert.ok(elapsed < 5000, '耗时 ' + elapsed + 'ms')
})