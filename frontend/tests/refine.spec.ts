import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

const reference = fileURLToPath(new URL('../src/assets/last-light.webp', import.meta.url))

async function openRefine(page: Page) {
  await page.goto('/#analyze')
  await page.getByLabel('Choose photograph', { exact: true }).setInputFiles(reference)
  await expect(page.getByRole('heading', { name: 'Reference analysis' })).toBeVisible()
  await page.getByRole('link', { name: 'Refine', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Refine your shot.' })).toBeVisible()
}

async function png(page: Page) {
  return Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 24
    const context = canvas.getContext('2d')!
    context.fillStyle = '#687049'
    context.fillRect(0, 0, 16, 24)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
}

test('Refine requires a reference and clears attempts when the reference changes', async ({ page }) => {
  await page.goto('/#refine')
  await expect(page.getByText('Add a reference photograph to start a comparison.')).toBeVisible()
  await page.getByRole('link', { name: 'Go to Analyze' }).click()
  await openRefine(page)
  await page.getByLabel('Choose attempt').setInputFiles({ name: 'first.png', mimeType: 'image/png', buffer: await png(page) })
  await expect(page.getByText('first.png')).toBeVisible()
  await page.getByRole('link', { name: 'Analyze', exact: true }).click()
  await page.getByLabel('Replace', { exact: true }).setInputFiles({
    name: 'new-reference.png', mimeType: 'image/png', buffer: await png(page),
  })
  await expect(page.getByRole('region', { name: 'Reference viewer' }).getByText('new-reference.png', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Refine', exact: true }).click()
  await expect(page.getByLabel('Choose attempt')).toBeVisible()
  await expect(page.getByText('first.png')).toHaveCount(0)
})

test('file selection, drag-and-drop addition, validation and removal stay local', async ({ page }) => {
  const analysisRequests: string[] = []
  page.on('request', (request) => { if (request.method() === 'POST') analysisRequests.push(request.url()) })
  await openRefine(page)
  const buffer = await png(page)
  const chooser = page.waitForEvent('filechooser')
  await page.getByLabel('Choose attempt').click()
  await (await chooser).setFiles({ name: 'first.png', mimeType: 'image/png', buffer })
  await expect(page.getByText('first.png')).toBeVisible()
  const refUrl = await page.getByAltText('Reference photograph', { exact: true }).getAttribute('src')
  await page.getByLabel('Add attempt').setInputFiles({ name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('invalid') })
  await expect(page.getByRole('alert')).toContainText('Export the attempt')
  await expect(page.getByText('first.png')).toBeVisible()
  const dataTransfer = await page.evaluateHandle((bytes) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([new Uint8Array(bytes)], 'second.png', { type: 'image/png' }))
    return transfer
  }, [...buffer])
  await page.getByRole('region', { name: 'Photograph comparison' }).dispatchEvent('drop', { dataTransfer })
  await expect(page.getByText('second.png')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByAltText('Reference photograph', { exact: true })).toHaveAttribute('src', refUrl!)
  await expect(page.getByRole('button', { name: 'Attempt 02', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Remove attempt 02' }).click()
  await expect(page.getByRole('button', { name: 'Attempt 01', exact: true })).toBeFocused()
  await expect(page.getByText('first.png')).toBeVisible()
  await page.getByRole('button', { name: 'Remove attempt 01' }).click()
  await expect(page.getByLabel('Choose attempt')).toBeFocused()
  expect(analysisRequests).toEqual([])
})

test('comparison modes, drag divider, zoom, pan, expanded view and preferences persist', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openRefine(page)
  await page.getByLabel('Choose attempt').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: await png(page) })
  await expect(page.getByRole('button', { name: 'Side by side' })).toHaveAttribute('aria-pressed', 'true')
  const attempt = page.getByAltText('Your attempt photograph')
  const naturalSize = await attempt.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight, getComputedStyle(image).objectFit])
  expect(naturalSize).toEqual([16, 24, 'contain'])

  await page.getByRole('button', { name: 'Slider' }).press('Enter')
  const range = page.getByRole('slider', { name: 'Divider position', exact: true })
  await range.press('ArrowRight')
  await expect(range).toHaveAttribute('aria-valuetext', '51%')
  const divider = (await page.getByTestId('comparison-divider').boundingBox())!
  await page.mouse.move(divider.x + divider.width / 2, divider.y + divider.height / 2)
  await page.mouse.down()
  await page.mouse.move(divider.x + divider.width / 2 + 180, divider.y + divider.height / 2)
  await page.mouse.up()
  expect(Number(await page.getByRole('slider', { name: /Divider position/ }).inputValue())).toBeGreaterThan(50)
  await page.getByRole('button', { name: 'Overlay' }).click()
  await page.getByRole('slider', { name: /Attempt opacity/ }).fill('72')
  await expect(page.getByRole('slider', { name: /Attempt opacity/ })).toHaveValue('72')

  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(page.getByText('Zoom crops the view.', { exact: false })).toBeVisible()
  await page.getByRole('group', { name: /Combined viewport/ }).press('ArrowRight')
  await expect(attempt).toHaveAttribute('style', /translate\(8%, 0%\) scale\(1.5\)/)
  const expand = page.getByRole('button', { name: 'Expand' })
  await expand.press('Enter')
  const expanded = page.getByRole('dialog', { name: 'Expanded photograph comparison' })
  await expect(expanded.getByRole('slider', { name: /Attempt opacity/ })).toHaveValue('72')
  await expect(expanded.getByRole('button', { name: 'Side by side' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(expand).toBeFocused()
  await page.getByRole('link', { name: 'Capture', exact: true }).click()
  await page.getByRole('link', { name: 'Refine', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Overlay' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('slider', { name: /Attempt opacity/ })).toHaveValue('72')
  await expect(page.getByLabel('Comparison zoom')).toHaveText('150%')
  await page.getByRole('button', { name: 'Fit' }).click()
  await expect(page.getByLabel('Comparison zoom')).toHaveText('100%')
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(page.getByRole('button', { name: 'Side by side' })).toHaveAttribute('aria-pressed', 'true')
})

test('critiques stay with their attempts across navigation and concurrent selection', async ({ page }) => {
  let requests = 0
  let release: () => void = () => {}
  const responseGate = new Promise<void>((resolve) => { release = resolve })
  let finishSecond = () => {}
  const secondGate = new Promise<void>((resolve) => { finishSecond = resolve })
  await page.route('**/api/refine/comparison', async (route) => {
    requests += 1
    const { reference, attempt, context } = route.request().postDataJSON()
    expect(reference.length).toBeGreaterThan(100)
    expect(attempt.length).toBeGreaterThan(20)
    expect(context).toBeNull()
    if (requests === 1) {
      await responseGate
      return route.fulfill({ status: 503, json: { detail: 'The model service is busy.' } })
    }
    const second = requests === 3
    if (second) await secondGate
    const summary = { mean: .2, contrast: .4, shadows: .5, midtones: .4, highlights: .1, aspect_ratio: 1.5 }
    return route.fulfill({ json: {
      critique: {
        assessment: second ? 'The second frame has a darker background.' : 'The attempt is brighter behind the subject.',
        matches: [{ observation: 'Both use a centered subject.', evidence: 'The subject sits at mid-frame.' }],
        adjustments: [{ observation: 'The background is brighter.', evidence: 'The edge is less distinct.' }],
        actions: [{ action: 'Move the subject away from the wall.', expected_improvement: 'More separation from the background.' }],
      },
      measurements: { reference: summary, attempt: summary,
        difference: Object.fromEntries(Object.keys(summary).map((key) => [key, key === 'aspect_ratio' ? .0002 : key === 'mean' ? (second ? -.1 : .2) : key === 'contrast' && second ? .1 : 0])),
        reference_palette: [{ hex: '#000000', share: 1 }], attempt_palette: [{ hex: '#FFFFFF', share: 1 }],
      },
    } })
  })
  await openRefine(page)
  const buffer = await png(page)
  await page.getByLabel('Choose attempt').setInputFiles({ name: 'first.png', mimeType: 'image/png', buffer })
  await page.getByRole('button', { name: 'Slider' }).click()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  expect(requests).toBe(0)
  await page.getByRole('button', { name: 'Compare photographs' }).click()
  await expect(page.getByText('Examining both frames', { exact: false })).toBeVisible()
  release()
  await expect(page.getByRole('alert')).toHaveText('The model service is busy.')
  await expect(page.getByAltText('Your attempt photograph')).toBeVisible()
  await page.getByRole('button', { name: 'Retry comparison' }).click()
  await expect(page.getByText('The attempt is brighter behind the subject.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Measured differences' })).toBeVisible()
  await expect(page.getByRole('row', { name: /Aspect ratio/ })).toContainText('+0.0002')
  await expect(page.getByText('Move the subject away from the wall.')).toBeVisible()
  await page.getByRole('button', { name: 'Overlay' }).click()
  await page.getByRole('slider', { name: /Attempt opacity/ }).fill('75')
  expect(requests).toBe(2)
  await page.getByLabel('Add attempt').setInputFiles({ name: 'replacement.png', mimeType: 'image/png', buffer })
  await expect(page.getByText('replacement.png')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Compare photographs' })).toBeVisible()
  await expect(page.getByText('The attempt is brighter behind the subject.')).toBeHidden()
  expect(requests).toBe(2)
  await page.getByRole('button', { name: 'Compare photographs' }).click()
  await expect(page.getByRole('button', { name: 'Comparing photographs…' })).toBeDisabled()
  await page.getByRole('button', { name: 'Attempt 01', exact: true }).press('Space')
  await expect(page.getByText('The attempt is brighter behind the subject.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Measured differences' })).toBeVisible()
  finishSecond()
  await page.getByRole('link', { name: 'Capture', exact: true }).click()
  await page.getByRole('link', { name: 'Refine', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Attempt 01', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Attempt 02', exact: true }).click()
  await expect(page.getByText('The second frame has a darker background.')).toBeVisible()
  expect(requests).toBe(3)
  const progress = page.getByRole('region', { name: 'Between attempts' })
  await expect(progress.getByLabel('Compare with')).toHaveValue('1')
  await expect(progress.getByAltText('Reference')).toBeVisible()
  await expect(progress.getByText('Closer', { exact: true })).toHaveCount(1)
  await expect(progress.getByText('Farther', { exact: true })).toHaveCount(1)
  await expect(progress.getByText('Unchanged', { exact: true })).toHaveCount(4)
  await expect(progress.getByText('Move the subject away from the wall.')).toBeVisible()

  await page.getByLabel('Add attempt').setInputFiles({ name: 'third.png', mimeType: 'image/png', buffer })
  await expect(progress).toBeHidden()
  await page.getByRole('button', { name: 'Compare photographs' }).click()
  await expect(progress.getByLabel('Compare with')).toHaveValue('2')
  await progress.getByLabel('Compare with').selectOption('1')
  await expect(progress.getByText('Unchanged', { exact: true })).toHaveCount(6)
  await page.getByRole('button', { name: 'Remove attempt 01' }).click()
  await expect(progress.getByLabel('Compare with')).toHaveValue('2')
  await page.getByRole('button', { name: 'Remove attempt 02' }).click()
  await expect(progress).toBeHidden()
  expect(requests).toBe(4)
})
