import type { ReferenceAnalysis } from './analysis'
import { serializeInventory, type CameraControl, type Inventory } from './inventory'

export type SceneForm = 'block' | 'cylinder' | 'oval' | 'tapered' | 'plane' | 'vessel' | 'bottle' | 'plate' | 'group' | 'seated' | 'terrain'

export type SceneObject = {
  id: string
  category: 'camera' | 'subject' | 'light' | 'window' | 'modifier' | 'background' | 'prop' | 'support'
  label: string
  short_label?: string | null
  appearance?: 'person' | 'cat' | 'dog' | 'product' | 'basket' | 'table' | 'curtain' | null
  form?: SceneForm | null
  size_hint?: 'small' | 'medium' | 'large' | null
  confidence?: 'low' | 'medium' | 'high' | null
  target_id?: string | null
  footprint?: { width: number; depth: number; height?: number | null } | null
  relation?: { parent_id: string; kind: 'on' | 'inside' | 'mounted' | 'shapes' | 'covers' | 'beneath' | 'behind' | 'in_front_of' | 'beside' | 'attached' } | null
  source: 'camera' | 'subject' | 'inventory' | 'window' | 'ambient' | 'fixed_surface'
  item_id: string | null
  x: number
  y: number
  heading: number
  elevation: number | null
  base_elevation?: number | null
  fixed: boolean
  role: 'primary' | 'supplementary' | null
  purpose: string
  placement: string
  reference_cue: string
}

export type Scene = {
  bounds: { unit: 'm' | 'ft' | 'relative'; width: number; depth: number; height: number | null }
  objects: SceneObject[]
}

export type PhotographySetup = {
  title?: string | null
  direction: string
  strategy: string
  framing: string
  lens_id: string | null
  settings: { control: CameraControl; value: string; reason: string }[]
  scene: Scene
  reference_decisions?: { reference_id: string; status: 'represented' | 'substitute' | 'unavailable' | 'unresolved'; object_id: string | null; explanation: string }[]
  compromises: string[]
  clarifications: string[]
  clearance_check: string | null
  optional_household_alternative: string | null
}

export async function generateSetup(analysis: ReferenceAnalysis, inventory: Inventory, signal: AbortSignal) {
  const response = await fetch('/api/reconstruct/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ analysis, inventory: serializeInventory(inventory) }),
    signal,
  })
  if (!response.ok) {
    if (response.status === 422) {
      throw new Error('Check the inventory and measured dimensions. Measurements need a unit and must be greater than zero.')
    }
    const body: unknown = await response.json().catch(() => null)
    if (body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string') throw new Error(body.detail)
    throw new Error('Could not generate a setup. Try again shortly.')
  }
  return await response.json() as PhotographySetup
}
