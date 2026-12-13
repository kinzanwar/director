export const stages = [
  {
    id: 'analyze',
    title: 'Analyze',
    heading: 'Start with a photograph.',
    description: 'Choose a reference for the photograph you want to recreate.',
  },
  {
    id: 'reconstruct',
    title: 'Reconstruct',
    heading: 'Plan your studio setup.',
    description: 'Build a setup around your equipment, camera, and available space.',
  },
  {
    id: 'capture',
    title: 'Capture',
    heading: 'Take the photograph.',
    description: 'Turn your studio setup into a sequence you can follow on set.',
    planned: 'This stage is planned. Shooting instructions will cover placement, camera settings, and what to check in your first frame.',
  },
  {
    id: 'refine',
    title: 'Refine',
    heading: 'Review your next frame.',
    description: 'Compare a new attempt with the reference and decide what to adjust.',
    planned: 'This stage is planned. A side-by-side comparison will show differences and suggest specific adjustments for your next attempt.',
  },
] as const

export type Stage = (typeof stages)[number]
