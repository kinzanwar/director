import { serializeInventory, type Inventory } from './inventory'
import type { PhotographySetup } from './setup'

type Finding = { observation: string; evidence: string }
type ImageSummary = Record<'mean' | 'contrast' | 'shadows' | 'midtones' | 'highlights' | 'aspect_ratio', number>
type Swatch = { hex: string; share: number }
export type CritiqueContext = { inventory: Inventory; setup: PhotographySetup }

export type ComparisonResult = {
  critique: {
    assessment: string
    matches: Finding[]
    adjustments: Finding[]
    actions: { action: string; expected_improvement: string }[]
  }
  measurements: {
    reference: ImageSummary
    attempt: ImageSummary
    difference: ImageSummary
    reference_palette: Swatch[]
    attempt_palette: Swatch[]
  }
}

function encode(file: File, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const reader = new FileReader()
    const cancel = () => reader.abort()
    signal.addEventListener('abort', cancel, { once: true })
    reader.onloadend = () => signal.removeEventListener('abort', cancel)
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1])
    reader.onabort = () => reject(signal.reason)
    reader.onerror = () => reject(new Error('Could not read the photograph. Choose the file again.'))
    reader.readAsDataURL(file)
  })
}

export async function comparePhotographs(
  reference: File, attempt: File, context: CritiqueContext | null, signal: AbortSignal,
): Promise<ComparisonResult> {
  const [referenceImage, attemptImage] = await Promise.all([encode(reference, signal), encode(attempt, signal)])
  const response = await fetch('/api/refine/comparison', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ reference: referenceImage, attempt: attemptImage,
      context: context && { ...context, inventory: serializeInventory(context.inventory) } }),
  })
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null)
    throw new Error(body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string'
      ? body.detail : 'The comparison service could not complete the critique. Try again.')
  }
  return await response.json()
}
