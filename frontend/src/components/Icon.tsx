const paths = {
  arrow: 'M4 8h8m-4-4 4 4-4 4',
  upload: 'M8 11V2m-3 3 3-3 3 3M3 10v4h10v-4',
  light: 'M8 1v2m0 10v2M1 8h2m10 0h2M3 3l1.4 1.4m7.2 7.2L13 13M3 13l1.4-1.4m7.2-7.2L13 3M11.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
  frame: 'M6 2H2v4m8-4h4v4m0 4v4h-4m-8-4v4h4M6 8h4M8 6v4',
  tone: 'M2 13V9m4 4V5m4 8V3m4 10V7',
  grid: 'M2 2h12v12H2zM6 2v12m4-12v12M2 6h12M2 10h12',
  expand: 'M6 2H2v4m8-4h4v4m0 4v4h-4m-8-4v4h4',
  minus: 'M4 8h8',
  plus: 'M4 8h8M8 4v8',
  close: 'm4 4 8 8M12 4l-8 8',
  check: 'm3.5 8 3 3 6-6',
  replace: 'M13 5a5.5 5.5 0 0 0-9-1L2 6m12 4-2 2a5.5 5.5 0 0 1-9-1M2 2v4h4m4 4h4v4',
} as const

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor"
      strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}
