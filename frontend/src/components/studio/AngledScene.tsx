import { aimTarget, sceneHeading } from './sceneAim'
import { useMemo, type KeyboardEvent } from 'react'
import type { Inventory } from '../../lib/inventory'
import type { Scene, SceneObject } from '../../lib/setup'
import type { Overlays } from './StudioCanvas'
import { gridStep, placeLabels, viewPoint, type Size, type Viewport } from './geometry'
import { buildMiniature, miniatureBase, miniatureSize } from './miniatures'
import { localPoint, studioProjection, type Point3 } from './projection'
import { displayLabel, relationDepth } from './scenePresentation'
import { objectGlyph } from './StudioGlyph'

const polygon = (points: { x: number; y: number }[]) => points.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
const area = (points: { x: number; y: number }[]) => points.reduce((sum, point, index) => {
  const next = points[(index + 1) % points.length]
  return sum + point.x * next.y - next.x * point.y
}, 0)

function lit(color: string, points: Point3[]) {
  // A consistent upper-left material wash, independent of scene lighting guides.
  const [a, b, c] = points
  const cross = {
    x: (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y),
    y: (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z),
    z: (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x),
  }
  const length = Math.hypot(cross.x, cross.y, cross.z)
  const factor = length ? .83 + Math.max(-.35, (-.45 * cross.x - .34 * cross.y + .8 * cross.z) / length) * .32 : .88
  return '#' + [1, 3, 5].map((start) => Math.min(255, Math.round(parseInt(color.slice(start, start + 2), 16) * factor))
    .toString(16).padStart(2, '0')).join('')
}

export function AngledScene({ id, scene, inventory, size, orbit, view, overlays, selected, onSelect, transform }: {
  id: string
  scene: Scene
  inventory: Inventory
  size: Size
  orbit: number
  view: Viewport
  overlays: Overlays
  selected: string | null
  onSelect: (value: string | null) => void
  transform: string
}) {
  const { bounds, objects } = scene
  const outdoor = inventory.environment.location === 'outdoor'
  const { entries, faces, resolved, project } = useMemo(() => {
    const raw = new Map(objects.map((object) => {
      const kind = objectGlyph(object, inventory, objects)
      return [object.id, {
        object, kind, model: miniatureSize(kind, object, bounds),
        heading: sceneHeading(object, scene),
      }]
    }))
    type Entry = NonNullable<ReturnType<typeof raw.get>> & { center: Point3 }
    const resolved = new Map<string, Entry>()
    function resolve(object: SceneObject): Entry {
      const cached = resolved.get(object.id)
      if (cached) return cached
      const entry = raw.get(object.id)!
      const parent = object.relation && raw.get(object.relation.parent_id)
      const anchor = parent ? resolve(parent.object) : undefined
      let support: number | undefined
      if (anchor && object.relation) {
        const floor = anchor.center.z
        const kind = object.relation.kind
        if (kind === 'covers' || kind === 'attached') support = floor
        if (kind === 'on' || kind === 'inside' || kind === 'mounted') support = floor + anchor.model.deck
        if (kind === 'shapes') support = Math.max(floor, floor + anchor.model.height * .8 - entry.model.height / 2)
      }
      const center = { x: object.x, y: object.y, z: miniatureBase(object, entry.kind, entry.model, support) }
      const result = { ...entry, center }
      resolved.set(object.id, result)
      return result
    }
    const entries = objects.map(resolve)
    const meshes = entries.map(({ object, kind, center, heading, model }) => ({
      object, faces: kind === 'daylight' ? [] : buildMiniature(kind, center, heading, model),
    }))
    const project = studioProjection(bounds, size, orbit, meshes.flatMap(({ faces }) => faces.flatMap((face) => face.vertices)))
    const faces = meshes.flatMap(({ object, faces }) => (
      faces.flatMap((face, index) => {
        const points = face.vertices.map(project)
        if (area(points) >= -.015) return []
        return [{ points, id: object.id, key: `${object.id}-${index}`, color: lit(face.color, face.vertices),
          depth: points.reduce((sum, p) => sum + p.depth, 0) / points.length }]
      })
    )).sort((a, b) => a.depth - b.depth)
    return { entries, faces, resolved, project }
  }, [scene, objects, inventory, bounds, size, orbit])
  const byId = new Map(objects.map((object) => [object.id, object]))
  const point = (x: number, y: number, z = 0) => project({ x, y, z })
  const ground = [point(0, 0), point(bounds.width, 0), point(bounds.width, bounds.depth), point(0, bounds.depth)]
  const slabDepth = Math.min(bounds.width, bounds.depth) * .025
  const underside = [point(0, 0, -slabDepth), point(bounds.width, 0, -slabDepth),
    point(bounds.width, bounds.depth, -slabDepth), point(0, bounds.depth, -slabDepth)]
  const markers = entries.map(({ center, model, object, kind }) => {
    const origin = project({ ...center, z: center.z + model.height * .76 })
    const sharedWidth = entries.reduce((width, entry) => (
      Math.hypot(entry.center.x - center.x, entry.center.y - center.y) < 1e-7
        ? Math.max(width, entry.model.width) : width
    ), model.width)
    const side = project({ ...center, x: center.x + sharedWidth / 2, z: center.z + model.height * .76 })
    return { ...viewPoint(origin, size, view), id: object.id, text: displayLabel(object, kind),
      radius: Math.max(15, Math.hypot(side.x - origin.x, side.y - origin.y) * view.zoom) }
  })
  const labels = overlays.labels ? placeLabels(markers, size, selected) : []
  const step = gridStep(bounds)
  const reach = Math.max(bounds.width, bounds.depth) * .78
  const selectedEntry = resolved.get(selected ?? '')

  function activate(event: KeyboardEvent<SVGGElement>, id: string) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(id)
    }
  }

  return (
    <>
      <defs>
        <linearGradient id={`${id}-angled-floor`} x1="0%" y1="0%" x2="70%" y2="100%">
          <stop stopColor="#5d6453" /><stop offset=".48" stopColor="#484e42" /><stop offset="1" stopColor="#343a31" />
        </linearGradient>
        <radialGradient id={`${id}-angled-shadow`}><stop stopColor="#0c100c" stopOpacity=".58" /><stop offset="1" stopColor="#0c100c" stopOpacity="0" /></radialGradient>
        <filter id={`${id}-angled-feather`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <clipPath id={`${id}-angled-room`}><polygon points={polygon(ground)} /></clipPath>
      </defs>
      <g transform={transform} data-testid="studio-viewport" data-projection="angled">
        {!outdoor && ground.map((p, i) => {
          const j = (i + 1) % ground.length
          return <polygon key={i} points={polygon([p, ground[j], underside[j], underside[i]])} fill={i % 2 ? '#252c23' : '#30372c'} />
        })}
        <polygon points={polygon(ground)} fill={`url(#${id}-angled-floor)`} stroke="#969b7e" strokeWidth="1.1"
          strokeDasharray={bounds.unit === 'relative' || outdoor ? '4 4' : undefined} />
        <g clipPath={`url(#${id}-angled-room)`} pointerEvents="none">
          {overlays.grid && <g data-testid="studio-grid" className="angled-grid">
            {Array.from({ length: Math.floor(bounds.width / step) }, (_, i) => (i + 1) * step)
              .map((x) => <polyline key={`x-${x}`} points={polygon([point(x, 0), point(x, bounds.depth)])} />)}
            {Array.from({ length: Math.floor(bounds.depth / step) }, (_, i) => (i + 1) * step)
              .map((y) => <polyline key={`y-${y}`} points={polygon([point(0, y), point(bounds.width, y)])} />)}
          </g>}
          {entries.filter(({ object }) => object.source !== 'ambient' && (!object.relation || object.relation.kind === 'shapes')).map(({ object, center, model, heading }) => {
            const groundCenter = { ...center, z: .001 }
            const shadow = Array.from({ length: 24 }, (_, i) => {
              const angle = i * Math.PI / 12
              return project(localPoint(groundCenter, heading, Math.cos(angle) * model.width * .82, Math.sin(angle) * model.depth * .9, 0))
            })
            return <polygon key={object.id} points={polygon(shadow)} fill={`url(#${id}-angled-shadow)`} />
          })}
          {entries.map(({ object, center, heading, model, kind }) => {
            const camera = object.category === 'camera'
            const lamp = object.category === 'light' && object.source !== 'ambient'
            const window = object.category === 'window'
            const bounce = kind === 'reflector' && (!!object.target_id || !!object.relation)
            if (!(camera && overlays.framing) && !((lamp || window || bounce) && overlays.coverage)) return null
            const base = { ...center, z: .002 }
            const projected = (x: number, y: number) => project(localPoint(base, heading, x, y, 0))
            const near = Math.max(model.depth * .3, reach * .025)
            const wide = reach * (camera ? .30 : window ? .41 : .28)
            const points = [projected(-near, near), projected(-wide, reach), projected(wide, reach), projected(near, near)]
            const active = selected === object.id
            const opacity = selected ? (active ? 1 : .28) : (object.role === 'supplementary' ? .55 : .85)
            return (
              <g key={object.id} opacity={opacity} className={`${camera ? 'studio-framing angled-framing' : 'studio-coverage'}${active ? ' studio-active' : ''}`} data-light={window ? 'natural' : bounce ? 'reflected' : 'artificial'}>
                {camera
                  ? <polyline points={polygon(points)} fill="none" />
                  : <>
                      <linearGradient id={`${id}-beam-${object.id}`} gradientUnits="userSpaceOnUse"
                        x1={points[0].x} y1={points[0].y}
                        x2={(points[1].x + points[2].x) / 2} y2={(points[1].y + points[2].y) / 2}>
                        <stop stopColor={window ? '#d1e8cb' : bounce ? '#cdc4e1' : '#f3c783'} stopOpacity=".42" />
                        <stop offset="1" stopColor={window ? '#d1e8cb' : bounce ? '#cdc4e1' : '#f3c783'} stopOpacity="0" />
                      </linearGradient>
                      <polygon points={polygon(points)} fill={`url(#${id}-beam-${object.id})`} filter={`url(#${id}-angled-feather)`} />
                    </>}
                {(camera || active) && <polyline points={polygon([projected(0, near), projected(0, reach * .68),
                  projected(-reach * .025, reach * .62), projected(0, reach * .68), projected(reach * .025, reach * .62)])}
                  className="angled-axis" fill="none" />}
              </g>
            )
          })}
        </g>
        {selectedEntry && (() => {
          const { center, model, heading } = selectedEntry
          const points = Array.from({ length: 32 }, (_, i) => {
            const angle = i * Math.PI / 16
            return project(localPoint({ ...center, z: .002 }, heading,
              Math.cos(angle) * model.width * .64, Math.sin(angle) * model.depth * .76, 0))
          })
          return <polygon points={polygon(points)} className="angled-selection-ring" pointerEvents="none" />
        })()}
        {overlays.framing && entries.filter(({ object }) => object.category === 'camera').map(({ object, center, heading, model }) => {
          const target = aimTarget(object, objects)
          const subject = target && resolved.get(target.id)
          if (!subject) return null
          const lens = localPoint(center, heading, 0, model.depth * .41, model.height * .49)
          const focal = { ...subject.center, z: subject.center.z + subject.model.height * .73 }
          return <polyline key={`aim-${object.id}`} points={polygon([project(lens), project(focal)])}
            className="angled-height-guide" pointerEvents="none" />
        })}
        {entries.filter(({ object, center }) => object.category === 'camera' && center.z > 0 && !object.relation)
          .map(({ object, center }) => <polyline key={object.id} points={polygon([project({ ...center, z: 0 }), project(center)])}
            className="angled-height-guide" pointerEvents="none" />)}
        {faces.map((face) => <polygon key={face.key} points={polygon(face.points)} fill={face.color} stroke={face.color}
          strokeWidth=".58" strokeLinejoin="round" className="angled-face" data-scene-pick={face.id}
          onClick={() => onSelect(face.id)} />)}
        {[...entries].sort((a, b) => relationDepth(a.object, byId) - relationDepth(b.object, byId))
          .map(({ object, kind, center, heading, model }) => {
          const target = project({ ...center, z: center.z + model.height * .82 })
          return <g key={object.id} data-scene-object={object.id} data-parent={object.relation?.parent_id} data-glyph={kind}
            data-heading={heading} role="button" tabIndex={0} aria-pressed={selected === object.id}
            aria-label={object.label} className="angled-target" transform={`translate(${target.x} ${target.y})`}
            onClick={() => onSelect(object.id)} onKeyDown={(event) => activate(event, object.id)}>
            <title>{object.label}</title>
            {kind === 'daylight' && <g className="angled-ambient">
              <circle r={6} />
              <path d="M0-12v3m0 18v3m12-12H9m-18 0h-3m4-8 2 2m12 12 2 2m0-16-2 2M-6 6l-2 2" />
            </g>}
            <circle r={19} fill="transparent" />
          </g>
        })}
      </g>
      <g className="studio-labels angled-labels" aria-hidden="true">
        {labels.map(({ id, x, y, width, height, text, anchor }) => {
          const edgeX = Math.max(x, Math.min(x + width, anchor.x))
          const edgeY = Math.max(y, Math.min(y + height, anchor.y))
          return <g key={id} data-testid="studio-label" data-scene-label={id}
            className={id === selected ? 'studio-label-selected' : undefined} onClick={() => onSelect(id)}>
            <path d={`M${anchor.x} ${anchor.y}L${edgeX} ${edgeY}`} />
            <rect x={x} y={y} width={width} height={height} rx="3" />
            <text x={x + 7} y={y + 16}>{text}</text>
          </g>
        })}
      </g>
    </>
  )
}
