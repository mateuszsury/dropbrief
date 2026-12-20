import { describe, expect, it } from 'vitest'
import { classifyPaste, dedent } from './classify'

describe('classifyPaste', () => {
  it('recognises a bare URL', () => {
    expect(classifyPaste('https://github.com/mateuszsury/dropbrief/issues/1')).toBe('url')
    expect(classifyPaste('see https://example.com')).toBe('text')
  })

  it('recognises stack traces and error output', () => {
    const js = `TypeError: Cannot read properties of undefined (reading 'map')
    at List (http://localhost:5173/src/List.tsx:12:19)
    at renderWithHooks (react-dom.development.js:16305:18)`
    const py = `Traceback (most recent call last):
  File "app.py", line 3, in <module>
    main()
ValueError: bad value`
    const go = `panic: runtime error: index out of range [3] with length 3

goroutine 1 [running]:
main.main()`
    const npm = `npm ERR! code ERESOLVE
npm ERR! ERESOLVE unable to resolve dependency tree`
    for (const s of [js, py, go, npm]) expect(classifyPaste(s)).toBe('error')
    expect(classifyPaste('TypeError: x is not a function')).toBe('error')
  })

  it('recognises code', () => {
    const ts = `export function add(a: number, b: number) {
  return a + b;
}`
    const py = `def add(a, b):
    return a + b`
    expect(classifyPaste(ts)).toBe('code')
    expect(classifyPaste(py)).toBe('code')
    expect(classifyPaste('const x = useState(0);')).toBe('code')
  })

  it('keeps ordinary prose as text', () => {
    expect(classifyPaste('Kliknij przycisk Zaloguj.\nNic się nie dzieje, strona stoi w miejscu.')).toBe('text')
    expect(classifyPaste('The error appears after I log in. Please check the form.')).toBe('text')
    expect(classifyPaste('Zrób to szybciej')).toBe('text')
  })
})

describe('dedent', () => {
  it('removes shared indentation and trailing blank lines', () => {
    expect(dedent('    if (a) {\n      b()\n    }\n\n')).toBe('if (a) {\n  b()\n}')
  })
})
