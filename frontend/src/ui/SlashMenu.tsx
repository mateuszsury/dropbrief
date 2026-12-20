import {
  AlertOctagon, CheckSquare, Code2, Footprints, Heading, Image, List, ListOrdered, Minus, Paperclip, StickyNote,
} from 'lucide-react'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { slashStore, type SlashIcon } from '../editor/slash'

const ICONS: Record<SlashIcon, typeof Code2> = {
  step: Footprints, image: Image, file: Paperclip, code: Code2, error: AlertOctagon, note: StickyNote,
  todo: CheckSquare, heading: Heading, list: List, numbered: ListOrdered, divider: Minus,
}

export function SlashMenu() {
  const s = useSyncExternalStore(slashStore.subscribe, slashStore.get)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    list.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' })
  }, [s.index])

  if (!s.open || !s.rect) return null
  const below = s.rect.bottom + 320 < window.innerHeight
  const style: React.CSSProperties = {
    left: Math.min(s.rect.left, window.innerWidth - 320),
    ...(below ? { top: s.rect.bottom + 6 } : { bottom: window.innerHeight - s.rect.top + 6 }),
  }
  return (
    <div className="slash-menu" style={style} ref={list} onMouseDown={(e) => e.preventDefault()}>
      {s.items.map((item, i) => {
        const Icon = ICONS[item.id]
        return (
          <button
            key={item.id}
            className={'slash-item' + (i === s.index ? ' is-active' : '')}
            onMouseEnter={() => slashStore.set({ index: i })}
            onClick={() => slashStore.choose(i)}
          >
            <span className={`slash-icon slash-icon-${item.id}`}>
              <Icon size={16} />
            </span>
            <span className="slash-text">
              <span className="slash-title">{item.title}</span>
              <span className="slash-desc">{item.description}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
