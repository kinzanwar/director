export const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'] as const
export const maxUploadBytes = 12 * 1024 * 1024

export const filePickerTypes = [...supportedTypes, '.jpg', '.jpeg', '.png', '.webp'].join(',')

export async function previewMediaType(file: File): Promise<string | null> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const matches = (offset: number, bytes: number[]) =>
    bytes.every((byte, index) => header[offset + index] === byte)

  // MPO begins with the same JPEG signature. FastAPI validates and decodes
  // the original bytes, including the MPO primary-frame handling.
  if (matches(0, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (matches(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (matches(0, [0x52, 0x49, 0x46, 0x46]) && matches(8, [0x57, 0x45, 0x42, 0x50])) {
    return 'image/webp'
  }
  return null
}

export type ReferencePhoto = { file: File; url: string }

export type Estimate = {
  assessment: string
  evidence: string
  confidence: 'low' | 'medium' | 'high'
}

export type ReferenceAnalysis = {
  elements?: {
    id: string
    label: string
    role: 'subject' | 'prop' | 'surface' | 'background' | 'light'
    evidence: string
    confidence: Estimate['confidence']
    relation?: 'inside' | 'on' | 'behind' | 'in_front_of' | 'beside' | null
    related_id?: string | null
  }[]
  observations: {
    lighting: string
    shadows: string
    composition: string
    background: string
    color_temperature: string
    aesthetic: string
  }
  inferences: {
    light_direction: Estimate
    light_softness: Estimate
    camera_perspective: Estimate
  }
  measurements: {
    width: number
    height: number
    palette: { hex: string; share: number }[]
    luminance: {
      mean: number
      shadows: number
      midtones: number
      highlights: number
      contrast: number
      histogram: number[]
    }
  }
}

export class AnalysisRequestError extends Error {
  readonly needsReplacement: boolean

  constructor(message: string, status: number) {
    super(message)
    this.needsReplacement = [413, 415, 422].includes(status)
  }
}

export async function analyzePhotograph(file: File, signal: AbortSignal) {
  const response = await fetch('/api/reference/analysis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
    signal,
  })
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null)
    if (body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string') {
      throw new AnalysisRequestError(body.detail, response.status)
    }
    throw new Error('The analysis service could not be reached. Try again shortly.')
  }

  return (await response.json()) as ReferenceAnalysis
}
