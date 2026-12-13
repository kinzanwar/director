import type { Scene } from '../../lib/setup'

export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type Viewport = { zoom: number; pan: Point }
export const fittedViewport: Viewport = { zoom: 1, pan: { x: 0, y: 0 } }
export const zoomLimits = { min: 0.65, max: 4 }

export function fitRoom(bounds: Scene['bounds'], size: Size) {
  const margin = Math.min(36, Math.max(19, Math.min(size.width, size.height) * 0.072))
  const scale = Math.min((size.width - margin * 2) / bounds.width, (size.height - margin * 2) / bounds.depth)
  const width = bounds.width * scale
  const height = bounds.depth * scale
  return { x: (size.width - width) / 2, y: (size.height - height) / 2, width, height, scale }
}

export function scenePoint(point: Point, room: ReturnType<typeof fitRoom>): Point {
  return { x: room.x + point.x * room.scale, y: room.y + room.height - point.y * room.scale }
}

export function viewPoint(point: Point, size: Size, view: Viewport): Point {
  return {
    x: (point.x - size.width / 2) * view.zoom + size.width / 2 + view.pan.x,
    y: (point.y - size.height / 2) * view.zoom + size.height / 2 + view.pan.y,
  }
}

export function zoomAt(view: Viewport, factor: number, size: Size, anchor?: Point): Viewport {
  const zoom = Math.max(zoomLimits.min, Math.min(zoomLimits.max, view.zoom * factor))
  const ratio = zoom / view.zoom
  const offset = anchor ? { x: anchor.x - size.width / 2, y: anchor.y - size.height / 2 } : { x: 0, y: 0 }
  return { zoom, pan: {
    x: (view.pan.x - offset.x) * ratio + offset.x,
    y: (view.pan.y - offset.y) * ratio + offset.y,
  } }
}

export function headingVector(degrees: number): Point {
  const radians = degrees * Math.PI / 180
  return { x: Math.sin(radians), y: -Math.cos(radians) }
}

export function wallHeading(point: Point, bounds: Scene['bounds'], heading: number) {
  const walls = [
    { distance: point.y, inward: 0 }, { distance: bounds.width - point.x, inward: 270 },
    { distance: bounds.depth - point.y, inward: 180 }, { distance: point.x, inward: 90 },
  ]
  const difference = (angle: number) => Math.abs(((heading - angle + 540) % 360) - 180)
  return walls.sort((a, b) => a.distance - b.distance || difference(a.inward) - difference(b.inward))[0].inward
}

export function directionLabel(heading: number) {
  const directions = ['Far edge', 'Far right', 'Right', 'Near right', 'Near edge', 'Near left', 'Left', 'Far left']
  return directions[Math.round(heading / 45) % directions.length]
}

type LabelBox = Point & Size
type LabelAnchor = Point & { id: string; text: string; radius: number; leaderRadius?: number }
const intersects = (a: LabelBox, b: LabelBox) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y

export function placeLabels(anchors: LabelAnchor[], size: Size, selected: string | null) {
  const obstacles: LabelBox[] = anchors.map(({ x, y, radius }) => ({
    x: x - radius, y: y - radius, width: radius * 2, height: radius * 2,
  }))
  return [...anchors].sort((a, b) => Number(b.id === selected) - Number(a.id === selected)).flatMap((anchor) => {
    const text = anchor.text
    const width = Math.max(46, text.length * 7.45 + 15)
    const height = 24
    const gap = anchor.radius + 6
    const boxes = [
      { x: anchor.x + gap, y: anchor.y - height / 2 },
      { x: anchor.x - gap - width, y: anchor.y - height / 2 },
      { x: anchor.x - width / 2, y: anchor.y + gap },
      { x: anchor.x - width / 2, y: anchor.y - gap - height },
      { x: anchor.x + gap, y: anchor.y + gap },
      { x: anchor.x - gap - width, y: anchor.y + gap },
      { x: anchor.x + gap, y: anchor.y - gap - height },
      { x: anchor.x - gap - width, y: anchor.y - gap - height },
    ].map((point) => ({ ...point, width, height }))
    const box = boxes.find((box) => box.x >= 5 && box.y >= 5 && box.x + width <= size.width - 5
      && box.y + height <= size.height - 5 && obstacles.every((other) => !intersects(box, other)))
    if (!box) return []
    obstacles.push(box)
    return [{ ...box, id: anchor.id, text, anchor }]
  })
}

export function gridStep(bounds: Scene['bounds']) {
  if (bounds.unit === 'relative') return 0.1
  const rough = Math.max(bounds.width, bounds.depth) / 14
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  return ([1, 2, 5, 10].find((step) => step * magnitude >= rough) ?? 10) * magnitude
}
