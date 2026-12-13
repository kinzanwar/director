import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import type { PhotographySetup, SceneObject } from '../src/lib/setup'
import type { ReferenceAnalysis } from '../src/lib/analysis'

test.use({ hasTouch: true })

const referencePath = fileURLToPath(new URL('../src/assets/last-light.webp', import.meta.url))
const estimate = { assessment: 'Possible side light', evidence: 'Lighting falls off across the face.', confidence: 'medium' } as const

// Isolated API fixtures let the UI exercise particular valid scene layouts without model variability.
const analysisFixture: ReferenceAnalysis = {
  observations: { lighting: 'A band of warm light crosses the face.', shadows: 'Dense shadows fall away to the left.',
    composition: 'The subject sits high and right of center.', background: 'Dark wall.',
    color_temperature: 'Warm amber light.', aesthetic: 'Quiet, low-key portrait.' },
  inferences: { light_direction: estimate, light_softness: estimate, camera_perspective: estimate },
  measurements: { width: 1536, height: 1024, palette: [{ hex: '#55473D', share: 1 }],
    luminance: { mean: .1, shadows: 1, midtones: 0, highlights: 0, contrast: .2, histogram: [1, ...Array(31).fill(0)] } },
}

function obj(id: string, label: string, category: SceneObject['category'], x: number, y: number, heading: number, input: Partial<SceneObject> = {}): SceneObject {
  return {
    id, label, category, x, y, heading, elevation: null, fixed: false, role: null, item_id: null,
    source: category === 'camera' ? 'camera' : category === 'subject' ? 'subject' : 'inventory',
    purpose: 'Keep the silhouette distinct.', placement: 'Align before taking the first frame.',
    reference_cue: 'The main shape is high in the frame.', ...input,
  }
}

const relative = { unit: 'relative', width: 1, depth: 1, height: null } as const
const cases = [
  {
    name: 'phone with a stationary window',
    camera: 'Smartphone', glyph: 'phone', width: 1440,
    bounds: relative,
    objects: [
      obj('camera', 'Phone camera', 'camera', .44, .2, 12),
      obj('subject', 'Portrait subject', 'subject', .56, .63, 205),
      obj('window', 'Side window', 'window', 0, .67, 90, { fixed: true, source: 'window', role: 'primary' }),
    ],
  },
  {
    name: 'professional camera, key and fill',
    camera: 'Mirrorless', glyph: 'camera', width: 1600,
    bounds: { unit: 'm', width: 4.8, depth: 3.9, height: 2.7 } as const,
    objects: [
      obj('camera', 'Mirrorless camera', 'camera', 2.15, .72, 11, { elevation: 1.45, relation: { kind: 'mounted', parent_id: 'stand' } }),
      obj('subject', 'Portrait subject', 'subject', 2.45, 2.2, 193),
      obj('key-light', 'Continuous LED', 'light', 1.08, 2.75, 108, { item_id: 'light:Continuous LED', role: 'primary', elevation: 1.8 }),
      obj('fill-light', 'Ring light', 'light', 3.56, 1.94, 290, { item_id: 'light:Ring light', role: 'supplementary' }),
      obj('softbox', 'Softbox', 'modifier', 1.36, 2.55, 108, { item_id: 'modifier:Softbox', relation: { kind: 'shapes', parent_id: 'key-light' } }),
      obj('background', 'Backdrop paper', 'background', 2.46, 3.33, 180, { item_id: 'background:Backdrop paper' }),
      obj('stand', 'Tripod', 'support', 2.15, .72, 0, { item_id: 'support:Tripod' }),
    ],
  },
  {
    name: 'cat inside basket on dining table by a window',
    camera: 'Compact camera', glyph: 'camera', width: 1440, subjectType: 'animal',
    bounds: relative,
    objects: [
      obj('camera', 'Compact camera', 'camera', .32, .17, 20),
      obj('subject', 'Cat on the dining table', 'subject', .56, .61, 205, { short_label: 'Cat', appearance: 'cat',
        relation: { kind: 'inside', parent_id: 'basket' } }),
      obj('table', 'Dining table', 'background', .56, .61, 0, { fixed: true, source: 'fixed_surface', appearance: 'table' }),
      obj('basket', 'Fabric basket', 'prop', .56, .61, 0, { item_id: 'basket-fixture', appearance: 'basket', relation: { kind: 'on', parent_id: 'table' } }),
      obj('window', 'Dining room window', 'window', 0, .66, 90, { fixed: true, source: 'window', role: 'primary' }),
      obj('curtain', 'Sheer curtain', 'modifier', 0, .66, 90, { item_id: 'modifier:Curtain', appearance: 'curtain', relation: { kind: 'covers', parent_id: 'window' } }),
    ],
  },
  {
    name: 'limited kit for a tabletop product',
    camera: 'Smartphone', glyph: 'phone', width: 390, subjectType: 'object',
    bounds: relative,
    objects: [
      obj('camera', 'Phone camera', 'camera', .46, .21, 0),
      obj('subject', 'Tabletop product', 'subject', .5, .66, 180),
    ],
  },
] as const

for (const scenario of cases) {
  test(`studio renders and inspects ${scenario.name}`, async ({ page }, testInfo) => {
    const setup: PhotographySetup = {
      title: 'Soft window study',
      direction: 'Shape a quiet, low-key frame',
      strategy: 'Place the camera and subject first; check the direction of any available light.',
      framing: 'Leave space above the subject.', lens_id: null, settings: [],
      scene: { bounds: scenario.bounds, objects: [...scenario.objects] },
      compromises: ['The shadow edge may differ from the reference.'],
      clarifications: scenario.objects.length === 2 ? ['Is there any usable fixed light?'] : [],
      clearance_check: null, optional_household_alternative: null,
    }
    let setupRequests = 0
    await page.route('**/api/reference/analysis', (route) => route.fulfill({ json: analysisFixture }))
    await page.route('**/api/reconstruct/setup', (route) => {
      setupRequests += 1
      return route.fulfill({ json: setup })
    })
    await page.setViewportSize({ width: scenario.width, height: scenario.width > 500 ? 1000 : 844 })
    await page.goto('/#analyze')
    const chooser = page.waitForEvent('filechooser')
    await page.getByLabel('Choose photograph', { exact: true }).click()
    await (await chooser).setFiles(referencePath)
    await page.getByRole('button', { name: 'Analyze photograph' }).click()
    await page.getByRole('link', { name: 'Continue to Reconstruct' }).click()
    await page.getByRole('radio', { name: scenario.camera, exact: true }).check()
    for (const item of scenario.objects) {
      if (!item.item_id) continue
      if (item.id === 'basket') {
        await page.getByText('Props', { exact: false }).first().click()
        await page.getByRole('button', { name: 'Add custom item to Props' }).click()
        await page.getByLabel('Custom item name').fill('Fabric basket')
        await page.getByRole('button', { name: 'Add item', exact: true }).click()
        continue
      }
      if (item.category === 'modifier') await page.getByText('Ways to shape light', { exact: false }).first().click()
      if (item.category === 'background') await page.getByText('Backgrounds & surfaces', { exact: false }).first().click()
      if (item.category === 'support') await page.getByText('Supports & accessories', { exact: false }).first().click()
      await page.getByRole('button', { name: item.id === 'curtain' ? 'Curtain' : item.label, exact: true }).click()
    }
    if ('subjectType' in scenario || scenario.bounds.unit === 'm' || scenario.objects.some(({ category }) => category === 'window')) {
      await page.getByRole('button', { name: 'Space & subject', exact: true }).click()
      if ('subjectType' in scenario) await page.getByLabel('Subject type').selectOption(scenario.subjectType)
      if (scenario.bounds.unit === 'm') {
        await page.getByText('Measured dimensions', { exact: false }).click()
        await page.getByLabel('Measurement units').selectOption('m')
        await page.getByLabel('Width (m)').fill(String(scenario.bounds.width))
        await page.getByLabel('Length (m)').fill(String(scenario.bounds.depth))
        await page.getByLabel('Height (m)').fill(String(scenario.bounds.height))
      } else if (scenario.objects.some(({ category }) => category === 'window')) {
        await page.getByLabel('Window light in this space').selectOption('available')
        await page.getByLabel('Window position').selectOption('side')
        if ('subjectType' in scenario) await page.getByLabel('Fixed backgrounds or surfaces').fill('Dining table')
      }
    }
    await page.getByRole('button', { name: 'Creative brief', exact: true }).click()
    await page.getByRole('button', { name: 'Generate setup' }).click()

    const canvas = page.getByRole('region', { name: 'Studio canvas', exact: true })
    const diagram = canvas.getByRole('group', { name: /Overhead studio diagram/ })
    const camera = diagram.getByRole('button', { name: scenario.objects[0].label })
    const inspector = page.getByRole('region', { name: 'Studio inspector' })
    await expect(page.getByRole('heading', { name: 'The studio' })).toBeVisible()
    await expect(page.getByAltText('Current reference photograph')).toBeVisible()
    await expect(inspector.getByRole('article', { name: setup.title })).toBeVisible()
    await expect(canvas.locator('[data-scene-object]')).toHaveCount(scenario.objects.length)
    await expect(camera).toHaveAttribute('data-glyph', scenario.glyph)
    await expect(camera).toHaveAttribute('transform', new RegExp(`rotate\\(${scenario.objects[0].heading}\\)`))
    if ('subjectType' in scenario) {
      await expect(canvas.locator('[data-scene-object="subject"]')).toHaveAttribute('data-glyph', scenario.subjectType === 'animal' ? 'cat' : 'product')
    }
    if (scenario.width === 390) {
      await camera.scrollIntoViewIfNeeded()
      const position = (await camera.boundingBox())!
      await page.touchscreen.tap(position.x + position.width / 2, position.y + position.height / 2)
    } else {
      await camera.focus()
      await camera.press('Enter')
    }
    await expect(camera).toHaveAttribute('aria-pressed', 'true')
    await expect(inspector.getByRole('heading', { name: scenario.objects[0].label })).toBeVisible()
    await expect(inspector.getByText('Reference cue')).toBeVisible()
    await expect(canvas.locator('.studio-framing.studio-active')).toHaveCount(1)

    if (scenario.objects.some(({ id }) => id === 'basket')) {
      const subject = diagram.locator('[data-scene-object="subject"]')
      await expect(subject).toHaveAttribute('data-parent', 'basket')
      await expect(diagram.locator('[data-scene-object="basket"]')).toHaveAttribute('data-parent', 'table')
      await expect(diagram.locator('[data-scene-object="curtain"]')).toHaveAttribute('data-parent', 'window')
      await expect.poll(() => diagram.locator('[data-scene-object]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-scene-object')).filter((id) => ['table', 'basket', 'subject'].includes(id ?? '')))).toEqual(['table', 'basket', 'subject'])
      await page.getByLabel('Inspect scene object').selectOption('subject')
      await expect(inspector.getByText('Sits inside')).toBeVisible()
      await inspector.getByRole('button', { name: 'Fabric basket' }).click()
      await expect(inspector.getByText('Rests on')).toBeVisible()
      await inspector.getByRole('button', { name: 'Dining table' }).click()
      await expect(inspector.getByRole('heading', { name: 'Dining table' })).toBeVisible()
      await page.getByLabel('Inspect scene object').selectOption('subject')
    }
    if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS) {
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: testInfo.outputPath('studio.png'), fullPage: true })
    }

    await canvas.getByRole('button', { name: 'Grid', exact: true }).click()
    await canvas.getByRole('button', { name: 'Labels', exact: true }).click()
    if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS) {
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: testInfo.outputPath('no-labels.png'), fullPage: true })
    }
    await canvas.getByRole('button', { name: 'Light coverage', exact: true }).click()
    await canvas.getByRole('button', { name: 'Camera framing', exact: true }).click()
    await expect(canvas.getByTestId('studio-grid')).toHaveCount(0)
    await expect(canvas.getByTestId('studio-label')).toHaveCount(0)
    await expect(canvas.locator('.studio-framing, .studio-coverage')).toHaveCount(0)
    await canvas.getByRole('button', { name: 'Zoom in' }).click()
    await expect(canvas.getByLabel('Studio zoom')).toHaveText('125%')
    const transform = await canvas.getByTestId('studio-viewport').getAttribute('transform')
    await diagram.focus()
    await diagram.press('ArrowRight')
    await expect(canvas.getByTestId('studio-viewport')).not.toHaveAttribute('transform', transform!)
    await canvas.getByRole('button', { name: 'Fit scene' }).click()
    await expect(canvas.getByLabel('Studio zoom')).toHaveText('100%')
    if (scenario.width > 500) {
      await diagram.scrollIntoViewIfNeeded()
      const beforeDrag = await canvas.getByTestId('studio-viewport').getAttribute('transform')
      const board = (await diagram.boundingBox())!
      await page.mouse.move(board.x + 12, board.y + 12)
      await page.mouse.down()
      await page.mouse.move(board.x + 49, board.y + 38, { steps: 4 })
      await page.mouse.up()
      await expect(canvas.getByTestId('studio-viewport')).not.toHaveAttribute('transform', beforeDrag!)
    }
    await canvas.getByRole('button', { name: 'Reset view' }).click()
    await expect(canvas.getByTestId('studio-grid')).toHaveCount(1)
    await expect(canvas.getByTestId('studio-label').first()).toBeVisible()
    await expect(canvas.locator('.studio-framing')).toHaveCount(1)
    await expect(canvas.locator('.studio-coverage')).toHaveCount(
      scenario.objects.filter(({ category }) => category === 'light' || category === 'window').length,
    )
    await expect(inspector.getByRole('article', { name: setup.title })).toBeVisible()
    if (scenario.objects.some(({ id }) => id === 'basket')) {
      await page.getByLabel('Inspect scene object').selectOption('subject')
      await expect(canvas.getByText('Cat', { exact: true })).toBeVisible()
    }
    await canvas.getByRole('button', { name: 'Expand' }).click()
    const expanded = page.getByRole('dialog', { name: 'Expanded photography studio' })
    await expect(expanded).toBeVisible()
    if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS) await page.screenshot({ path: testInfo.outputPath('expanded.png') })
    await expanded.getByRole('button', { name: 'Zoom in' }).click()
    await expanded.getByRole('button', { name: 'Close preview' }).click()
    await expect(expanded).toBeHidden()
    await expect(canvas.getByLabel('Studio zoom')).toHaveText('125%')
    const subject = scenario.objects[1]
    await page.getByLabel('Inspect scene object').selectOption(subject.id)
    await expect(diagram.getByRole('button', { name: subject.label })).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(scenario.width)
    if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS && scenario.objects.some(({ id }) => id === 'basket')) {
      await canvas.getByRole('button', { name: 'Fit scene' }).click()
      await page.setViewportSize({ width: 390, height: 844 })
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: testInfo.outputPath('cat-mobile.png'), fullPage: true })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    }
    expect(setupRequests).toBe(1)
  })
}
