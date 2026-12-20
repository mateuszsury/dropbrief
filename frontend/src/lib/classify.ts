// Decides what pasted text is, so it lands in the right block.

export type PasteKind = 'url' | 'error' | 'code' | 'text'

const URL_RE = /^https?:\/\/[^\s<>"]+$/i

const ERROR_PATTERNS: RegExp[] = [
  /Traceback \(most recent call last\)/,
  /^\s*at\s+[\w$.<>\[\]]+\s*\(.*:\d+(:\d+)?\)\s*$/m, // JS / Java stack frame
  /^\s*at\s+.+:\d+:\d+\s*$/m,
  /^\s*File ".+", line \d+/m, // Python
  /\b(?:Uncaught|Unhandled)\b.*(?:Error|Exception|Rejection)/,
  /^\s*(?:\w+\.)*\w*(?:Error|Exception)(?::|\s*$)/m,
  /^panic: /m, // Go
  /^goroutine \d+ \[/m,
  /^error(?:\[E\d+\])?: /m, // Rust, compilers
  /^\s*(?:npm|pnpm|yarn) ERR!/m,
  /\bERR_[A-Z_]+\b/,
  /^(?:FATAL|CRITICAL|ERROR)\b/m,
  /\[(?:ERROR|FATAL)\]/,
  /\bexit (?:code|status) [1-9]\d*\b/i,
  /\bSegmentation fault\b/,
  /^\s*\d+\s*\|\s.*\n\s*\|\s*\^/m, // compiler caret line
  /\bHTTP\/\d(?:\.\d)? [45]\d\d\b|\bstatus(?: code)?:? [45]\d\d\b/i,
]

const CODE_START =
  /^\s*(?:import|export|from|const|let|var|function|def|class|interface|type|enum|func|package|return|if|for|while|switch|case|public|private|protected|static|async|await|struct|impl|fn|use|mod|#include|#define|SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|<\/?[a-zA-Z][\w-]*[\s>]|@\w+|\$\s|\w+\s*:=)/

/** Scores how much the text looks like source code (0..1). */
export function codeScore(text: string): number {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '')
  if (lines.length === 0) return 0
  let score = 0
  for (const l of lines) {
    const t = l.trim()
    if (CODE_START.test(l)) score += 1
    else if (/[;{}]\s*$/.test(t) || /^[}\])]/.test(t)) score += 1
    else if (/=>|->|::|===|!==|\+=|&&|\|\||\(\)/.test(t)) score += 0.6
    else if (/^\s{2,}\S/.test(l) && /[=(){}\[\]:]/.test(t)) score += 0.5
    else if (/^\s*(?:\/\/|#|--|\/\*|\*)/.test(l)) score += 0.4
  }
  // Prose has many words per line and ends sentences with dots.
  const prose = lines.filter((l) => /^[\p{Lu}].{20,}[.!?:]$/u.test(l.trim()) && !/[;{}=]/.test(l)).length
  score -= prose
  return Math.max(0, Math.min(1, score / lines.length))
}

export function errorScore(text: string): number {
  let hits = 0
  for (const re of ERROR_PATTERNS) if (re.test(text)) hits++
  return hits
}

export function classifyPaste(raw: string): PasteKind {
  const text = raw.replace(/\r\n/g, '\n').trim()
  if (text === '') return 'text'
  if (!text.includes('\n') && URL_RE.test(text)) return 'url'
  const lines = text.split('\n')
  const errors = errorScore(text)
  if (errors >= 2 || (errors >= 1 && lines.length >= 2)) return 'error'
  if (errors >= 1 && /^(?:\w+\.)*\w*(?:Error|Exception)\b/.test(text)) return 'error'
  if (lines.length >= 2 && codeScore(text) >= 0.5) return 'code'
  if (lines.length === 1 && text.length < 200 && codeScore(text) >= 1 && /[;{}()=]/.test(text)) return 'code'
  return 'text'
}

/** Strips the common indentation from pasted code. */
export function dedent(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').replace(/^\n+|\s+$/g, '').split('\n')
  let min = Infinity
  for (const l of lines) {
    if (l.trim() === '') continue
    const m = l.match(/^[ \t]*/)
    min = Math.min(min, m ? m[0].length : 0)
  }
  if (!isFinite(min) || min === 0) return lines.join('\n')
  return lines.map((l) => l.slice(min)).join('\n')
}

const EXT_LANG: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  py: 'python', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin', cs: 'csharp', cpp: 'cpp', c: 'c', h: 'c',
  rb: 'ruby', php: 'php', swift: 'swift', sql: 'sql', sh: 'bash', bash: 'bash', ps1: 'powershell',
  json: 'json', yaml: 'yaml', yml: 'yaml', toml: 'ini', ini: 'ini', xml: 'xml', html: 'xml', vue: 'xml',
  css: 'css', scss: 'scss', md: 'markdown', dockerfile: 'dockerfile', log: 'plaintext', txt: 'plaintext',
}

export function languageFromFilename(name: string): string | null {
  const lower = name.toLowerCase()
  if (lower === 'dockerfile') return 'dockerfile'
  const ext = lower.split('.').pop() ?? ''
  return EXT_LANG[ext] ?? null
}

export const TEXT_FILE_EXT = new Set(Object.keys(EXT_LANG).concat(['env', 'conf', 'cfg', 'gradle', 'csv']))

export function isTextFile(name: string): boolean {
  const lower = name.toLowerCase()
  if (lower === 'dockerfile' || lower === 'makefile') return true
  return TEXT_FILE_EXT.has(lower.split('.').pop() ?? '')
}
