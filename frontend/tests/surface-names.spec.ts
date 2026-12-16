import { expect, test } from '@playwright/test'
import { objectGlyph } from '../src/components/studio/StudioGlyph'
import { emptyInventory } from '../src/lib/inventory'
import type { SceneObject } from '../src/lib/setup'

test('surface geometry uses spelling and supporting relationships without changing labels', () => {
  const glyph = (label: string, objects: SceneObject[] = []) => objectGlyph({
    id: 'surface', category: 'background', source: 'fixed_surface', label,
    x: .5, y: .5, heading: 0, elevation: null, fixed: true, role: null, item_id: null,
    purpose: 'Support the subject.', placement: 'Use the existing surface.', reference_cue: 'A flat base.',
  }, emptyInventory, objects)
  expect(glyph('Oak tabel')).toBe('table')
  expect(glyph('Unfamiliar slab')).toBe('surface')
  expect(glyph('Backdrop paper')).toBe('backdrop')
  expect(glyph('Backdrop paper', [{ relation: { kind: 'on', parent_id: 'surface' } } as SceneObject])).toBe('surface')
})
