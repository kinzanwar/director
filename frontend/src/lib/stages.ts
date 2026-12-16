export const stages = [
  {
    id: 'analyze',
    title: 'Analyze',
  },
  {
    id: 'reconstruct',
    title: 'Reconstruct',
  },
  {
    id: 'capture',
    title: 'Capture',
  },
  {
    id: 'refine',
    title: 'Refine',
  },
] as const

export type Stage = (typeof stages)[number]
