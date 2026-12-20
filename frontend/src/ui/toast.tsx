import { AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { useSyncExternalStore } from 'react'

export type ToastKind = 'ok' | 'error' | 'info'
interface Toast {
  id: number
  text: string
  kind: ToastKind
}

let toasts: Toast[] = []
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function toast(text: string, kind: ToastKind = 'ok') {
  const id = ++seq
  toasts = [...toasts.slice(-3), { id, text, kind }]
  emit()
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id)
    emit()
  }, kind === 'error' ? 6000 : 3200)
}

export function Toasts() {
  const list = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => toasts,
  )
  return (
    <div className="toasts">
      {list.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          {t.kind === 'error' ? <AlertTriangle size={16} /> : t.kind === 'info' ? <Info size={16} /> : <CheckCircle2 size={16} />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  )
}
