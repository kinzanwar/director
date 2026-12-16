import type { Inventory } from './inventory'
import type { PhotographySetup, SceneObject } from './setup'

export type ShootingStep = {
  id: string
  title: string
  instruction?: string
  objects?: SceneObject[]
  settings?: PhotographySetup['settings']
}

const phases = {
  environment: 'Prepare the environment',
  subject: 'Position the subject and props',
  lighting: 'Arrange the lighting',
  camera: 'Position the camera',
}

function phase(object: SceneObject): keyof typeof phases {
  if (object.category === 'camera') return 'camera'
  if (['light', 'window', 'modifier'].includes(object.category)) return 'lighting'
  if (['subject', 'prop'].includes(object.category)) return 'subject'
  return 'environment'
}

export function shootingSequence(setup: PhotographySetup, inventory: Inventory): ShootingStep[] {
  const steps: ShootingStep[] = []
  const byId = new Map(setup.scene.objects.map((object) => [object.id, object]))
  const ordered: SceneObject[] = []
  const visited = new Set<string>()
  function addPlacement(object: SceneObject) {
    if (visited.has(object.id)) return
    visited.add(object.id)
    const relation = object.relation
    const parent = relation && byId.get(relation.parent_id)
    if (parent && relation && ['on', 'inside', 'mounted', 'attached', 'covers', 'shapes'].includes(relation.kind)) {
      addPlacement(parent)
    }
    ordered.push(object)
  }
  for (const group of Object.keys(phases)) {
    setup.scene.objects.filter((object) => phase(object) === group).forEach(addPlacement)
  }
  for (const object of ordered) {
    const group = phase(object)
    const previous = steps.at(-1)
    if (previous?.title === phases[group] && previous.objects) {
      previous.objects.push(object)
    } else {
      steps.push({ id: `placement-${object.id}`, title: phases[group], objects: [object] })
    }
  }
  const lens = inventory.equipment.items.find(({ id, category }) => id === setup.lens_id && category === 'lens')
  const settings = setup.settings.filter(({ control }) => inventory.equipment.camera_controls.includes(control))
  if (lens || settings.length) steps.push({
    id: 'settings', title: 'Configure the camera', settings,
    instruction: lens ? `Use your ${lens.name}.` : undefined,
  })
  steps.push(
    { id: 'framing', title: 'Match the composition', instruction: setup.framing },
    { id: 'first-frame', title: 'Take and review the first photograph', instruction: 'Take a photograph, then compare the framing, light, and shadows with the reference.' },
  )
  return steps
}
