import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { lstat, realpath } from 'node:fs/promises'
import path from 'node:path'
import { LIMITS, cleanText, excluded, redact } from './scope.mjs'

const run = promisify(execFile)
const EMPTY = { available: false, branch: '', commits: [], changes: [], total: 0, warning: '' }
const label = (v, n = 160) => cleanText(redact(v), n).trim()
function gitEnv() {
  const env = { ...process.env }
  for (const key in env) if (/^(?:GIT_|SSH_|PAGER$|EDITOR$|LESS$)/i.test(key)) delete env[key]
  return { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '',
    GIT_NO_REPLACE_OBJECTS: '1', GIT_LFS_SKIP_SMUDGE: '1', GIT_PAGER: '', LC_ALL: 'C' }
}
// 传入固定参数数组，只读本地仓库。进程工作目录不切换到导入的项目。
async function git(root, ...args) {
  const opts = ['--no-pager','--no-optional-locks','-C',root,
    '-c','core.fsmonitor=false','-c','core.untrackedCache=false','-c','core.hooksPath=',
    '-c','core.quotePath=false','-c','status.showStash=false','-c','log.showSignature=false',
    '-c','diff.external=','-c','submodule.recurse=false','-c','maintenance.auto=false',
    '-c','gc.auto=0','-c','core.preloadIndex=false','-c','core.attributesfile=','-c','core.excludesfile=']
  const { stdout } = await run('git', [...opts, ...args], { shell: false, env: gitEnv(),
    timeout: 7500, maxBuffer: 8 * 1024 * 1024, windowsHide: true, encoding: 'utf8' })
  return stdout
}
export function parseStatus(raw) {
  const parts = raw.split('\0')
  const changes = []
  for (let i=0; i < parts.length; i++) {
    const row = parts[i]
    if (row.length < 4) continue
    const xy = row.slice(0,2), file = row.slice(3)
    const previous = /[RC]/.test(xy) ? parts[++i] : ''
    if (excluded(file)) continue
    let status = 'modified'
    if (['DD','AU','UD','UA','DU','AA','UU'].includes(xy)) status = 'conflict'
    else if (xy === '??') status = 'untracked'
    else if (xy.includes('D')) status = 'deleted'
    else if (xy.includes('R')) status = 'renamed'
    else if (xy.includes('A') || xy.includes('C')) status = 'added'
    changes.push({ path: file, status, staged: xy[0] !== ' ' && xy[0] !== '?',
      ...(previous && !excluded(previous) ? { previous } : {}) })
  }
  return changes
}
export function parseLog(raw) {
  const parts = raw.split('\0'), out = []
  for (let i=0; i+2<parts.length; i+=3) {
    const hash = parts[i].trim(), time = Number(parts[i+1])*1000
    if (!/^[a-f0-9]{4,64}$/.test(hash) || !(time > 0 && time < 8640000000000000)) continue
    out.push({ hash: hash.slice(0,9), time, title: label(parts[i+2],200) || '无标题提交' })
  }
  return out
}
export async function repository(root,skip=()=>false,preview=false) {
  const dot = path.join(root, '.git')
  try {
    const stat = await lstat(dot)
    if (!stat.isDirectory() || stat.isSymbolicLink() || await realpath(dot) !== dot) {
      return { git: { ...EMPTY, warning: '外部 Git 目录或工作树，仅按文件夹读取。' } }
    }
  } catch (e) {
    return { git: { ...EMPTY, warning: e.code === 'ENOENT' ? '' : '未能读取 Git 目录。' } }
  }
  try {
    // 不解析带外部过滤程序、其他配置文件或重定向工作树的仓库。
    const cfg = await git(root,'config','--local','--no-includes','--name-only','--list')
    if (cfg.split(/\r?\n/).some(k=>/^(?:include(?:if)?\.|filter\.|core\.(?:worktree|bareexternal)|extensions\.partialclone|diff\..*\.(?:command|textconv)|remote\..*\.promisor)/i.test(k)))
      return { git: { ...EMPTY, warning: '检测到外部 Git 配置，仅按文件夹读取。' } }
    const raw = await git(root, 'ls-files', '--cached', '--others', '--exclude-standard', '-z')
    const allowed = new Set(raw.split('\0').filter(x=> x && !excluded(x) && !skip(x)))
    if(preview)return {allowed,git:{...EMPTY,available:true}}
    const [head, log, status] = await Promise.allSettled([
      git(root,'symbolic-ref','--quiet','--short','HEAD'),
      git(root,'log','--no-color','--no-show-signature','--no-ext-diff','--no-textconv','-z',
        '--max-count='+LIMITS.commits,'--format=%h%x00%ct%x00%s'),
      git(root,'status','--porcelain=v1','--untracked-files=all','--ignore-submodules=all','-z')
    ])
    const commits = parseLog(log.value || '')
    const changes = parseStatus(status.value || '').filter(row=>!skip(row.path))
    for(const row of changes)if(row.previous&&skip(row.previous))delete row.previous
    const warning = status.status !== 'fulfilled' ? '未能获取工作区状态。' :
      log.status !== 'fulfilled' && !/does not have any commits|bad default revision/i.test(log.reason?.stderr||'') ? '提交历史不可用。' : ''
    return { allowed, git: { available: true, branch: label(head.value,100) || ('分离 HEAD ' + (commits[0]?.hash || '')),
      commits, changes: changes.slice(0,LIMITS.changes), total: changes.length, warning } }
  } catch (e) {
    return { git: { ...EMPTY, warning: e.code === 'ENOENT' ? '未找到 Git，已按文件夹读取。' : 'Git 读取受限，已按文件夹读取。' } }
  }
}
