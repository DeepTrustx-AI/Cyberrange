import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowLeftRight, Check, GripHorizontal, GripVertical, RotateCcw } from 'lucide-react'
import { clamp, defaultLayout, type Layout } from './contract'
import { Dialog } from './Primitives'

export function Splitter({ axis, layout, preview, save }: {
  axis: 'width' | 'height'; layout: Layout; preview: (layout: Layout) => void; save: (layout: Layout) => void
}) {
  const vertical = axis === 'width'
  const flipped = vertical && layout.swapped
  const low = vertical ? 28 : 32
  const high = vertical ? 52 : 76
  const start = useRef<{ px: number; layout: Layout; size: number; next: Layout } | null>(null)
  const point = (e: PointerEvent) => vertical ? e.clientX : e.clientY
  const delta = (amount: number) => flipped ? -amount : amount

  function keydown(e: KeyboardEvent) {
    let n = layout[axis]
    if (e.key === 'Home') n = low
    else if (e.key === 'End') n = high
    else if (e.key === (vertical ? 'ArrowLeft' : 'ArrowUp')) n -= delta(3)
    else if (e.key === (vertical ? 'ArrowRight' : 'ArrowDown')) n += delta(3)
    else return
    e.preventDefault()
    save({ ...layout, [axis]: clamp(n, low, high) })
  }
  return <div role="separator" className={'rg-split rg-split-' + axis} tabIndex={0}
    aria-label={vertical ? 'Guide width' : 'Editor height'} aria-orientation={vertical ? 'vertical' : 'horizontal'}
    aria-valuenow={layout[axis]} aria-valuemin={low} aria-valuemax={high}
    onKeyDown={keydown} onDoubleClick={() => save({ ...layout, [axis]: defaultLayout[axis] })}
    onPointerDown={e => {
      if (e.button || !e.isPrimary) return
      const rect = e.currentTarget.parentElement!.getBoundingClientRect()
      start.current = { px: point(e), layout, size: vertical ? rect.width : rect.height, next: layout }
      e.currentTarget.setPointerCapture(e.pointerId)
    }}
    onPointerMove={e => {
      const origin = start.current
      if (!origin || !e.currentTarget.hasPointerCapture(e.pointerId)) return
      const next = clamp(Math.round(origin.layout[axis] + delta(point(e) - origin.px) * 100 / origin.size), low, high)
      if (next === origin.next[axis]) return
      origin.next = { ...origin.layout, [axis]: next }
      preview(origin.next)
    }}
    onPointerUp={e => {
      if (!start.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
      save(start.current.next)
      start.current = null
    }}
    onLostPointerCapture={() => {
      if (start.current) preview(start.current.layout)
      start.current = null
    }}>
    {vertical ? <GripVertical size={15} /> : <GripHorizontal size={15} />}
  </div>
}

const presets = [
  ['Balanced', 35, 58],
  ['Wider guide', 47, 58],
  ['More code', 29, 74],
  ['More terminal', 31, 35],
] as const
export function LayoutDialog({ layout, save, close }: {
  layout: Layout; save: (next: Layout) => void; close: () => void
}) {
  return <Dialog title="Workspace layout" close={close}>
    <p>Choose a preset or drag the dividers. Arrow keys also resize each panel.</p>
    <div className="rg-presets">
      {presets.map(([title, width, height]) => {
        const chosen = layout.width === width && layout.height === height
        return <button key={title} aria-pressed={chosen} onClick={() => { save({ ...layout, width, height }); close() }}>
          <span className="rg-mini-layout" style={{ gridTemplateColumns: width + '% auto', gridTemplateRows: height + '% auto' }}>
            <span /><span /><span />
          </span>
          <span>{title} {chosen && <Check size={14} />}</span>
        </button>
      })}
    </div>
    <div className="rg-between">
      <button className="rg-button" onClick={() => { save({ ...layout, swapped: !layout.swapped }); close() }}>
        <ArrowLeftRight size={15} /> Swap sides
      </button>
      <button className="rg-action-link" onClick={() => { save(defaultLayout); close() }}><RotateCcw size={14} /> Reset layout</button>
    </div>
  </Dialog>
}
