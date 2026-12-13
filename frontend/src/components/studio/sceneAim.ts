import type { Scene, SceneObject } from '../../lib/setup'
import { wallHeading } from './geometry'

export function aimTarget(object: SceneObject, objects: SceneObject[]) {
  return objects.find((candidate) => candidate.id === object.target_id)
    ?? (object.category === 'camera' ? objects.find((candidate) => candidate.category === 'subject') : undefined)
}

export function sceneHeading(object: SceneObject, scene: Scene) {
  if (object.category === 'window' || object.relation?.kind === 'covers') {
    return wallHeading(object, scene.bounds, object.heading)
  }
  const target = aimTarget(object, scene.objects)
  if (target && (object.x !== target.x || object.y !== target.y)) {
    return (Math.atan2(target.x - object.x, target.y - object.y) * 180 / Math.PI + 360) % 360
  }
  return object.heading
}
