import { expect, test } from '@playwright/test'
import { directionLabel, fitRoom, fittedViewport, headingVector, placeLabels, scenePoint, viewPoint, wallHeading, zoomAt } from '../src/components/studio/geometry'

const bounds = { unit: 'm', width: 5, depth: 3, height: null } as const
const desktop = { width: 1000, height: 620 }

test('fit preserves physical proportions and maps room origin to near left', () => {
  const room = fitRoom(bounds, desktop)
  expect(room.width / room.height).toBeCloseTo(5 / 3)
  expect(scenePoint({ x: 0, y: 0 }, room)).toEqual({ x: room.x, y: room.y + room.height })
  expect(scenePoint({ x: 5, y: 3 }, room).y).toBeCloseTo(room.y)
  expect(scenePoint({ x: 5, y: 3 }, room).x).toBeCloseTo(room.x + room.width)
  const phone = fitRoom(bounds, { width: 320, height: 340 })
  expect(phone.scale).toBeLessThan(room.scale)
  expect(phone.width / phone.height).toBeCloseTo(room.width / room.height)
})

test('relative bounds retain the same axis convention', () => {
  const room = fitRoom({ unit: 'relative', width: 1, depth: 1, height: null }, desktop)
  expect(scenePoint({ x: .5, y: .5 }, room)).toEqual({ x: 500, y: 310 })
})

test('clockwise headings face the correct directions, and fixed windows face inward', () => {
  expect(headingVector(0)).toEqual({ x: 0, y: -1 })
  expect(headingVector(90).x).toBeCloseTo(1)
  expect(headingVector(180).y).toBeCloseTo(1)
  expect(headingVector(270).x).toBeCloseTo(-1)
  expect(directionLabel(359)).toBe('Far edge')
  expect(wallHeading({ x: 0, y: 1.5 }, bounds, 270)).toBe(90)
  expect(wallHeading({ x: 5, y: 3 }, bounds, 180)).toBe(180)
  expect(wallHeading({ x: 5, y: 3 }, bounds, 270)).toBe(270)
})

test('zoom preserves an anchor, pan translates and zoom stays bounded', () => {
  const anchor = { x: 290, y: 205 }
  const view = zoomAt(fittedViewport, 2, desktop, anchor)
  expect(viewPoint(anchor, desktop, view)).toEqual(anchor)
  expect(viewPoint(anchor, desktop, { zoom: 1, pan: { x: 20, y: -10 } })).toEqual({ x: 310, y: 195 })
  expect(zoomAt(view, 100, desktop).zoom).toBe(4)
  expect(zoomAt(view, .001, desktop).zoom).toBe(.65)
})

test('labels stay inside the viewport and give selection first choice', () => {
  const anchors = [
    { id: 'camera', text: 'Camera', x: 120, y: 100, radius: 22 },
    { id: 'subject', text: 'Portrait subject', x: 120, y: 100, radius: 22 },
    { id: 'edge', text: 'Key light', x: 228, y: 30, radius: 22 },
  ]
  const size = { width: 234, height: 175 }
  const labels = placeLabels(anchors, size, 'subject')
  expect(labels[0].id).toBe('subject')
  for (const a of labels) {
    expect(a.x).toBeGreaterThanOrEqual(0)
    expect(a.x + a.width).toBeLessThanOrEqual(size.width)
    for (const b of labels.filter(({ id }) => id !== a.id)) {
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true)
    }
  }
})

test('angled projection lifts elevation and preserves the working coordinate system through orbit', async () => {
  const { studioProjection, localPoint } = await import('../src/components/studio/projection')
  const view = studioProjection(bounds, desktop, 0)
  const origin = view({ x: 2, y: 1, z: 0 })
  expect(view({ x: 2, y: 1, z: 1 }).y).toBeLessThan(origin.y)
  expect(view({ x: 2, y: 2, z: 0 }).y).toBeLessThan(origin.y)
  expect(view({ x: 3, y: 1, z: 0 }).x).toBeGreaterThan(origin.x)
  expect(view({ x: 2, y: 2, z: 0 }).depth).toBeLessThan(origin.depth)
  const reversed = studioProjection(bounds, desktop, 180)
  expect(reversed({ x: 3, y: 1, z: 0 }).x).toBeLessThan(reversed({ x: 2, y: 1, z: 0 }).x)
  expect(localPoint({ x: 2, y: 1, z: 0 }, 90, 0, 1, .5).x).toBeCloseTo(3)
})

test('camera and steerable light keep target-derived directions after projection changes', async () => {
  const { sceneHeading } = await import('../src/components/studio/sceneAim')
  const { miniatureSize } = await import('../src/components/studio/miniatures')
  const subject = { id: 'subject', category: 'subject', x: 3, y: 2, heading: 0 } as import('../src/lib/setup').SceneObject
  const camera = { id: 'camera', category: 'camera', x: 1, y: 2, heading: 180 } as import('../src/lib/setup').SceneObject
  const light = { id: 'light', category: 'light', x: 3, y: 1, heading: 90, target_id: 'subject' } as import('../src/lib/setup').SceneObject
  const scene = { bounds, objects: [subject, camera, light] }
  expect(sceneHeading(camera, scene)).toBe(90)
  expect(sceneHeading(light, scene)).toBe(0)
  expect(miniatureSize('bottle', subject, bounds).height).toBeGreaterThan(miniatureSize('plate', subject, bounds).height)
  expect(miniatureSize('block', { ...subject, footprint: { width: 2, depth: 1, height: .7 } }, bounds)).toMatchObject({ width: 2, depth: 1, height: .7 })
})
