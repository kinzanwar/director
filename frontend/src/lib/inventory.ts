export const cameraOptions = {
  smartphone: 'Smartphone', dslr: 'DSLR', mirrorless: 'Mirrorless', compact: 'Compact camera', other: 'Other',
}
export const locationOptions = { indoor: 'Indoors', outdoor: 'Outdoors' }
export const spaceOptions = {
  compact: 'Tabletop or corner', moderate: 'Part of a room', open: 'Open area',
}
export const windowOptions = { available: 'Available', none: 'None' }
export const windowPlacementOptions = {
  front: 'In front of the subject', side: 'Beside the subject', behind: 'Behind the subject', multiple: 'Multiple directions',
}
export const ambientOptions = { yes: 'Yes', partial: 'Some control', no: 'Very little' }
export const subjectOptions = {
  person: 'Person or group', object: 'Object or product', food: 'Food or drink', animal: 'Animal', other: 'Other',
}
export const sizeOptions = { small: 'Handheld or tabletop', medium: 'Person-sized', large: 'Larger than a person' }
export const priorityOptions = { similarity: 'Visual similarity', simplicity: 'Simplicity', balanced: 'A balance of both' }

export const equipmentGroups = {
  light: {
    title: 'Light sources', hint: 'Anything that puts light on your subject.',
    presets: ['Window light', 'Household lamp', 'Continuous LED', 'Flash', 'Ring light'],
  },
  modifier: {
    title: 'Ways to shape light', hint: 'Use these to soften light, block it, or bounce it back.',
    presets: ['Curtain', 'Diffusion material', 'Reflector', 'Softbox', 'Umbrella', 'White sheet or paper'],
  },
  support: {
    title: 'Supports & accessories', hint: 'Things that hold your camera, phone, or lights steady.',
    presets: ['Tripod', 'Light stand', 'Phone mount', 'Clamp or mount'],
  },
  background: {
    title: 'Backgrounds & surfaces', hint: 'Things you can move or set up behind or beneath your subject.',
    presets: ['Backdrop paper', 'Fabric', 'Tabletop', 'Foam board'],
  },
  prop: {
    title: 'Props', hint: 'Objects that can help recreate details in the frame.', presets: [],
  },
  lens: {
    title: 'Available lenses', hint: 'Include phone lenses or clip-on lenses if relevant.', presets: [],
  },
} as const

export type EquipmentCategory = keyof typeof equipmentGroups

export type EquipmentItem = {
  id: string
  category: EquipmentCategory
  name: string
  quantity: number
}

export const cameraControls = {
  iso: 'ISO (light sensitivity)', shutter: 'Shutter speed', aperture: 'Aperture',
  white_balance: 'White balance', exposure_compensation: 'Brightness adjustment',
  exposure_lock: 'Exposure lock',
}
export type CameraControl = keyof typeof cameraControls

export type Equipment = {
  camera_type: keyof typeof cameraOptions | null
  camera_model: string | null
  camera_controls: CameraControl[]
  items: EquipmentItem[]
}

export type Environment = {
  location: keyof typeof locationOptions | null
  available_space: keyof typeof spaceOptions | null
  dimensions: { unit: 'm' | 'ft' | null; length: number | null; width: number | null; height: number | null }
  windows: keyof typeof windowOptions | null
  window_placement: keyof typeof windowPlacementOptions | null
  ambient_control: keyof typeof ambientOptions | null
  fixed_surfaces: string | null
  subject_type: keyof typeof subjectOptions | null
  subject_size: keyof typeof sizeOptions | null
  movement_restrictions: string | null
}

export type CreativeConstraints = {
  existing_equipment_only: boolean | null
  household_alternatives: boolean | null
  priority: keyof typeof priorityOptions | null
  notes: string | null
}

export type Inventory = { equipment: Equipment; environment: Environment; creative: CreativeConstraints }

export const emptyInventory: Inventory = {
  equipment: { camera_type: null, camera_model: null, camera_controls: [], items: [] },
  environment: {
    location: null, available_space: null, dimensions: { unit: null, length: null, width: null, height: null },
    windows: null, window_placement: null, ambient_control: null, fixed_surfaces: null,
    subject_type: null, subject_size: null, movement_restrictions: null,
  },
  creative: { existing_equipment_only: null, household_alternatives: null, priority: null, notes: null },
}

export const maxInventoryItems = 80
export const maxItemQuantity = 999

export function serializeInventory(inventory: Inventory): Inventory {
  const nullableText = (value: string | null) => value?.trim() || null
  return {
    equipment: { ...inventory.equipment, camera_model: nullableText(inventory.equipment.camera_model) },
    environment: {
      ...inventory.environment,
      fixed_surfaces: nullableText(inventory.environment.fixed_surfaces),
      movement_restrictions: nullableText(inventory.environment.movement_restrictions),
    },
    creative: { ...inventory.creative, notes: nullableText(inventory.creative.notes) },
  }
}
