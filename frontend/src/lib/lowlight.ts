import { common, createLowlight } from 'lowlight'

export const lowlight = createLowlight(common)

const DETECT = [
  'typescript', 'javascript', 'python', 'go', 'rust', 'java', 'kotlin', 'csharp', 'cpp', 'c', 'php', 'ruby',
  'swift', 'sql', 'bash', 'powershell', 'json', 'yaml', 'xml', 'css', 'scss', 'ini', 'markdown',
].filter((l) => lowlight.registered(l))

export function detectLanguage(code: string): string | null {
  try {
    const res = lowlight.highlightAuto(code, { subset: DETECT })
    const lang = res.data?.language
    const relevance = (res.data as { relevance?: number } | undefined)?.relevance ?? 0
    if (!lang || relevance < 3) return null
    // highlight.js often calls TypeScript "javascript"; type annotations give it away.
    if (lang === 'javascript' && /\b(?:interface|type|enum)\s+\w+|[\w)]\s*:\s*[A-Z]\w*(?:<[^>]*>)?\s*[,)={;]|\bas\s+[A-Z]\w*/.test(code)) return 'typescript'
    return lang
  } catch {
    return null
  }
}

export const LANGUAGE_CHOICES = ['plaintext', ...DETECT]
