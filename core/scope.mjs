// 浏览器版与桌面版共用的读取边界。只有明确允许的文本文件才会被解析。
export const LIMITS = Object.freeze({
  files: 6000, entries: 24000, depth: 16, fileBytes: 256 * 1024, textBytes: 12 * 1024 * 1024,
  signals: 250, changes: 350, commits: 70
})
const omitted = new Set(('node_modules bower_components jspm_packages coverage target dist dist-ssr build out bin obj tmp temp cache logs ' +
  'venv __pycache__ site-packages vendor pods deriveddata __macosx system32 windows appdata programdata $recycle.bin ' +
  'desktop.ini thumbs.db .git .svn .idea .vs .next .nuxt .parcel-cache .pytest_cache .tox .venv .vscode .ssh .aws ' +
  'credentials secrets private keys secret __snapshots__').split(' '))
const privateExt = /\.(?:env|pem|p[17]|key|cer|der|crt|pfx|p12|asc|kdbx?|sqlite3?|db|log|bak|ovpn|jks|keystore|gpg|ppk|tfstate|sql|dump|har|session|token|password|credentials)(?:$|\.)/i
const privateName = /^(?:id_(?:rsa|dsa|ecdsa|ed25519)|env|passwords?|passwd|private|secrets?|credentials?|tokens?|auth|kubeconfig|netrc|(?:local|prod(?:uction)?|dev(?:elopment)?)?\.?env|access[_-]?keys?|api[_-]?keys?|service[_-]?account|google-services|client[_-]?secret|settings\.local|config\.local)(?:[_. -]|$)/i
const sourceExt = /\.(?:[cm]?[jt]sx?|vue|astro|svelte|css|scss|less|sass|html?|pyw?|rb|php|go|rs|cpp|cc|cxx|c|cs|h|hpp|hh|java|scala|kt[s]?|swift|dart|exs?|clj|sh|bash|zsh|r|jl|lua|ps1|tex|md|mdx|markdown|org|txt|rst|adoc|toml|gradle|yaml|yml|xml|m|mm|fs|fsx|erl|hs|zig|nim|vim|groovy|d|ipynb|vb|gql|graphql)$/i
const special = /^(?:readme(?:\.[\w-]+)?|gemfile|rakefile|dockerfile|makefile|cmakelists\.txt|package\.json|composer\.json|go\.(?:mod|sum)|requirements[\w.-]*\.txt|cargo\.toml|deno\.json|tsconfig\.json|pubspec\.yaml|pom\.xml|pyproject\.toml)$/i
export function hiddenPart(name) {
  return !name || name.startsWith('.') || name.startsWith('~') || omitted.has(name.toLowerCase()) ||
    privateName.test(name) || privateExt.test(name) || /(?:^|[-_. ])(?:credentials?|secrets?|passwords?|tokens?|private[-_]?key)(?:$|[-_. ])/i.test(name) ||
    /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name) || name.length > 225
}
export function excluded(path) {
  return typeof path !== 'string' || path.length > 520 || /[:\\]/.test(path) || path.split('/').some(hiddenPart)
}
export function canRead(path, size) {
  if (size > LIMITS.fileBytes || size < 0 || excluded(path) || /\.min\.|\.bundle\.|\.generated\.|\.lock$|\.ipynb$/i.test(path)) return false
  return sourceExt.test(path) || special.test(path)
}
export function importance(path) {
  if (special.test(path)) return 0
  if (!path.includes('/')) return 1
  if (/^(src|app|docs|lib|packages)\//i.test(path)) return 2
  return 3
}
export function cleanText(value, max = 500) {
  const text = String(value ?? '').replace(/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, max)
  // 脱敏占位符会改变长度，最终裁剪时也要保护末尾的代理对。
  return text.replace(/[\ud800-\udbff]$/, '')
}
export function redact(value) {
  // 按规则遮盖常见的凭据。自由文本仍需要用户通读。
  return String(value ?? '')
    .replace(/(?:-----BEGIN [^-\n]{0,64}PRIVATE KEY-----)[\s\S]*?(?:-----END [^-\n]{0,64}PRIVATE KEY-----|$)/gi, '[私钥已隐藏]')
    .replace(/\b(?:sk-[\w-]{12,}|gh[pousr]_[\w-]{12,}|github_pat_[\w-]{10,}|AKIA[A-Z0-9]{16}|xox[baprs]-[\w-]{10,}|AIza[\w-]{30,}|eyJ[\w-]{6,}\.[\w-]{5,}\.[\w-]{5,})/g, '[凭据已隐藏]')
    .replace(/(https?:\/\/)[^\s/@]{1,100}:[^\s/@]{1,200}@/gi,'$1[认证信息已隐藏]@')
    .replace(/(["']?(?:[\w-]{0,32}[_-])?(?:api[_-]?key|access[_-]?key|secret|token|passwd|password|authorization|密码|密钥)["']?\s*(?:[:=：]\s*|\bis\s+)(?:bearer\s+)?)(?:"[^"\n]*"|'[^'\n]*'|[^\s,，;；]+)/gi, '$1[已隐藏]')
    .replace(/(\bbearer\s+)[a-z\d._~+/=-]{8,}/gi, '$1[已隐藏]')
}
export function newReport() {
  return { skipped: 0, customSkipped: 0, errors: 0, sampled: 0, textBytes: 0, limited: false, textLimited: false, signalLimited: false }
}
export function utf8(bytes) {
  if (bytes.includes(0)) return ''
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  catch { return '' }
}
