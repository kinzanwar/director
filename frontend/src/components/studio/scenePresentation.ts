import type { Scene, SceneObject } from '../../lib/setup'
import type { Glyph } from './StudioGlyph'
import type { Size } from './geometry'

const icons: Record<Glyph, string> = {
  block: 'Object', cylinder: 'Object', oval: 'Object', tapered: 'Object', plane: 'Surface', vessel: 'Container',
  bottle: 'Bottle', plate: 'Plate', group: 'Group', seated: 'Seated subject', terrain: 'Terrain', daylight: 'Daylight',
  phone: 'Phone', camera: 'Camera', person: 'Person', pet: 'Pet', cat: 'Cat', dog: 'Dog',
  product: 'Product', window: 'Window', softbox: 'Softbox', ring: 'Ring light', led: 'LED panel',
  flash: 'Flash', lamp: 'Lamp', diffuser: 'Diffuser', reflector: 'Reflector', umbrella: 'Umbrella',
  backdrop: 'Backdrop', surface: 'Surface', stand: 'Stand', prop: 'Prop', light: 'Light',
  table: 'Table', basket: 'Basket', curtain: 'Curtain', chair: 'Chair',
}

export function displayLabel(object: SceneObject, kind: Glyph) {
  if (object.short_label && object.short_label.length <= 24) return object.short_label
  if (kind === 'phone' && /iphone/i.test(object.label)) return 'iPhone'
  if (['cat', 'dog', 'table', 'basket', 'window', 'curtain', 'phone'].includes(kind)) return icons[kind]
  return object.label.length <= 23 ? object.label : ['block', 'cylinder', 'oval', 'tapered', 'plane', 'terrain'].includes(kind)
    ? `${object.label.slice(0, 21).trim()}…` : icons[kind]
}

export function symbolScale(object: SceneObject, kind: Glyph, scale: number, room: Size, bounds: Scene['bounds']) {
  if (object.footprint) {
    // Most glyphs have a 48 × 36 local silhouette. The room transform owns distances.
    const local = { width: kind === 'table' ? 50 : kind === 'basket' ? 56 : 48,
      height: kind === 'table' ? 40 : kind === 'basket' ? 33 : 36 }
    return { x: object.footprint.width * scale / local.width, y: object.footprint.depth * scale / local.height }
  }
  const span = Math.min(room.width, room.height)
  const sizeHint = object.size_hint === 'small' ? .78 : object.size_hint === 'large' ? 1.25 : 1
  const detail = Math.min(1.85, Math.max(1.13, span / 285))
  let factor = detail
  if (kind === 'table') factor = Math.max(detail * 1.8, Math.min(detail * 3.1, (bounds.unit === 'relative' ? span * .44 : span * .35) / 50))
  else if (kind === 'basket') factor = detail * 1.45
  else if (kind === 'cat' || kind === 'dog' || kind === 'pet') factor = detail * (object.relation?.kind === 'inside' ? .88 : 1)
  else if (kind === 'stand' || kind === 'curtain' || kind === 'window') factor = detail * 1.11
  return { x: factor * sizeHint, y: factor * sizeHint }
}

export function relationDepth(object: SceneObject, byId: Map<string, SceneObject>): number {
  let parent = object.relation ? byId.get(object.relation.parent_id) : undefined
  const seen = new Set([object.id])
  let depth = 0
  while (parent && !seen.has(parent.id)) {
    seen.add(parent.id)
    depth += 1
    parent = parent.relation ? byId.get(parent.relation.parent_id) : undefined
  }
  return depth
}

export const relationLabels = {
  beneath: 'Beneath', behind: 'Behind', in_front_of: 'In front of', beside: 'Beside', attached: 'Attached to',
  on: 'Rests on', inside: 'Sits inside', mounted: 'Mounted on', shapes: 'Shapes light from', covers: 'Covers',
} as const
