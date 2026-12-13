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
