import type { SceneForm } from '../../lib/setup'

/** Ratios in the local miniature frame. These are estimates, never reference measurements. */
export const architecturalForms = {
  block: { shape: 'block', width: .58, depth: .43, height: .56 },
  cylinder: { shape: 'cylinder', width: .34, depth: .34, height: .56 },
  oval: { shape: 'oval', width: .58, depth: .42, height: .48 },
  tapered: { shape: 'tapered', width: .48, depth: .40, height: .63 },
  plane: { shape: 'plane', width: 1.7, depth: .10, height: 1.42 },
  vessel: { shape: 'vessel', width: .69, depth: .55, height: .31 },
  bottle: { shape: 'bottle', width: .27, depth: .23, height: .63 },
  plate: { shape: 'plate', width: .38, depth: .38, height: .10 },
  terrain: { shape: 'terrain', width: 1.5, depth: .93, height: .75 },
  group: { shape: 'group', width: 1.52, depth: .68, height: 1.63 },
  seated: { shape: 'seated', width: .52, depth: .64, height: 1.04 },
  daylight: { shape: 'daylight', width: .47, depth: .47, height: .03 },
} as const satisfies Record<SceneForm | 'daylight', { shape: string; width: number; depth: number; height: number }>

export type ArchitecturalForm = keyof typeof architecturalForms
