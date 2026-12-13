import type { Scene } from '../../lib/setup'
import type { Size } from './geometry'

export type Point3 = { x: number; y: number; z: number }
export type StudioMode = 'studio' | 'overhead'
export const initialOrbit = -24
const elevation = 38 * Math.PI / 180

export function studioProjection(bounds: Scene['bounds'], size: Size, orbit: number, silhouettes: Point3[] = []) {
  const yaw = orbit * Math.PI / 180
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const corners = [
    { x: 0, y: 0, z: 0 }, { x: bounds.width, y: 0, z: 0 },
    { x: 0, y: bounds.depth, z: 0 }, { x: bounds.width, y: bounds.depth, z: 0 },
  ]
  function project(point: Point3) {
    const forward = -point.x * sin + point.y * cos
    return {
      x: point.x * cos + point.y * sin,
      y: -point.z * Math.cos(elevation) - forward * Math.sin(elevation),
      depth: point.z * Math.sin(elevation) - forward * Math.cos(elevation),
    }
  }
  function extent(points: Point3[]) {
    const projected = points.map(project)
    const left = Math.min(...projected.map(({ x }) => x))
    const right = Math.max(...projected.map(({ x }) => x))
    const top = Math.min(...projected.map(({ y }) => y))
    const bottom = Math.max(...projected.map(({ y }) => y))
    return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top }
  }
  const full = extent([...corners, ...silhouettes])
  const content = silhouettes.length ? extent(silhouettes) : full
  // A large empty working area should not reduce the photographer's equipment to dots.
  const focus = content.width < full.width * .54 && content.height < full.height * .54
  const frame = focus ? {
    ...content, width: Math.max(full.width * .67, content.width * 1.35),
    height: Math.max(full.height * .67, content.height * 1.35),
  } : full
  const margin = Math.min(size.width, size.height) < 480 ? 23 : 48
  const scale = Math.min((size.width - 2 * margin) / frame.width, (size.height - 2 * margin) / frame.height)

  return (point: Point3) => {
    const position = project(point)
    return {
      x: size.width / 2 + (position.x - frame.x) * scale,
      y: size.height / 2 + (position.y - frame.y) * scale,
      depth: position.depth,
    }
  }
}

export function localPoint(center: Point3, heading: number, x: number, y: number, z: number): Point3 {
  const radians = heading * Math.PI / 180
  return {
    x: center.x + x * Math.cos(radians) + y * Math.sin(radians),
    y: center.y - x * Math.sin(radians) + y * Math.cos(radians),
    z: center.z + z,
  }
}
