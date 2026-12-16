import { sceneHeading } from './sceneAim'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Inventory } from '../../lib/inventory'
import type { Scene, SceneObject } from '../../lib/setup'
import { fitRoom, gridStep, placeLabels, scenePoint, viewPoint, zoomAt, type Point, type Size, type Viewport } from './geometry'
import { AngledScene } from './AngledScene'
import type { StudioMode } from './projection'
import { displayLabel, relationDepth, symbolScale } from './scenePresentation'
import { objectGlyph, StudioGlyph } from './StudioGlyph'

export type Overlays = { grid: boolean; labels: boolean; coverage: boolean; framing: boolean }
export const defaultOverlays: Overlays = { grid: true, labels: true, coverage: true, framing: true }

type Located = { object: SceneObject; point: Point; heading: number }

function Guidance({ entry, length, active, camera, gradient }: {
  entry: Located; length: number; active: boolean; camera: boolean; gradient: string
}) {
  const { object, point, heading } = entry
  const span = length * (camera ? 0.36 : object.category === 'window' ? 0.32 : 0.42)
  const origin = camera ? 8 : object.category === 'window' ? 23 : 9
  const path = `M${-origin} -3 Q${-span * .55} ${-length * .55} ${-span} ${-length}
    Q0 ${-length * 1.12} ${span} ${-length} Q${span * .55} ${-length * .55} ${origin} -3 Z`
  return (
    <g transform={`translate(${point.x} ${point.y}) rotate(${heading})`}
      className={`studio-guidance ${camera ? 'studio-framing' : 'studio-coverage'}${object.role === 'supplementary' ? ' studio-supplementary' : ''}${active ? ' studio-active' : ''}`}>
      {camera
        ? <path d={`M${-origin} 0 L${-span * .8} ${-length * .8} m${span * 1.6} 0 L${origin} 0
          M${-span * .66} ${-length * .66}h16 M${span * .66} ${-length * .66}h-16`} fill="none" />
        : <path d={path} fill={`url(#${gradient})`} filter={`url(#${gradient.replace(/-[^-]+$/, '')}-feather)`} />}
      {(camera || active) && <path d={`M0 -18V${-length * .64}m-5 9 5-9 5 9`} fill="none" className="studio-guidance-axis" />}
    </g>
  )

}

export function StudioCanvas({ scene, inventory, view, setView, selected, onSelect, overlays, mode, orbit }: {
  scene: Scene
  inventory: Inventory
  view: Viewport
  setView: (value: Viewport | ((previous: Viewport) => Viewport)) => void
  selected: string | null
  onSelect: (value: string | null) => void
  overlays: Overlays
  mode: StudioMode
  orbit: number
}) {
  const id = `studio-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const board = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointer: number; origin: Point; initial: Point; moved: boolean } | null>(null)
  const [size, setSize] = useState<Size>({ width: 900, height: 560 })
  const [panning, setPanning] = useState(false)
  const room = fitRoom(scene.bounds, size)
  const step = gridStep(scene.bounds) * room.scale
  const transform = `translate(${size.width / 2 + view.pan.x} ${size.height / 2 + view.pan.y}) scale(${view.zoom}) translate(${-size.width / 2} ${-size.height / 2})`
  const byId = new Map(scene.objects.map((object) => [object.id, object]))
  const entries = scene.objects
    .map((object) => ({
      object,
      point: scenePoint(object, room),
      kind: objectGlyph(object, inventory, scene.objects),
      heading: sceneHeading(object, scene),
    }))
    .map((entry) => ({ ...entry, symbol: symbolScale(entry.object, entry.kind, room.scale, room, scene.bounds) }))
    .sort((a, b) => relationDepth(a.object, byId) - relationDepth(b.object, byId)
      || Number(b.object.category === 'background') - Number(a.object.category === 'background')
      || Number(a.object.id === selected) - Number(b.object.id === selected))
  const labels = overlays.labels ? placeLabels(entries.map(({ object, point, kind, symbol }) => {
    const radius = Math.max(symbol.x, symbol.y) * 23
    // Stacked objects need labels outside the largest silhouette at their shared center.
    const sharedRadius = entries.reduce((largest, entry) => (
      Math.abs(entry.point.x - point.x) < 0.5 && Math.abs(entry.point.y - point.y) < 0.5
        ? Math.max(largest, Math.max(entry.symbol.x, entry.symbol.y) * 24) : largest
    ), radius)
    return { ...viewPoint(point, size, view), id: object.id, text: displayLabel(object, kind),
      radius: sharedRadius * view.zoom, leaderRadius: radius * view.zoom }
  }), size, selected) : []
  const subject = entries.find(({ object }) => object.category === 'subject')
  const highlighted = entries.find(({ object }) => object.id === selected)
  const distance = subject && highlighted ? Math.hypot(subject.object.x - highlighted.object.x, subject.object.y - highlighted.object.y) : 0

  useEffect(() => {
    const node = board.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width >= 100 && height >= 100) setSize({ width, height })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  function startPan(event: PointerEvent<SVGSVGElement>) {
    if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest('[data-scene-object], [data-scene-label], [data-scene-pick]')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointer: event.pointerId, origin: { x: event.clientX, y: event.clientY }, initial: view.pan, moved: false }
  }

  function movePan(event: PointerEvent<SVGSVGElement>) {
    const start = drag.current
    if (!start || start.pointer !== event.pointerId) return
    const x = event.clientX - start.origin.x
    const y = event.clientY - start.origin.y
    if (Math.hypot(x, y) < 4 && !start.moved) return
    start.moved = true
    setPanning(true)
    setView((previous) => ({ ...previous, pan: { x: start.initial.x + x, y: start.initial.y + y } }))
  }

  function finishPan(event: PointerEvent<SVGSVGElement>, deselect = false) {
    const start = drag.current
    if (!start || start.pointer !== event.pointerId) return
    if (deselect && !start.moved) onSelect(null)
    drag.current = null
    setPanning(false)
  }

  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key === 'Escape' && selected) {
      event.stopPropagation()
      onSelect(null)
      return
    }
    if (event.target !== event.currentTarget) return
    const keys: Record<string, Point> = {
      ArrowLeft: { x: -24, y: 0 }, ArrowRight: { x: 24, y: 0 },
      ArrowUp: { x: 0, y: -24 }, ArrowDown: { x: 0, y: 24 },
    }
    if (event.key in keys) {
      event.preventDefault()
      const delta = keys[event.key]
      setView((previous) => ({ ...previous, pan: { x: previous.pan.x + delta.x, y: previous.pan.y + delta.y } }))
    } else if (['+', '=', '-'].includes(event.key)) {
      event.preventDefault()
      setView((previous) => zoomAt(previous, event.key === '-' ? 0.8 : 1.25, size))
    }
  }

  return (
    <div ref={board} className={`studio-board${panning ? ' studio-panning' : ''}`}>
      <svg viewBox={`0 0 ${size.width} ${size.height}`} tabIndex={0} role="group"
        aria-label={`${mode === 'studio' ? 'Angled' : 'Overhead'} studio diagram. Use arrow keys to pan, plus or minus to zoom, and Tab to select equipment.`}
        onPointerDown={startPan} onPointerMove={movePan}
        onPointerUp={(event) => finishPan(event, true)} onLostPointerCapture={finishPan}
        onKeyDown={keyboard}>
        {mode === 'studio' ? <AngledScene id={id} scene={scene} inventory={inventory} size={size} orbit={orbit}
          view={view} overlays={overlays} selected={selected} onSelect={onSelect} transform={transform} /> : <>
        <defs>
          <pattern id={`${id}-grid`} width={step} height={step} x={room.x} y={room.y + room.height} patternUnits="userSpaceOnUse">
            <path d={`M${step} 0H0V${step}`} stroke="#a0a38a" strokeOpacity=".15" strokeWidth="1" fill="none" />
          </pattern>
          <clipPath id={`${id}-room`}><rect x={room.x} y={room.y} width={room.width} height={room.height} /></clipPath>
          <linearGradient id={`${id}-floor`} x2="85%" y2="100%">
            <stop stopColor="#3d4034" /><stop offset=".52" stopColor="#32352b" /><stop offset="1" stopColor="#272a22" />
          </linearGradient>
          <linearGradient id={`${id}-wood`} x2="15%" y2="100%">
            <stop stopColor="#a98154" /><stop offset=".43" stopColor="#886143" /><stop offset="1" stopColor="#63452f" />
          </linearGradient>
          <linearGradient id={`${id}-cloth`} x2="12%" y2="100%">
            <stop stopColor="#ded0b0" /><stop offset="1" stopColor="#ad9270" />
          </linearGradient>
          <linearGradient id={`${id}-fur`} x2="35%" y2="100%">
            <stop stopColor="#edbd8b" /><stop offset="1" stopColor="#a47750" />
          </linearGradient>
          <linearGradient id={`${id}-metal`} x2="60%" y2="100%">
            <stop stopColor="#737b6c" /><stop offset=".5" stopColor="#4b5548" /><stop offset="1" stopColor="#282e27" />
          </linearGradient>
          <filter id={`${id}-feather`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="12" />
          </filter>
          <filter id={`${id}-contact`} x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="1.2" dy="2.4" stdDeviation="1.8" floodColor="#11130f" floodOpacity=".75" />
          </filter>
          <radialGradient id={`${id}-beam`} cx="50%" cy="95%" r="77%">
            <stop stopColor="#f5cc85" stopOpacity=".52" /><stop offset=".48" stopColor="#d7ac5d" stopOpacity=".2" />
            <stop offset="1" stopColor="#d7ac5d" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-window`} cx="50%" cy="97%" r="84%">
            <stop stopColor="#f3efd3" stopOpacity=".51" /><stop offset=".54" stopColor="#c2d9b4" stopOpacity=".2" />
            <stop offset="1" stopColor="#c2d9b4" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g transform={transform} data-testid="studio-viewport" className={selected ? 'studio-has-selection' : undefined}>
          <rect x={room.x - 5} y={room.y - 4} width={room.width + 10} height={room.height + 12}
            fill="#141712" rx="3" />
          <rect x={room.x} y={room.y} width={room.width} height={room.height} fill={`url(#${id}-floor)`}
            stroke="#a2a588" strokeWidth={scene.bounds.unit === 'relative' ? 1.1 : 2.1}
            strokeDasharray={scene.bounds.unit === 'relative' || inventory.environment.location === 'outdoor' ? '5 4' : undefined} />
          <path d={`M${room.x} ${room.y + room.height + 2}h${room.width}`} stroke="#777c63" strokeOpacity=".55" strokeWidth="3" />
          {overlays.grid && <rect data-testid="studio-grid" x={room.x} y={room.y} width={room.width} height={room.height} fill={`url(#${id}-grid)`} />}
          <g clipPath={`url(#${id}-room)`} pointerEvents="none">
            {entries.map((entry) => {
              const { category, source } = entry.object
              const camera = category === 'camera'
              const light = category === 'window' || (category === 'light' && source !== 'ambient') || (objectGlyph(entry.object, inventory) === 'reflector' && !!entry.object.target_id)
              if (!(camera && overlays.framing) && !(light && overlays.coverage)) return null
              return <Guidance key={entry.object.id} entry={entry} length={Math.min(Math.hypot(room.width, room.height) * .78, 620)}
                active={selected === entry.object.id} camera={camera}
                gradient={`${id}-${camera ? 'frame' : category === 'window' ? 'window' : 'beam'}`} />
            })}
            {subject && highlighted && distance > 0 && <g className="studio-distance">
              <path d={`M${highlighted.point.x} ${highlighted.point.y}L${subject.point.x} ${subject.point.y}`} />
              {scene.bounds.unit !== 'relative' && <text
                x={(highlighted.point.x + subject.point.x) / 2}
                y={(highlighted.point.y + subject.point.y) / 2 - 8}>{Number(distance.toPrecision(3))} {scene.bounds.unit}</text>}
            </g>}
          </g>
          {entries.map(({ object, point, heading, kind, symbol }) => (
              <g key={object.id} transform={`translate(${point.x} ${point.y}) rotate(${heading})`}
                className="studio-object" data-scene-object={object.id} data-glyph={kind}
                data-parent={object.relation?.parent_id}
                role="button" tabIndex={0} aria-pressed={object.id === selected} aria-label={object.label}
                onClick={() => onSelect(object.id)} onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect(object.id)
                  }
                }}>
                <title>{object.label}{object.fixed ? ' · Fixed' : ''}</title>
                <g transform={`scale(${symbol.x} ${symbol.y})`}>
                  <rect x="-26" y="-21" width="52" height="42" rx="5" className="studio-hit" />
                  <g filter={`url(#${id}-contact)`} transform={object.category === 'subject' ? `rotate(${-heading})` : undefined}>
                    <StudioGlyph kind={kind} materials={id} />
                  </g>
                  {object.category === 'subject' && <path d="M0-19v-8m-3 3 3-3 3 3" fill="none" stroke="#d1d4aa" strokeWidth="1.15" />}
                </g>
                {object.fixed && <path className="studio-fixed" transform={`translate(${symbol.x * 21} ${symbol.y * 13})`}
                  d="M-4 0v7h8V0zM-2 0v-2a2 2 0 0 1 4 0v2" />}
              </g>
            ))}
        </g>
        <g className="studio-labels" aria-hidden="true">
          {labels.map(({ id, x, y, width, height, text, anchor }) => {
            const tip = { x: Math.min(x + width, Math.max(x, anchor.x)), y: Math.min(y + height, Math.max(y, anchor.y)) }
            const distance = Math.hypot(tip.x - anchor.x, tip.y - anchor.y)
            const fraction = distance ? Math.min(.9, Math.max(.15, ((anchor.leaderRadius ?? anchor.radius) - 5) / distance)) : 0
            return (
              <g key={id} className={id === selected ? 'studio-label-selected' : undefined} data-testid="studio-label"
                data-scene-label={id} onClick={() => onSelect(id)}>
                <path d={`M${anchor.x + (tip.x - anchor.x) * fraction} ${anchor.y + (tip.y - anchor.y) * fraction}L${tip.x} ${tip.y}`} />
                <rect x={x} y={y} width={width} height={height} rx="3" />
                <text x={x + 7} y={y + 16}>{text}</text>
              </g>
            )
          })}
        </g>
        </>}
      </svg>
    </div>
  )
}
