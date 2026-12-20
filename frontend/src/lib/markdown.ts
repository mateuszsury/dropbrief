// Turns the editor document into the prompt.md that Claude Code reads.
import type { JSONContent } from '@tiptap/core'

export interface MarkdownLabels {
  step: string
  error: string
  note: string
  attachment: string
  headerTitle: string
  headerIntro: string
}

export interface MarkdownOptions {
  title: string
  /** Absolute folder of the prompt, e.g. D:\Prompts\proj\2026-12-20-x */
  dir: string
  includeHeader: boolean
  labels: MarkdownLabels
}

interface Ctx {
  opts: MarkdownOptions
  step: number
}

export interface DocStats {
  words: number
  chars: number
  images: number
  files: number
}

function joinPath(dir: string, rel: string): string {
  const sep = dir.includes('\\') || /^[a-zA-Z]:/.test(dir) ? '\\' : '/'
  const cleanDir = dir.replace(/[\\/]+$/, '')
  return cleanDir + sep + rel.split('/').join(sep)
}

function wrapMark(text: string, open: string, close = open): string {
  const m = text.match(/^(\s*)([\s\S]*?)(\s*)$/)!
  if (m[2] === '') return text
  return `${m[1]}${open}${m[2]}${close}${m[3]}`
}

export function inline(nodes: JSONContent[] | undefined): string {
  if (!nodes) return ''
  let out = ''
  for (const n of nodes) {
    if (n.type === 'hardBreak') {
      out += '  \n'
      continue
    }
    if (n.type !== 'text') {
      out += inline(n.content)
      continue
    }
    let t = n.text ?? ''
    const marks = n.marks ?? []
    const has = (name: string) => marks.find((m) => m.type === name)
    if (has('code')) {
      const ticks = t.includes('`') ? '``' : '`'
      t = wrapMark(t, ticks + (ticks.length > 1 ? ' ' : ''), (ticks.length > 1 ? ' ' : '') + ticks)
    }
    if (has('bold')) t = wrapMark(t, '**')
    if (has('italic')) t = wrapMark(t, '*')
    if (has('strike')) t = wrapMark(t, '~~')
    const link = has('link')
    if (link && link.attrs?.href) t = `[${t}](${link.attrs.href})`
    out += t
  }
  return out
}

function fence(code: string): string {
  let ticks = '```'
  while (code.includes(ticks)) ticks += '`'
  return ticks
}

function indent(text: string, pad: string): string {
  return text
    .split('\n')
    .map((l) => (l === '' ? l : pad + l))
    .join('\n')
}

function listItem(item: JSONContent, marker: string, ctx: Ctx): string {
  const pad = ' '.repeat(marker.length)
  const children = item.content ?? []
  const parts: string[] = []
  children.forEach((child, i) => {
    const s = block(child, ctx)
    if (s === null) return
    parts.push(i === 0 ? s : indent(s, pad))
  })
  const body = parts.join('\n')
  const lines = body.split('\n')
  lines[0] = marker + lines[0]
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] !== '' && !lines[i].startsWith(pad)) lines[i] = pad + lines[i]
  }
  return lines.join('\n')
}

function block(node: JSONContent, ctx: Ctx): string | null {
  const { labels } = ctx.opts
  switch (node.type) {
    case 'paragraph':
      return inline(node.content).replace(/(\S) +$/, '$1')
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 2) + 1))
      return '#'.repeat(level) + ' ' + inline(node.content)
    }
    case 'step': {
      ctx.step++
      const text = inline(node.content).trim()
      return `## ${labels.step} ${ctx.step}${text ? '. ' + text : ''}`
    }
    case 'bulletList':
      return (node.content ?? []).map((i) => listItem(i, '- ', ctx)).join('\n')
    case 'orderedList': {
      let n = Number(node.attrs?.start ?? 1)
      return (node.content ?? []).map((i) => listItem(i, `${n++}. `, ctx)).join('\n')
    }
    case 'taskList':
      return (node.content ?? [])
        .map((i) => listItem(i, i.attrs?.checked ? '- [x] ' : '- [ ] ', ctx))
        .join('\n')
    case 'blockquote':
      return blocks(node.content, ctx)
        .split('\n')
        .map((l) => (l ? '> ' + l : '>'))
        .join('\n')
    case 'callout': {
      const inner = blocks(node.content, ctx)
      const withLabel = `**${labels.note}:** ` + inner
      return withLabel
        .split('\n')
        .map((l) => (l ? '> ' + l : '>'))
        .join('\n')
    }
    case 'codeBlock': {
      const code = (node.content ?? []).map((c) => c.text ?? '').join('')
      const kind = node.attrs?.kind
      let lang = node.attrs?.language ?? ''
      if (!lang || lang === 'plaintext') lang = kind === 'error' ? 'text' : ''
      const f = fence(code)
      const body = `${f}${lang}\n${code}\n${f}`
      return kind === 'error' ? `**${labels.error}:**\n\n${body}` : body
    }
    case 'horizontalRule':
      return '---'
    case 'figure': {
      const src = String(node.attrs?.src ?? '')
      const caption = String(node.attrs?.caption ?? '').trim()
      const alt = caption.replace(/[\[\]\n]/g, ' ') || src.split('/').pop() || 'screen'
      return caption ? `![${alt}](${src})\n*${caption.replace(/\*/g, '\\*')}*` : `![${alt}](${src})`
    }
    case 'attachment': {
      const src = String(node.attrs?.src ?? '')
      const name = String(node.attrs?.name ?? src.split('/').pop() ?? '')
      return `📎 ${labels.attachment}: [${name}](${src})`
    }
    default:
      if (node.content) return blocks(node.content, ctx)
      return null
  }
}

function blocks(nodes: JSONContent[] | undefined, ctx: Ctx): string {
  const out: string[] = []
  for (const n of nodes ?? []) {
    const s = block(n, ctx)
    if (s === null) continue
    out.push(s)
  }
  // Collapse runs of empty paragraphs into one blank line.
  return out
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
}

interface AssetRef {
  src: string
  caption: string
  step: number
  image: boolean
}

export function collectAssets(doc: JSONContent): AssetRef[] {
  const out: AssetRef[] = []
  let step = 0
  const walk = (n: JSONContent) => {
    if (n.type === 'step') step++
    if (n.type === 'figure' && n.attrs?.src)
      out.push({ src: String(n.attrs.src), caption: String(n.attrs.caption ?? '').trim(), step, image: true })
    if (n.type === 'attachment' && n.attrs?.src)
      out.push({ src: String(n.attrs.src), caption: String(n.attrs.name ?? ''), step, image: false })
    n.content?.forEach(walk)
  }
  walk(doc)
  return out
}

export function toMarkdown(doc: JSONContent, opts: MarkdownOptions): string {
  const ctx: Ctx = { opts, step: 0 }
  const parts: string[] = []
  const title = opts.title.trim()
  if (title) parts.push('# ' + title)

  const assets = collectAssets(doc)
  if (opts.includeHeader && assets.length > 0) {
    const lines = [`> **${opts.labels.headerTitle}.** ${opts.labels.headerIntro}`, '>']
    for (const a of assets) {
      let line = `> - \`${joinPath(opts.dir, a.src)}\``
      const bits: string[] = []
      if (a.step > 0) bits.push(`${opts.labels.step} ${a.step}`)
      if (a.caption && a.image) bits.push(a.caption)
      if (bits.length) line += ' — ' + bits.join(': ')
      lines.push(line)
    }
    parts.push(lines.join('\n'))
  }

  const body = blocks(doc.content, ctx).trim()
  if (body) parts.push(body)
  return parts.join('\n\n') + '\n'
}

export function docStats(doc: JSONContent): DocStats {
  let text = ''
  let images = 0
  let files = 0
  const walk = (n: JSONContent) => {
    if (n.type === 'text') text += (n.text ?? '') + ' '
    if (n.type === 'figure') {
      images++
      text += (n.attrs?.caption ?? '') + ' '
    }
    if (n.type === 'attachment') files++
    if (n.type === 'paragraph' || n.type === 'step' || n.type === 'heading') text += '\n'
    n.content?.forEach(walk)
  }
  walk(doc)
  const words = text.split(/\s+/).filter(Boolean).length
  return { words, chars: text.length, images, files }
}

/** Rough token estimate: ~4 characters per token plus ~1500 per screenshot. */
export function estimateTokens(stats: DocStats): number {
  return Math.round(stats.chars / 4 + stats.images * 1500)
}
