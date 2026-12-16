import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import type { ReferenceAnalysis } from '../src/lib/analysis'
import type { PhotographySetup, SceneObject } from '../src/lib/setup'

const photo = fileURLToPath(new URL('../src/assets/last-light.webp', import.meta.url))
const estimate = { assessment: 'Possible side light', evidence: 'Shadows fall to the right.', confidence: 'medium' } as const
const analysis: ReferenceAnalysis = {
  observations: {
    lighting: 'Soft light from the left.', shadows: 'Shadows fall to the right.', composition: 'The subject sits above center.',
    background: 'Plain surface.', color_temperature: 'Neutral light.', aesthetic: 'Restrained still life.',
  },
  inferences: { light_direction: estimate, light_softness: estimate, camera_perspective: estimate },
  measurements: { width: 1536, height: 1024, palette: [{ hex: '#55473D', share: 1 }],
    luminance: { mean: .1, shadows: 1, midtones: 0, highlights: 0, contrast: .2, histogram: [1, ...Array(31).fill(0)] } },
}
const subject: SceneObject = {
  id: 'subject', category: 'subject', label: 'Ceramic vase', source: 'subject', item_id: null,
  x: .5, y: .6, heading: 0, elevation: null, fixed: false, role: null,
  purpose: 'Anchor the frame.', placement: 'Set the vase at the center of the work surface.', reference_cue: 'The vase sits above center.',
}
const setup: PhotographySetup = {
  title: 'Quiet still life', direction: 'An understated tabletop study', strategy: 'Keep the background simple.',
  framing: 'Leave a little space above the vase.', lens_id: null, settings: [],
  compromises: ['The shadow edge may differ.'], clarifications: ['Confirm which room light is usable.'],
  clearance_check: null, optional_household_alternative: null,
  scene: { bounds: { unit: 'relative', width: 1, depth: 1, height: null }, objects: [
    { ...subject, id: 'camera', category: 'camera', source: 'camera', label: 'Phone camera', y: .2, placement: 'Aim straight at the vase.' },
    subject,
  ] },
  reference_decisions: [{ reference_id: 'plinth', status: 'unresolved', object_id: null, explanation: 'Confirm whether a low plinth is available.' }],
}

// Isolated response fixtures exercise the real workflow without contacting the gateway.
async function generate(page: Page) {
  await page.route('**/api/reference/analysis', (route) => route.fulfill({ json: analysis }))
  await page.route('**/api/reconstruct/setup', (route) => route.fulfill({ json: setup }))
  await page.goto('/#analyze')
  const chooser = page.waitForEvent('filechooser')
  await page.getByLabel('Choose photograph', { exact: true }).click()
  await (await chooser).setFiles(photo)
  await page.getByRole('button', { name: 'Analyze photograph' }).click()
  await page.getByRole('link', { name: 'Continue to Reconstruct' }).click()
  await page.getByRole('radio', { name: 'Smartphone' }).check()
  await page.getByRole('button', { name: 'Continue to space & subject' }).click()
  await page.getByRole('button', { name: 'Continue to creative brief' }).click()
  await page.getByRole('button', { name: 'Generate setup' }).click()
  await page.getByRole('link', { name: 'Continue to Capture' }).click()
}

test('direct Capture entry points to Reconstruct without a setup', async ({ page }) => {
  await page.goto('/#capture')
  await expect(page.getByRole('heading', { name: 'Take the photograph.' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Shooting steps' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Go to Reconstruct' }).click()
  await expect(page.getByRole('heading', { name: 'Plan your shoot.' })).toBeVisible()
})

test('mobile shooting sequence retains progress, revisits steps and finishes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await generate(page)
  const capture = page.getByRole('region', { name: 'Take the photograph.' })
  await expect(capture.getByText('Quiet still life', { exact: true })).toBeVisible()
  await expect(capture.getByText('Set the vase at the center of the work surface.')).toBeVisible()
  await expect(capture.getByText('Confirm whether a low plinth is available.')).toBeVisible()
  const steps = page.getByRole('navigation', { name: 'Shooting steps' })
  await expect(steps.getByRole('list').getByRole('button')).toHaveCount(4)
  await page.getByRole('button', { name: 'Expand reference photograph' }).click()
  await expect(page.getByRole('dialog', { name: 'Expanded reference photograph' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Mark complete' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('heading', { name: 'Position the camera' })).toBeFocused()
  await page.getByRole('link', { name: 'Open studio' }).click()
  await expect(page.getByRole('heading', { name: 'The studio' })).toBeVisible()
  await page.getByRole('link', { name: 'Continue to Capture' }).click()
  await expect(page.getByText('1 of 4 steps complete')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Position the camera' })).toBeVisible()
  await page.getByRole('button', { name: 'Previous' }).click()
  await expect(page.getByRole('button', { name: 'Completed', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await steps.getByRole('button', { name: 'Reset progress' }).click()
  await expect(page.getByText('0 of 4 steps complete')).toBeVisible()

  await steps.getByRole('button', { name: 'Take and review the first photograph' }).click()
  await expect(page.getByRole('link', { name: 'Upload your attempt' })).toBeVisible()

  for (const title of ['Position the subject and props', 'Position the camera', 'Match the composition', 'Take and review the first photograph']) {
    await steps.getByRole('button', { name: title, exact: true }).click()
    await page.getByRole('button', { name: 'Mark complete' }).click()
  }
  await page.getByRole('button', { name: 'Finish capture' }).click()
  await expect(page.getByRole('heading', { name: 'Your first frame is ready.' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('link', { name: 'Upload your attempt' }).click()
  await expect(page.getByRole('heading', { name: 'Refine your shot.' })).toBeVisible()
  await page.getByLabel('Choose attempt').setInputFiles(photo)
  await page.getByRole('button', { name: 'Remove attempt 01' }).click()
  await page.getByRole('link', { name: 'Capture', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your first frame is ready.' })).toBeVisible()
})

test('regeneration, inventory changes and reference removal invalidate Capture', async ({ page }) => {
  await generate(page)
  await page.getByRole('button', { name: 'Mark complete' }).click()
  await page.getByRole('link', { name: 'Open studio' }).click()
  const response = page.waitForResponse('**/api/reconstruct/setup')
  await page.getByRole('button', { name: 'Regenerate setup' }).click()
  await response
  await expect(page.getByRole('button', { name: 'Regenerate setup' })).toBeEnabled()
  await page.getByRole('link', { name: 'Continue to Capture' }).click()
  await expect(page.getByText('0 of 4 steps complete')).toBeVisible()
  await page.getByRole('button', { name: 'Mark complete' }).click()

  await page.getByRole('link', { name: 'Open studio' }).click()
  await page.getByRole('button', { name: 'Edit inventory' }).click()
  await page.getByRole('button', { name: 'Equipment', exact: false }).first().click()
  await page.getByRole('radio', { name: 'Mirrorless' }).check()
  await page.getByRole('link', { name: 'Capture', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Go to Reconstruct' })).toBeVisible()

  await page.getByRole('link', { name: 'Go to Reconstruct' }).click()
  await page.getByRole('button', { name: 'Continue to space & subject' }).click()
  await page.getByRole('button', { name: 'Continue to creative brief' }).click()
  await page.getByRole('button', { name: 'Generate setup' }).click()
  await page.getByRole('link', { name: 'Continue to Capture' }).click()
  await page.getByRole('button', { name: 'Mark complete' }).click()
  await page.getByRole('link', { name: 'Analyze, complete' }).click()
  await page.getByRole('button', { name: 'Remove photograph' }).click()
  await page.getByRole('link', { name: 'Capture', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Go to Reconstruct' })).toBeVisible()
})
