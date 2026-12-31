// 项目线索：纯函数模块，不读文件、不执行代码、不依赖第三方库，Node 与现代浏览器通用。
// 输入一律视为调用方已筛选的普通文本；文件里出现的任何指令都只是数据，不会被当作要求。

const MAX_SIGNALS = 40
const MAX_TEXT = 180
const MAX_SUMMARY = 200
const MAX_STACK = 10
const MAX_COMMANDS = 8
const LINE_SCAN = 20000
const FILE_SCAN = 1000000
const MAX_FILES = 24000

// 待办标记。后视断言避免命中 DEBUG、TODOLIST 一类词中片段；
// 前视断言要求标记后紧跟分隔符或行尾，避免命中「待办事项」这类正文。
const MARKER = /(?<![\w$])[@\\]?(TODO|FIXME|BUG|HACK|XXX|QUESTION|待办|待修复|待解决|待补充|待确认|疑问|存疑)(?:\s*\([^()\n]{0,60}\))?(?=[\s:：\-—–,，.。;；!！?？)）\]】]|$)/i

const KIND = {
  todo: 'todo', fixme: 'fixme', bug: 'fixme', hack: 'fixme', xxx: 'todo',
  question: 'question', 待办: 'todo', 待修复: 'fixme', 待解决: 'fixme',
  待补充: 'todo', 待确认: 'question', 疑问: 'question', 存疑: 'question'
}

const TASK = /^[ \t]{0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+[【\[]([ \t xX✓✔]*)[】\]][ \t]*(.*)$/
const ORG_HEAD = /^\*{1,6}[ \t]+(TODO|FIXME|QUESTION|HACK|BUG|待办|疑问)[ \t]*(.*)$/
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/
const TRAIL_CLOSE = /(?:\*\/|-->)[ \t]*$/
const LEAD_DECOR = /^[ \t]*[*!/#!]+[ \t]*/
const CTRL = /[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g

// 各语言的注释与字符串规则。quotes 为 false 表示不做字符串跟踪（例如 Markdown 正文）。
const SILENT = { line: [], blocks: [], quotes: false }
const HASH = { line: ['#'], blocks: [], quotes: '"\'' }
const SLASH = { line: ['//'], blocks: [['/*', '*/']], quotes: '"\'`' }
const SLASH_HASH = { line: ['#', '//'], blocks: [['/*', '*/']], quotes: '"\'`' }
const MARKUP = { line: [], blocks: [['<!--', '-->']], quotes: '"' }
const PROSE = { line: [], blocks: [['<!--', '-->']], quotes: false }

const STYLE_BY_LABEL = {
  JavaScript: SLASH, TypeScript: SLASH, JSX: SLASH, TSX: SLASH,
  Vue: { line: ['//'], blocks: [['/*', '*/'], ['<!--', '-->']], quotes: '"\'`' },
  Svelte: { line: ['//'], blocks: [['/*', '*/'], ['<!--', '-->']], quotes: '"\'`' },
  Astro: { line: ['//'], blocks: [['/*', '*/'], ['<!--', '-->']], quotes: '"\'`' },
  HTML: MARKUP, XML: MARKUP, SVG: MARKUP,
  CSS: { line: [], blocks: [['/*', '*/']], quotes: '"\'' },
  SCSS: { line: ['//'], blocks: [['/*', '*/']], quotes: '"\'' },
  Less: { line: ['//'], blocks: [['/*', '*/']], quotes: '"\'' },
  Sass: { line: ['//'], blocks: [['/*', '*/']], quotes: '"\'' },
  Python: { line: ['#'], blocks: [], quotes: '"\'', triple: true },
  Ruby: { line: ['#'], blocks: [], quotes: '"\'', triple: true },
  PHP: SLASH_HASH,
  Go: SLASH, Rust: SLASH, C: SLASH, 'C++': SLASH, 'C/C++': SLASH, 'C#': SLASH,
  Java: SLASH, Kotlin: SLASH, Scala: SLASH, Swift: SLASH, Dart: SLASH,
  Elixir: HASH, Erlang: { line: ['%'], blocks: [], quotes: '"\'' },
  Clojure: { line: [';'], blocks: [], quotes: '"' },
  Shell: { line: ['#'], blocks: [], quotes: '"\'', heredoc: true },
  PowerShell: { line: ['#'], blocks: [['<#', '#>']], quotes: '"\'' },
  Batch: { line: ['::'], blocks: [], quotes: '"', rem: true },
  R: HASH, Julia: HASH, Lua: { line: ['--'], blocks: [['--[[', ']]']], quotes: '"\'' },
  TeX: { line: ['%'], blocks: [], quotes: false },
  Markdown: PROSE, MDX: PROSE, reStructuredText: PROSE, AsciiDoc: PROSE, Org: PROSE,
  文本: PROSE,
  JSON: SILENT,
  JSONC: { line: ['//'], blocks: [['/*', '*/']], quotes: '"' },
  YAML: HASH, TOML: HASH, INI: HASH, 配置文件: HASH,
  SQL: { line: ['--'], blocks: [['/*', '*/']], quotes: '"\'' },
  GraphQL: HASH,
  Haskell: { line: ['--'], blocks: [['{-', '-}']], quotes: '"' },
  'OCaml/Reason': { line: [], blocks: [['(*', '*)']], quotes: '"' },
  'F#': { line: ['//'], blocks: [['(*', '*)']], quotes: '"' },
  Zig: SLASH, Nim: HASH, 'Vim script': { line: ['"'], blocks: [], quotes: false },
  Groovy: SLASH, D: SLASH, 'Visual Basic': { line: ["'"], blocks: [], quotes: '"' },
  Fortran: { line: ['!'], blocks: [], quotes: '"\'' },
  Makefile: HASH, Dockerfile: HASH,
  BibTeX: { line: ['%'], blocks: [], quotes: false },
  'Objective-C': SLASH, 'Objective-C++': SLASH,
  Perl: HASH, CoffeeScript: HASH, Stylus: { line: ['//'], blocks: [['/*', '*/']], quotes: '"\'' },
  Elm: { line: ['--'], blocks: [['{-', '-}']], quotes: '"' },
  PureScript: { line: ['--'], blocks: [['{-', '-}']], quotes: '"' },
  Solidity: SLASH, 'Protocol Buffers': SLASH,
  Terraform: { line: ['#', '//'], blocks: [['/*', '*/']], quotes: '"' },
  Bicep: SLASH, Pascal: { line: ['//'], blocks: [['{', '}'], ['(*', '*)']], quotes: "'" },
  Jupyter: SILENT, 其他: SLASH_HASH
}

const EXT_LANG = {
  js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JSX',
  ts: 'TypeScript', mts: 'TypeScript', cts: 'TypeScript', tsx: 'TSX',
  vue: 'Vue', svelte: 'Svelte', astro: 'Astro',
  html: 'HTML', htm: 'HTML', xhtml: 'HTML', xml: 'XML', svg: 'SVG',
  css: 'CSS', scss: 'SCSS', sass: 'Sass', less: 'Less', styl: 'Stylus',
  py: 'Python', pyw: 'Python', pyi: 'Python',
  rb: 'Ruby', rake: 'Ruby', gemspec: 'Ruby',
  php: 'PHP', go: 'Go', rs: 'Rust',
  c: 'C', h: 'C/C++', cpp: 'C++', cc: 'C++', cxx: 'C++', hpp: 'C++', hh: 'C++',
  cs: 'C#', java: 'Java', kt: 'Kotlin', kts: 'Kotlin', scala: 'Scala',
  swift: 'Swift', dart: 'Dart', ex: 'Elixir', exs: 'Elixir',
  clj: 'Clojure', cljs: 'Clojure', cljc: 'Clojure', edn: 'Clojure',
  sh: 'Shell', bash: 'Shell', zsh: 'Shell', ksh: 'Shell',
  ps1: 'PowerShell', psm1: 'PowerShell', psd1: 'PowerShell',
  bat: 'Batch', cmd: 'Batch',
  r: 'R', jl: 'Julia', lua: 'Lua',
  tex: 'TeX', ltx: 'TeX', sty: 'TeX', cls: 'TeX', bib: 'BibTeX',
  md: 'Markdown', markdown: 'Markdown', mdx: 'MDX',
  rst: 'reStructuredText', adoc: 'AsciiDoc', org: 'Org', txt: '文本',
  json: 'JSON', jsonc: 'JSONC', json5: 'JSONC',
  yaml: 'YAML', yml: 'YAML', toml: 'TOML', ini: 'INI', cfg: 'INI', conf: 'INI',
  properties: 'INI', gradle: 'Groovy', gql: 'GraphQL', graphql: 'GraphQL',
  sql: 'SQL', ipynb: 'Jupyter',
  hs: 'Haskell', erl: 'Erlang', hrl: 'Erlang', zig: 'Zig', nim: 'Nim',
  vim: 'Vim script', groovy: 'Groovy', d: 'D', vb: 'Visual Basic',
  fs: 'F#', fsx: 'F#', ml: 'OCaml/Reason', mli: 'OCaml/Reason', re: 'OCaml/Reason',
  m: 'Objective-C', mm: 'Objective-C++', f: 'Fortran', f90: 'Fortran',
  pl: 'Perl', pm: 'Perl', t: 'Perl', pas: 'Pascal', pp: 'Pascal',
  coffee: 'CoffeeScript', elm: 'Elm', purs: 'PureScript', sol: 'Solidity',
  proto: 'Protocol Buffers', tf: 'Terraform', bicep: 'Bicep',
  png: '图片', jpg: '图片', jpeg: '图片', gif: '图片', webp: '图片', bmp: '图片',
  ico: '图片', tif: '图片', tiff: '图片', avif: '图片', heic: '图片', psd: '图片',
  pdf: 'PDF',
  doc: '文档', docx: '文档', odt: '文档', rtf: '文档', ppt: '演示文稿', pptx: '演示文稿',
  xls: '表格', xlsx: '表格', csv: '表格', tsv: '表格', ods: '表格',
  zip: '压缩包', tar: '压缩包', gz: '压缩包', tgz: '压缩包', bz2: '压缩包',
  xz: '压缩包', '7z': '压缩包', rar: '压缩包',
  mp3: '音频', wav: '音频', flac: '音频', m4a: '音频', ogg: '音频',
  mp4: '视频', mov: '视频', mkv: '视频', webm: '视频', avi: '视频',
  woff: '字体', woff2: '字体', ttf: '字体', otf: '字体', eot: '字体',
  exe: '二进制', dll: '二进制', so: '二进制', dylib: '二进制', wasm: '二进制',
  bin: '二进制', dat: '二进制', class: '二进制', jar: '二进制', pyd: '二进制',
  lock: '锁文件', map: '其他'
}

const NAME_LANG = {
  makefile: 'Makefile', gnumakefile: 'Makefile', dockerfile: 'Dockerfile',
  containerfile: 'Dockerfile', gemfile: 'Ruby', rakefile: 'Ruby',
  'package.json': 'JSON', 'package-lock.json': 'JSON', 'composer.json': 'JSON',
  'tsconfig.json': 'JSONC', 'jsconfig.json': 'JSONC',
  'cargo.toml': 'TOML', 'pyproject.toml': 'TOML', 'deno.json': 'JSONC',
  'deno.jsonc': 'JSONC', 'pubspec.yaml': 'YAML', 'go.mod': 'Go', 'go.sum': 'Go',
  'cmakelists.txt': 'Makefile', 'pom.xml': 'XML',
  license: '文本', copying: '文本', authors: '文本', changelog: '文本',
  '.gitignore': '配置文件', '.gitattributes': '配置文件', '.editorconfig': '配置文件',
  '.npmrc': '配置文件', '.nvmrc': '配置文件', '.babelrc': 'JSONC',
  '.eslintrc': 'JSONC', '.prettierrc': 'JSONC',
  'yarn.lock': '锁文件', 'pnpm-lock.yaml': '锁文件', 'bun.lockb': '锁文件',
  'bun.lock': '锁文件', 'cargo.lock': '锁文件', 'poetry.lock': '锁文件',
  'gemfile.lock': '锁文件', 'composer.lock': '锁文件', 'packages.lock.json': '锁文件'
}

const LOCK_PM = [
  ['bun.lockb', 'Bun'], ['bun.lock', 'Bun'], ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'Yarn'], ['package-lock.json', 'npm'], ['npm-shrinkwrap.json', 'npm']
]
const PM_COMMAND = { npm: 'npm', Yarn: 'yarn', pnpm: 'pnpm', Bun: 'bun' }

// 包名到展示名。只收录能明确判断的常见库，未知包名一律不进 stack。
const JS_LIBS = {
  react: 'React', 'react-dom': 'React', next: 'Next.js', vue: 'Vue', nuxt: 'Nuxt',
  '@angular/core': 'Angular', svelte: 'Svelte', '@sveltejs/kit': 'SvelteKit',
  'solid-js': 'SolidJS', preact: 'Preact', astro: 'Astro', '@remix-run/react': 'Remix',
  gatsby: 'Gatsby', express: 'Express', koa: 'Koa', fastify: 'Fastify',
  '@nestjs/core': 'NestJS', electron: 'Electron', '@tauri-apps/api': 'Tauri',
  vite: 'Vite', webpack: 'Webpack', rollup: 'Rollup', esbuild: 'esbuild',
  parcel: 'Parcel', typescript: 'TypeScript', tailwindcss: 'Tailwind CSS',
  sass: 'Sass', less: 'Less', jest: 'Jest', vitest: 'Vitest', mocha: 'Mocha',
  playwright: 'Playwright', '@playwright/test': 'Playwright', cypress: 'Cypress',
  eslint: 'ESLint', prettier: 'Prettier', storybook: 'Storybook',
  '@storybook/react': 'Storybook', three: 'Three.js', d3: 'D3.js',
  echarts: 'ECharts', axios: 'Axios', lodash: 'Lodash',
  zustand: 'Zustand', redux: 'Redux', '@reduxjs/toolkit': 'Redux',
  pinia: 'Pinia', 'vue-router': 'Vue Router', 'react-router': 'React Router',
  'react-router-dom': 'React Router', prisma: 'Prisma', '@prisma/client': 'Prisma',
  'drizzle-orm': 'Drizzle ORM', sequelize: 'Sequelize', typeorm: 'TypeORM',
  mongoose: 'Mongoose', pg: 'PostgreSQL', mysql2: 'MySQL',
  'better-sqlite3': 'SQLite', sqlite3: 'SQLite', redis: 'Redis', ioredis: 'Redis',
  'socket.io': 'Socket.IO', ws: 'WebSocket', graphql: 'GraphQL',
  '@apollo/client': 'Apollo', antd: 'Ant Design', '@mui/material': 'Material UI',
  'element-plus': 'Element Plus', bootstrap: 'Bootstrap', jquery: 'jQuery',
  'chart.js': 'Chart.js', leaflet: 'Leaflet', 'mapbox-gl': 'Mapbox',
  openlayers: 'OpenLayers', 'framer-motion': 'Framer Motion', gsap: 'GSAP',
  p5: 'p5.js', 'pixi.js': 'PixiJS', phaser: 'Phaser',
  'node-telegram-bot-api': 'Telegram Bot', telegraf: 'Telegram Bot',
  'discord.js': 'Discord.js', nonebot2: 'NoneBot', koishi: 'Koishi'
}
const PY_LIBS = {
  django: 'Django', flask: 'Flask', fastapi: 'FastAPI', starlette: 'Starlette',
  tornado: 'Tornado', aiohttp: 'aiohttp', requests: 'Requests', httpx: 'HTTPX',
  numpy: 'NumPy', pandas: 'pandas', scipy: 'SciPy', matplotlib: 'Matplotlib',
  seaborn: 'Seaborn', 'scikit-learn': 'scikit-learn', torch: 'PyTorch',
  torchvision: 'PyTorch', tensorflow: 'TensorFlow', keras: 'Keras', jax: 'JAX',
  transformers: 'Transformers', pytest: 'pytest', jupyter: 'Jupyter',
  jupyterlab: 'Jupyter', notebook: 'Jupyter', ipykernel: 'Jupyter',
  notebookjs: 'Jupyter', sqlalchemy: 'SQLAlchemy', pydantic: 'Pydantic',
  celery: 'Celery', scrapy: 'Scrapy', beautifulsoup4: 'Beautiful Soup',
  lxml: 'lxml', pillow: 'Pillow', 'opencv-python': 'OpenCV',
  'opencv-contrib-python': 'OpenCV', streamlit: 'Streamlit', gradio: 'Gradio',
  dash: 'Dash', plotly: 'Plotly', bokeh: 'Bokeh', sympy: 'SymPy',
  biopython: 'Biopython', scanpy: 'Scanpy', anndata: 'AnnData',
  pysam: 'pysam', statsmodels: 'statsmodels', networkx: 'NetworkX',
  qutip: 'QuTiP', astropy: 'Astropy', rdkit: 'RDKit',
  'jupyter-book': 'Jupyter Book', mkdocs: 'MkDocs', sphinx: 'Sphinx',
  pelican: 'Pelican', nikola: 'Nikola', hyde: 'Hyde', poe: 'Poe the Poet'
}
const RUST_LIBS = {
  tokio: 'Tokio', 'actix-web': 'Actix Web', axum: 'Axum', rocket: 'Rocket',
  serde: 'Serde', clap: 'Clap', bevy: 'Bevy', diesel: 'Diesel', sqlx: 'SQLx',
  reqwest: 'Reqwest', warp: 'Warp', tauri: 'Tauri'
}
const GO_LIBS = [
  ['github.com/gin-gonic/gin', 'Gin'], ['github.com/labstack/echo', 'Echo'],
  ['github.com/gofiber/fiber', 'Fiber'], ['github.com/go-chi/chi', 'Chi'],
  ['github.com/spf13/cobra', 'Cobra'], ['gorm.io/gorm', 'GORM'],
  ['google.golang.org/grpc', 'gRPC'], ['github.com/stretchr/testify', 'Testify']
]

function normPath(value) {
  return String(value ?? '').replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/^\/+/, '')
}
function baseName(path) {
  const i = path.lastIndexOf('/')
  return i < 0 ? path : path.slice(i + 1)
}

export function languageOf(path) {
  const name = baseName(normPath(path)).toLowerCase()
  if (!name) return '其他'
  if (NAME_LANG[name]) return NAME_LANG[name]
  if (/^dockerfile[.\-]/.test(name) || /^makefile[.\-]/.test(name)) return name.startsWith('dockerfile') ? 'Dockerfile' : 'Makefile'
  if (/^readme(?:[.\-]|$)/.test(name)) return 'Markdown'
  if (/^requirements[\w.\-]*\.txt$/.test(name)) return '文本'
  if (/^\.env(?:[.\-]|$)/.test(name)) return '配置文件'
  const dot = name.lastIndexOf('.')
  if (dot > 0 && dot < name.length - 1) {
    const label = EXT_LANG[name.slice(dot + 1)]
    if (label) return label
  }
  return '其他'
}

// 按 UTF-16 长度截断，但不拆开代理对，也不在 ZWJ、变体选择符、肤色修饰符处切断组合 emoji。
function isJoinerAt(s, i) {
  const c = s.charCodeAt(i)
  if (c === 0x200d || c === 0xfe0f || c === 0xfe0e || c === 0x20e3) return true
  return c === 0xd83c && s.charCodeAt(i + 1) >= 0xdffb && s.charCodeAt(i + 1) <= 0xdfff
}
function cutText(value, max) {
  const s = String(value)
  if (s.length <= max) return s
  let end = max
  const high = i => i >= 0 && s.charCodeAt(i) >= 0xd800 && s.charCodeAt(i) <= 0xdbff
  if (high(end - 1)) end--
  while (end > 0 && (isJoinerAt(s, end) || s.charCodeAt(end - 1) === 0x200d)) {
    end--
    if (high(end - 1)) end--
  }
  return s.slice(0, end)
}

// 把注释正文整理成可读原文：去掉收尾标记、装饰符号和待办前缀，压缩空白并截断。
// decor=false 用于任务清单正文，避免把「#123」这类编号当成注释装饰删掉。
function cleanBody(raw, decor = true) {
  let s = String(raw).replace(CTRL, '').replace(TRAIL_CLOSE, '').trim()
  s = s.replace(/[ \t\u00a0\u3000]+/g, ' ')
  if (decor) s = s.replace(LEAD_DECOR, '')
  s = s.trim()
  const m = MARKER.exec(s)
  if (m) s = s.slice(m.index + m[0].length).replace(/^[\s:：\-—–,，.。;；!！?？]+/, '').trim()
  return cutText(s, MAX_TEXT).trim()
}

function kindOf(word) {
  return KIND[String(word).toLowerCase()] || 'todo'
}

// 逐字符扫描一行，产出本行出现的注释片段。state 跨行保存块注释、字符串、heredoc 状态。
// 全程单层循环、无嵌套量词，不存在灾难性回溯。
function scanLine(line, style, state, out) {
  if (state.heredoc) {
    const body = state.heredocDash ? line.replace(/^\t+/, '') : line
    if (body.trim() === state.heredoc) state.heredoc = null
    return
  }
  if (state.block) {
    const end = line.indexOf(state.block)
    if (end < 0) { out.push(line); return }
    out.push(line.slice(0, end))
    state.block = null
    scanLine(line.slice(end + state.blockCloseLen), style, state, out)
    return
  }
  const n = line.length
  let i = 0
  while (i < n) {
    const ch = line[i]
    let opened = false
    for (const [open, close] of style.blocks) {
      if (line.startsWith(open, i)) {
        const end = line.indexOf(close, i + open.length)
        if (end < 0) {
          out.push(line.slice(i + open.length))
          state.block = close
          state.blockCloseLen = close.length
          return
        }
        out.push(line.slice(i + open.length, end))
        i = end + close.length
        opened = true
        break
      }
    }
    if (opened) continue
    if (style.rem && (i === 0 || /[\s&|]/.test(line[i - 1])) && /^rem\b/i.test(line.slice(i, i + 4))) {
      out.push(line.slice(i + 3))
      return
    }
    let lineToken = null
    for (const token of style.line) {
      if (line.startsWith(token, i)) { lineToken = token; break }
    }
    if (lineToken) { out.push(line.slice(i + lineToken.length)); return }
    if (style.heredoc && ch === '<' && line[i + 1] === '<') {
      const m = /^<<(-?)[ \t]*(['"`]?)([A-Za-z_][\w.-]{0,60})\2/.exec(line.slice(i))
      if (m) {
        state.heredoc = m[3]
        state.heredocDash = m[1] === '-'
        return
      }
    }
    if (style.quotes && (ch === '"' || ch === "'" || ch === '`')) {
      const triple = style.triple && line.startsWith(ch.repeat(3), i)
      const delim = triple ? ch.repeat(3) : ch
      const multi = triple || ch === '`'
      let j = i + delim.length
      let closed = false
      while (j < n) {
        if (line[j] === '\\' && !triple) { j += 2; continue }
        if (line.startsWith(delim, j)) { j += delim.length; closed = true; break }
        j++
      }
      if (closed) { i = j; continue }
      if (multi) { state.string = delim; return }
      state.string = null
      return
    }
    i++
  }
  state.string = null
}

function fenceChange(line, fence) {
  const m = FENCE.exec(line)
  if (!m) return fence
  const run = m[1]
  const ch = run[0]
  if (!fence) return { ch, len: run.length }
  if (ch === fence.ch && run.length >= fence.len && !m[2].trim()) return null
  return fence
}

export function extractSignals(path, text) {
  if (typeof text !== 'string' || !text) return []
  const label = languageOf(path)
  const style = STYLE_BY_LABEL[label] || SLASH_HASH
  const prose = style === PROSE
  const org = label === 'Org'
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const out = []
  const seen = new Set()
  const state = { block: null, blockCloseLen: 0, string: null, heredoc: null, heredocDash: false }
  let fence = null
  let budget = FILE_SCAN
  const push = (kind, line, raw, decor = true) => {
    if (out.length >= MAX_SIGNALS) return false
    const body = cleanBody(raw, decor)
    if (!body) return true
    const key = line + '\u0000' + body
    if (seen.has(key)) return true
    seen.add(key)
    out.push({ kind, line, text: body })
    return out.length < MAX_SIGNALS
  }
  for (let i = 0; i < lines.length; i++) {
    if (budget <= 0 || out.length >= MAX_SIGNALS) break
    const raw = lines[i]
    budget -= raw.length + 1
    const line = cutText(raw, LINE_SCAN)
    const no = i + 1
    if (prose) {
      const next = fenceChange(line, fence)
      if (next !== fence || fence) { fence = next; continue }
      const task = TASK.exec(line)
      if (task) {
        // 未勾选的复选框里是一个空格，去掉空白后才是空串；x/X/✓/✔ 才算已完成。
        if (!task[1].trim()) {
          const m = MARKER.exec(task[2])
          push(m ? kindOf(m[1]) : 'todo', no, task[2], false)
        }
        continue
      }
      if (org) {
        const head = ORG_HEAD.exec(line)
        if (head) { push(kindOf(head[1]), no, head[2], false); continue }
      }
    }
    const segs = []
    if (state.string) {
      const delim = state.string
      const end = line.indexOf(delim)
      if (end < 0) continue
      state.string = null
      scanLine(line.slice(end + delim.length), style, state, segs)
    } else {
      scanLine(line, style, state, segs)
    }
    for (const seg of segs) {
      const m = MARKER.exec(seg)
      if (m && !push(kindOf(m[1]), no, seg)) break
    }
  }
  return out
}

function parseJson(text) {
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

function stripMarkdown(value) {
  return String(value)
    .replace(/!\[[^\]\n]{0,200}\]\([^)\n]{0,400}\)/g, '')
    .replace(/!\[[^\]\n]{0,200}\]\[[^\]\n]{0,200}\]/g, '')
    .replace(/\[([^\]\n]{0,300})\]\([^)\n]{0,400}\)/g, '$1')
    .replace(/\[([^\]\n]{0,300})\]\[[^\]\n]{0,200}\]/g, '$1')
    .replace(/<[^>\n]{0,300}>/g, '')
    .replace(/`{1,3}([^`\n]{0,300})`{1,3}/g, '$1')
    .replace(/(\*\*|__)([^*_\n]{0,300})\1/g, '$2')
    .replace(/(\*|_)([^*_\n]{0,300})\1/g, '$2')
    .replace(/~~([^~\n]{0,300})~~/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/https?:\/\/[^\s<>()\[\]"']+/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
}

function tidy(value) {
  return String(value ?? '').replace(CTRL, '').replace(/[ \t\u00a0\u3000]+/g, ' ').trim()
}

function isBadge(line) {
  const s = line.trim()
  if (!s) return true
  if (/shields\.io|badge\.fury|badgen\.net|img\.shields|travis-ci|circleci|coveralls|codecov|appveyor|github\.com\/[^)\s]+\/workflows\/[^)\s]+\/badge/i.test(s)) return true
  const rest = s
    .replace(/!\[[^\]\n]{0,200}\]\([^)\n]{0,400}\)/g, '')
    .replace(/\[[^\]\n]{0,200}\]\([^)\n]{0,400}\)/g, '')
    .replace(/!\[[^\]\n]{0,200}\]\[[^\]\n]{0,200}\]/g, '')
    .replace(/\[[^\]\n]{0,200}\]\[[^\]\n]{0,200}\]/g, '')
    .replace(/<[^>\n]{0,300}>/g, '')
    .replace(/[\s|·•\-–—:：,，.。]/g, '')
  return rest.length === 0
}

// 从 README 开头取第一段正文；跳过前置元数据、徽章、代码围栏、目录和引用块。
function readmeSummary(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n')
  let i = 0
  if (/^---[ \t]*$/.test(lines[0] || '')) {
    i = 1
    while (i < lines.length && !/^(---|\.\.\.)[ \t]*$/.test(lines[i])) i++
    i++
  }
  let fence = null
  let inComment = false
  let skipBlock = false
  const parts = []
  for (; i < lines.length; i++) {
    const raw = lines[i]
    const line = cutText(raw, 4000)
    const trimmed = line.trim()
    if (inComment) {
      if (trimmed.includes('-->')) inComment = false
      continue
    }
    if (fence) {
      const next = fenceChange(line, fence)
      if (next !== fence) fence = null
      continue
    }
    const opened = fenceChange(line, null)
    if (opened) { fence = opened; continue }
    if (trimmed.startsWith('<!--')) {
      if (!trimmed.includes('-->')) inComment = true
      continue
    }
    if (!trimmed) {
      if (parts.length) break
      skipBlock = false
      continue
    }
    if (skipBlock) {
      if (/^\s/.test(line)) continue
      skipBlock = false
    }
    if (/^\.{2}\s/.test(trimmed)) { skipBlock = true; continue }
    if (/^:[^:\n]{1,40}:[ \t]/.test(trimmed)) continue
    if (isBadge(trimmed)) continue
    if (/^#{1,6}[ \t]/.test(trimmed)) continue
    if (/^(?:[-*+][ \t]|\d{1,9}[.)][ \t]|>|\||=+$|-+$|~+$|\[!\[)/.test(trimmed)) continue
    if (/^!?\[[^\]\n]{0,200}\]:/.test(trimmed)) continue
    const cleaned = tidy(stripMarkdown(trimmed))
    if (!cleaned) continue
    parts.push(cleaned)
    if (parts.join(' ').length >= MAX_SUMMARY) break
  }
  return parts.join(' ').trim()
}

function manifestDescription(text) {
  const m = /^[ \t]*description[ \t]*=[ \t]*("""([\s\S]{0,600}?)"""|'''([\s\S]{0,600}?)'''|"((?:[^"\\\n]|\\.){0,600})"|'((?:[^'\\\n]|\\.){0,600})')[ \t]*$/m.exec(String(text))
  if (!m) return ''
  return m[2] ?? m[3] ?? m[4] ?? m[5] ?? ''
}

function summarize(files) {
  const readmes = files.filter(f => !f.path.includes('/') && /^readme(?:[.\-]|$)/i.test(baseName(f.path)))
  readmes.sort((a, b) => a.path.localeCompare(b.path))
  for (const f of readmes) {
    const s = tidy(readmeSummary(f.text))
    const cut = cutText(s, MAX_SUMMARY).trim()
    if (cut) return cut
  }
  const pkg = files.find(f => f.path.toLowerCase() === 'package.json')
  if (pkg) {
    const json = parseJson(pkg.text)
    if (json && typeof json.description === 'string') {
      const s = cutText(tidy(stripMarkdown(json.description)), MAX_SUMMARY).trim()
      if (s) return s
    }
  }
  const composer = files.find(f => f.path.toLowerCase() === 'composer.json')
  if (composer) {
    const json = parseJson(composer.text)
    if (json && typeof json.description === 'string') {
      const s = cutText(tidy(stripMarkdown(json.description)), MAX_SUMMARY).trim()
      if (s) return s
    }
  }
  for (const name of ['pyproject.toml', 'cargo.toml', 'pubspec.yaml']) {
    const f = files.find(x => x.path.toLowerCase() === name)
    if (!f) continue
    const s = cutText(tidy(manifestDescription(f.text)), MAX_SUMMARY).trim()
    if (s) return s
  }
  return ''
}

function countLanguages(paths) {
  const counts = new Map()
  for (const p of paths) {
    const label = languageOf(p)
    counts.set(label, (counts.get(label) || 0) + 1)
  }
  return counts
}

function dependencyNames(text) {
  const names = new Set()
  const block = /\bdependencies[ \t]*=[ \t]*\[([\s\S]{0,4000}?)\]/.exec(text)
  if (block) {
    for (const m of block[1].matchAll(/["']([^"'\n]{1,80})["']/g)) {
      const name = m[1].split(/[<>=!~;\[\s@]/)[0].trim().toLowerCase()
      if (name) names.add(name)
    }
  }
  const poetry = /\[tool\.poetry\.dependencies\]([\s\S]{0,4000}?)(?=\n\[|$)/.exec(text)
  if (poetry) {
    for (const m of poetry[1].matchAll(/^[ \t]*([A-Za-z0-9_.\-]{1,80})[ \t]*=/gm)) {
      const name = m[1].toLowerCase()
      if (name !== 'python') names.add(name)
    }
  }
  return names
}

function requirementNames(text) {
  const names = new Set()
  for (const raw of String(text).split(/\r\n?|\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('-')) continue
    const m = /^([A-Za-z0-9][A-Za-z0-9_.\-]{0,80})/.exec(line)
    if (m) names.add(m[1].toLowerCase())
  }
  return names
}

function inferStack(ctx) {
  const cand = new Map()
  const add = (name, score) => {
    if (!name) return
    const prev = cand.get(name)
    if (prev === undefined || score > prev) cand.set(name, score)
  }
  const langScore = label => 80 + Math.min(9, ctx.counts.get(label) || 0)
  const { root, counts, pkg, rootText } = ctx
  const has = name => root.has(name)
  const any = re => { for (const p of ctx.paths) if (re.test(p)) return true; return false }

  const lockPm = LOCK_PM.find(([name]) => has(name))
  const node = has('package.json') || counts.get('JavaScript') || counts.get('TypeScript') ||
    counts.get('JSX') || counts.get('TSX') || counts.get('Vue') || counts.get('Svelte')
  if (node) {
    add('Node.js', has('package.json') ? 100 : langScore('JavaScript'))
    let pm = lockPm ? lockPm[1] : null
    if (!pm && pkg && typeof pkg.packageManager === 'string') {
      const m = /^(npm|yarn|pnpm|bun)@/.exec(pkg.packageManager)
      if (m) pm = { npm: 'npm', yarn: 'Yarn', pnpm: 'pnpm', bun: 'Bun' }[m[1]]
    }
    if (pm) add(pm, 96)
    else if (has('package.json')) add('npm', 84)
    const deps = new Set()
    if (pkg) {
      for (const key of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
        const group = pkg[key]
        if (group && typeof group === 'object') for (const name of Object.keys(group)) deps.add(name.toLowerCase())
      }
    }
    for (const name of deps) if (JS_LIBS[name]) add(JS_LIBS[name], 90)
    if (has('tsconfig.json') || counts.get('TypeScript') || counts.get('TSX')) add('TypeScript', langScore('TypeScript'))
    if (counts.get('JavaScript') || counts.get('JSX')) add('JavaScript', langScore('JavaScript'))
    if (has('vite.config.js') || has('vite.config.ts') || has('vite.config.mjs')) add('Vite', 86)
    if (has('next.config.js') || has('next.config.mjs') || has('next.config.ts')) add('Next.js', 90)
    if (has('nuxt.config.js') || has('nuxt.config.ts')) add('Nuxt', 90)
    if (has('svelte.config.js')) add('SvelteKit', 86)
    if (has('astro.config.mjs') || has('astro.config.ts')) add('Astro', 90)
    if (has('tailwind.config.js') || has('tailwind.config.ts') || has('tailwind.config.cjs')) add('Tailwind CSS', 86)
    if (has('webpack.config.js')) add('Webpack', 86)
    if (has('rollup.config.js') || has('rollup.config.mjs')) add('Rollup', 86)
    if (has('deno.json') || has('deno.jsonc')) add('Deno', 96)
  }

  const pyproject = rootText('pyproject.toml')
  const pyManifest = has('pyproject.toml') || has('setup.py') || has('setup.cfg') || has('pipfile') ||
    has('environment.yml') || [...root].some(n => /^requirements[\w.\-]*\.txt$/.test(n))
  if (pyManifest || counts.get('Python')) {
    add('Python', pyManifest ? 100 : langScore('Python'))
    const deps = new Set()
    if (pyproject) {
      for (const n of dependencyNames(pyproject)) deps.add(n)
      if (/\[tool\.poetry\]/.test(pyproject)) add('Poetry', 96)
      if (/\[tool\.pdm\]/.test(pyproject)) add('PDM', 96)
      if (/\[tool\.uv\]/.test(pyproject) || has('uv.lock')) add('uv', 96)
      if (/\[build-system\][\s\S]{0,400}?setuptools/.test(pyproject)) add('setuptools', 86)
    }
    for (const name of root) {
      if (/^requirements[\w.\-]*\.txt$/.test(name)) for (const n of requirementNames(rootText(name))) deps.add(n)
    }
    for (const n of deps) if (PY_LIBS[n]) add(PY_LIBS[n], 90)
    if (has('poetry.lock')) add('Poetry', 96)
    if (has('pipfile.lock')) add('Pipenv', 96)
    if (has('manage.py')) add('Django', 90)
    if (counts.get('Jupyter') || deps.has('jupyter') || deps.has('jupyterlab') || deps.has('notebook')) add('Jupyter', 88)
  }

  const cargo = rootText('cargo.toml')
  if (has('cargo.toml') || counts.get('Rust')) {
    add('Rust', has('cargo.toml') ? 100 : langScore('Rust'))
    add('Cargo', 96)
    if (cargo) for (const [name, label] of Object.entries(RUST_LIBS)) {
      if (new RegExp('(?:^|\\n)[ \\t]*' + name + '[ \\t]*=', 'm').test(cargo)) add(label, 90)
    }
  }

  const gomod = rootText('go.mod')
  if (has('go.mod') || counts.get('Go')) {
    add('Go', has('go.mod') ? 100 : langScore('Go'))
    if (gomod) for (const [path, label] of GO_LIBS) if (gomod.includes(path)) add(label, 90)
  }

  const jvmText = rootText('pom.xml') + '\n' + rootText('build.gradle') + '\n' + rootText('build.gradle.kts')
  if (has('pom.xml') || has('build.gradle') || has('build.gradle.kts') || counts.get('Java') || counts.get('Kotlin') || counts.get('Scala')) {
    if (counts.get('Kotlin') || has('build.gradle.kts')) add('Kotlin', langScore('Kotlin'))
    if (counts.get('Java') || has('pom.xml') || has('build.gradle')) add('Java', has('pom.xml') || has('build.gradle') ? 100 : langScore('Java'))
    if (counts.get('Scala')) add('Scala', langScore('Scala'))
    if (has('pom.xml')) add('Maven', 96)
    if (has('build.gradle') || has('build.gradle.kts')) add('Gradle', 96)
    if (/spring-boot/.test(jvmText)) add('Spring Boot', 90)
    if (/quarkus/.test(jvmText)) add('Quarkus', 90)
    if (/micronaut/.test(jvmText)) add('Micronaut', 90)
    if (/com\.android/.test(jvmText)) add('Android', 90)
  }

  const gemfile = rootText('gemfile')
  if (has('gemfile') || counts.get('Ruby')) {
    add('Ruby', has('gemfile') ? 100 : langScore('Ruby'))
    if (has('gemfile.lock')) add('Bundler', 96)
    if (/gem\s+['"]rails['"]/.test(gemfile)) add('Ruby on Rails', 90)
    if (/gem\s+['"]sinatra['"]/.test(gemfile)) add('Sinatra', 90)
  }

  const composer = parseJson(rootText('composer.json'))
  if (has('composer.json') || counts.get('PHP')) {
    add('PHP', has('composer.json') ? 100 : langScore('PHP'))
    if (has('composer.lock')) add('Composer', 96)
    const req = composer && composer.require && typeof composer.require === 'object' ? Object.keys(composer.require) : []
    for (const name of req) {
      if (name === 'laravel/framework') add('Laravel', 90)
      if (name === 'symfony/framework-bundle' || name === 'symfony/symfony') add('Symfony', 90)
    }
  }

  const csproj = [...root].find(n => /\.(csproj|fsproj|sln)$/.test(n))
  if (csproj || counts.get('C#') || counts.get('F#')) {
    if (counts.get('C#') || /\.csproj$|\.sln$/.test(csproj || '')) add('C#', csproj ? 100 : langScore('C#'))
    if (counts.get('F#') || /\.fsproj$/.test(csproj || '')) add('F#', csproj ? 100 : langScore('F#'))
    add('.NET', 96)
    if (/Microsoft\.NET\.Sdk\.Web|AspNetCore/.test(rootText(csproj || ''))) add('ASP.NET Core', 90)
  }

  if (counts.get('C')) add('C', langScore('C'))
  if (counts.get('C++')) add('C++', langScore('C++'))
  if (has('cmakelists.txt')) add('CMake', 96)

  if (has('_config.yml') && /theme|jekyll/.test(rootText('_config.yml'))) add('Jekyll', 96)
  if (has('hugo.toml') || has('hugo.yaml') || has('config.toml') && /theme/.test(rootText('config.toml'))) add('Hugo', 96)
  if (has('.hexo.yml') || has('_config.next.yml')) add('Hexo', 90)
  if (has('mkdocs.yml') || has('mkdocs.yaml')) add('MkDocs', 96)
  const confPy = ctx.paths.find(p => /(^|\/)conf\.py$/.test(p))
  if (confPy && /sphinx/i.test(ctx.textOf(confPy))) add('Sphinx', 90)
  if (has('docusaurus.config.js') || has('docusaurus.config.ts')) add('Docusaurus', 96)

  if (counts.get('TeX')) add('LaTeX', langScore('TeX'))
  if (counts.get('BibTeX')) add('BibTeX', 86)
  if (counts.get('Markdown') || counts.get('MDX')) add('Markdown', langScore('Markdown'))
  if (counts.get('reStructuredText')) add('reStructuredText', langScore('reStructuredText'))
  if (counts.get('AsciiDoc')) add('AsciiDoc', langScore('AsciiDoc'))
  if (counts.get('Org')) add('Org', langScore('Org'))
  if (counts.get('文档')) add('Word 文档', 86)
  if (counts.get('演示文稿')) add('PowerPoint', 86)
  if (counts.get('表格')) add('表格数据', 86)
  if (counts.get('PDF')) add('PDF', 86)
  if (counts.get('Jupyter') && !cand.has('Jupyter')) add('Jupyter', 88)
  if (counts.get('R')) add('R', langScore('R'))
  if (counts.get('Julia')) add('Julia', langScore('Julia'))
  if (counts.get('Lua')) add('Lua', langScore('Lua'))
  if (counts.get('Shell')) add('Shell', langScore('Shell'))
  if (counts.get('SQL')) add('SQL', langScore('SQL'))

  if (has('dockerfile') || has('docker-compose.yml') || has('docker-compose.yaml') || has('compose.yaml')) add('Docker', 86)
  if (any(/^\.github\/workflows\/[^/]+\.ya?ml$/)) add('GitHub Actions', 60)

  return [...cand.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_STACK)
    .map(([name]) => name)
}

// 命令一律来自固定白名单，只引用已存在的脚本名或生态惯例，绝不拼入脚本正文或文件内容。
function inferCommands(ctx) {
  const { root, pkg } = ctx
  const has = name => root.has(name)
  const out = []
  const add = (label, command) => { if (out.length < MAX_COMMANDS) out.push({ label, command }) }
  const scripts = pkg && pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : null
  const lockPm = LOCK_PM.find(([name]) => has(name))
  let pm = lockPm ? lockPm[1] : null
  if (!pm && pkg && typeof pkg.packageManager === 'string') {
    const m = /^(npm|yarn|pnpm|bun)@/.exec(pkg.packageManager)
    if (m) pm = { npm: 'npm', yarn: 'Yarn', pnpm: 'pnpm', bun: 'Bun' }[m[1]]
  }
  if (!pm && pkg) pm = 'npm'
  if (pm) {
    const run = PM_COMMAND[pm]
    // npm 的 start/test 用官方短写，dev/build 仍走 npm run；yarn/pnpm 直接跟脚本名，bun 用 bun run。
    const script = name => {
      if (pm === 'npm') return name === 'start' || name === 'test' ? `npm ${name}` : `npm run ${name}`
      if (pm === 'Bun') return `bun run ${name}`
      return `${run} ${name}`
    }
    add('安装依赖', `${run} install`)
    if (scripts) {
      if (typeof scripts.dev === 'string') add('启动开发服务', script('dev'))
      else if (typeof scripts.start === 'string') add('启动', script('start'))
      if (typeof scripts.build === 'string') add('构建', script('build'))
      if (typeof scripts.test === 'string') add('运行测试', script('test'))
    }
  }
  if (has('cargo.toml')) {
    add('构建', 'cargo build')
    add('运行', 'cargo run')
    add('运行测试', 'cargo test')
  }
  if (has('go.mod')) {
    add('运行', 'go run .')
    add('构建', 'go build ./...')
    add('运行测试', 'go test ./...')
  }
  if (has('makefile') || has('gnumakefile')) {
    add('构建', 'make')
    add('运行测试', 'make test')
  }
  if ([...root].some(n => /\.(csproj|fsproj|sln)$/.test(n))) {
    add('运行', 'dotnet run')
    add('构建', 'dotnet build')
    add('运行测试', 'dotnet test')
  }
  const pyproject = ctx.rootText('pyproject.toml')
  if (pyproject && /\[tool\.poetry\]/.test(pyproject)) {
    add('安装依赖', 'poetry install')
    if (/\bpytest\b/.test(pyproject)) add('运行测试', 'poetry run pytest')
  }
  if (has('manage.py')) add('启动开发服务', 'python manage.py runserver')
  if (has('hugo.toml') || has('hugo.yaml')) {
    add('启动预览', 'hugo server')
    add('构建站点', 'hugo')
  }
  if (has('_config.yml') && /theme|jekyll/.test(ctx.rootText('_config.yml'))) add('启动预览', 'bundle exec jekyll serve')
  if (has('mkdocs.yml') || has('mkdocs.yaml')) add('启动预览', 'mkdocs serve')
  return out.slice(0, MAX_COMMANDS)
}

export function describeProject(files) {
  const empty = { summary: '', stack: [], commands: [] }
  if (!Array.isArray(files) || files.length === 0) return empty
  const list = []
  for (const item of files.slice(0, MAX_FILES)) {
    if (!item || typeof item.path !== 'string') continue
    const path = normPath(item.path)
    if (!path) continue
    list.push({ path, text: typeof item.text === 'string' ? item.text : '' })
  }
  if (!list.length) return empty
  const rootFiles = list.filter(f => !f.path.includes('/'))
  const root = new Set(rootFiles.map(f => f.path.toLowerCase()))
  const rootMap = new Map(rootFiles.map(f => [f.path.toLowerCase(), f.text]))
  const paths = list.map(f => f.path)
  const allMap = new Map(list.map(f => [f.path.toLowerCase(), f.text]))
  const ctx = {
    root, paths, counts: countLanguages(paths),
    pkg: parseJson(rootMap.get('package.json') || ''),
    rootText: name => rootMap.get(name) || '',
    textOf: path => allMap.get(path.toLowerCase()) || ''
  }
  return {
    summary: summarize(rootFiles),
    stack: inferStack(ctx),
    commands: inferCommands(ctx)
  }
}