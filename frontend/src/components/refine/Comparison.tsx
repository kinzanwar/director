import { useRef, type PointerEvent, type ReactNode } from 'react'
import type { ReferencePhoto } from '../../lib/analysis'
import { Icon } from '../Icon'

const modes = { side: 'Side by side', slider: 'Slider', overlay: 'Overlay' }
const zoomLevels = [1, 1.5, 2, 3, 4] as const

type Point = { x: number; y: number }
export type ComparisonView = {
  mode: keyof typeof modes
  zoomIndex: number
  pan: Point
  split: number
  opacity: number
}

export const initialComparison: ComparisonView = {
  mode: 'side', zoomIndex: 0, pan: { x: 0, y: 0 }, split: 50, opacity: 50,
}

function Surface({ children, view, onPan, label }: {
  children: ReactNode
  view: ComparisonView
  onPan: (pan: Point) => void
  label: string
}) {
  const drag = useRef<{ id: number; x: number; y: number; start: Point } | null>(null)
  const zoom = zoomLevels[view.zoomIndex]
  const limit = (zoom - 1) / 2
  function move(point: Point) {
    const clamp = (value: number) => Math.max(-limit, Math.min(limit, value))
    onPan({ x: clamp(point.x), y: clamp(point.y) })
  }

  return (
    <div className="comparison-surface" data-zoomed={zoom > 1} tabIndex={zoom > 1 ? 0 : undefined} role="group"
      aria-label={zoom > 1 ? `${label}. Drag or use the arrow keys to pan.` : label}
      onPointerDown={(event) => {
        if (zoom === 1 || event.button !== 0 || drag.current) return
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start: view.pan }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        const start = drag.current
        if (start?.id !== event.pointerId) return
        const { width, height } = event.currentTarget.getBoundingClientRect()
        move({ x: start.start.x + (event.clientX - start.x) / width, y: start.start.y + (event.clientY - start.y) / height })
      }}
      onLostPointerCapture={() => { drag.current = null }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || zoom === 1) return
        const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
        if (!delta) return
        event.preventDefault()
        move({ x: view.pan.x + delta[0] * .08, y: view.pan.y + delta[1] * .08 })
      }}>
      {children}
    </div>
  )
}

export function Comparison({ reference, attempt, view, update, onExpand, onClose }: {
  reference: ReferencePhoto
  attempt: ReferencePhoto
  view: ComparisonView
  update: (patch: Partial<ComparisonView>) => void
  onExpand?: () => void
  onClose?: () => void
}) {
  const zoom = zoomLevels[view.zoomIndex]
  const transform = `translate(${view.pan.x * 100}%, ${view.pan.y * 100}%) scale(${zoom})`
  const photo = ({ url }: ReferencePhoto, label: string) => (
    <img src={url} alt={label} draggable={false} style={{ transform }} />
  )
  function moveDivider(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.parentElement?.getBoundingClientRect()
    if (!bounds) return
    update({ split: Math.round(Math.max(0, Math.min(100, (event.clientX - bounds.left) / bounds.width * 100))) })
  }
  function changeZoom(delta: number) {
    const zoomIndex = view.zoomIndex + delta
    const limit = (zoomLevels[zoomIndex] - 1) / 2
    const clamp = (value: number) => Math.max(-limit, Math.min(limit, value))
    update({ zoomIndex, pan: { x: clamp(view.pan.x), y: clamp(view.pan.y) } })
  }

  return (
    <section className="comparison" aria-label="Photograph comparison">
      <header className="comparison-toolbar">
        <div role="group" aria-label="Comparison modes" className="comparison-controls">
          {(Object.entries(modes) as [ComparisonView['mode'], string][]).map(([mode, label]) => (
            <button key={mode} type="button" aria-pressed={view.mode === mode} onClick={() => update({ mode })}>{label}</button>
          ))}
        </div>
        <div role="group" aria-label="Comparison viewport controls" className="comparison-controls">
          <button type="button" onClick={() => update({ zoomIndex: 0, pan: { x: 0, y: 0 } })}>Fit</button>
          <button aria-label="Zoom out" type="button" disabled={!view.zoomIndex} onClick={() => changeZoom(-1)}><Icon name="minus" /></button>
          <output aria-label="Comparison zoom">{zoom * 100}%</output>
          <button aria-label="Zoom in" type="button" disabled={view.zoomIndex === zoomLevels.length - 1} onClick={() => changeZoom(1)}><Icon name="plus" /></button>
          <button type="button" onClick={() => update(initialComparison)}>Reset</button>
          {onClose ? <button type="button" onClick={onClose}><Icon name="close" /> Close</button>
            : <button type="button" onClick={onExpand}><Icon name="expand" /> Expand</button>}
        </div>
      </header>

      <div className="comparison-plates">
        <div className="comparison-captions"><span>Reference</span><span>Your attempt</span></div>
        {view.mode === 'side' ? (
          <div className="comparison-pair">
            <Surface view={view} onPan={(pan) => update({ pan })} label="Reference viewport">{photo(reference, 'Reference photograph')}</Surface>
            <Surface view={view} onPan={(pan) => update({ pan })} label="Attempt viewport">{photo(attempt, 'Your attempt photograph')}</Surface>
          </div>
        ) : (
          <Surface view={view} onPan={(pan) => update({ pan })} label="Combined viewport">
            <div className="comparison-layer" style={view.mode === 'slider' ? { clipPath: `inset(0 ${100 - view.split}% 0 0)` } : undefined}>{photo(reference, 'Reference photograph')}</div>
            <div className="comparison-layer" style={view.mode === 'slider'
              ? { clipPath: `inset(0 0 0 ${view.split}%)` } : { opacity: view.opacity / 100 }}>
              {photo(attempt, 'Your attempt photograph')}
            </div>
            {view.mode === 'slider' && (
              <div className="comparison-divider" data-testid="comparison-divider" aria-hidden="true"
                style={{ left: `${view.split}%` }}
                onPointerDown={(event) => {
                  if (event.button !== 0) return
                  event.stopPropagation()
                  event.currentTarget.setPointerCapture(event.pointerId)
                }}
                onPointerMove={(event) => {
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) moveDivider(event)
                }}><span>‹ ›</span></div>
            )}
          </Surface>
        )}
      </div>

      <footer className="comparison-footer">
        {view.mode !== 'side' && (
          <label className="comparison-range">
            {view.mode === 'slider' ? 'Divider position' : 'Attempt opacity'}
            <input type="range" min="0" max="100"
              aria-label={view.mode === 'slider' ? 'Divider position' : 'Attempt opacity'}
              aria-valuetext={`${view.mode === 'slider' ? view.split : view.opacity}%`} value={view.mode === 'slider' ? view.split : view.opacity}
              onChange={({ currentTarget }) => update(view.mode === 'slider' ? { split: currentTarget.valueAsNumber } : { opacity: currentTarget.valueAsNumber })} />
            <span aria-hidden="true">{view.mode === 'slider' ? view.split : view.opacity}%</span>
          </label>
        )}
        <p>{zoom > 1 ? 'Zoom crops the view. Drag or use arrow keys to pan both photos.'
          : 'Photos are fitted without cropping. Different proportions may leave margins.'}</p>
      </footer>
    </section>
  )
}
