import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test, type FileChooser, type Locator, type Page } from '@playwright/test'

const referencePath = fileURLToPath(new URL('../src/assets/last-light.webp', import.meta.url))
const welcomeTitle = 'Read the light.'
const referenceTitle = 'Reference analysis'

async function chooseFile(page: Page, control: Locator, files: Parameters<FileChooser['setFiles']>[0]) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), control.click()])
  await chooser.setFiles(files)
}

function viewer(page: Page) {
  return page.getByRole('region', { name: 'Reference viewer' })
}

async function expectPhotograph(page: Page, filename: string) {
  await expect(page.getByRole('heading', { name: referenceTitle })).toBeVisible()
  await expect(viewer(page).getByText(filename)).toBeVisible()
  await expect.poll(() => viewer(page).getByAltText('Selected reference photograph')
    .evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await expect(page.getByRole('button', { name: 'Analyze photograph' })).toBeVisible()
}

test('native picker opens the viewer and supports replacement, removal, and the same file', async ({ page }) => {
  const analysisRequests: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/api/reference/analysis')) analysisRequests.push(request.method())
  })
  await page.goto('/#analyze')
  await expect(page.getByRole('heading', { name: welcomeTitle })).toBeVisible()
  await chooseFile(page, page.getByLabel('Choose photograph', { exact: true }), referencePath)
  await expectPhotograph(page, 'last-light.webp')

  const grid = viewer(page).getByRole('button', { name: 'Rule-of-thirds grid' })
  await grid.click()
  await expect(grid).toHaveAttribute('aria-pressed', 'true')
  await chooseFile(page, viewer(page).getByLabel('Replace', { exact: true }), referencePath)
  await expectPhotograph(page, 'last-light.webp')
  await expect(grid).toHaveAttribute('aria-pressed', 'false')

  const differentlyLabeled = { name: 'reference.jpg', mimeType: 'image/jpeg', buffer: await readFile(referencePath) }
  await chooseFile(page, viewer(page).getByLabel('Replace', { exact: true }), differentlyLabeled)
  await expectPhotograph(page, 'reference.jpg')
  await viewer(page).getByRole('button', { name: 'Remove photograph' }).click()
  await expect(page.getByRole('heading', { name: welcomeTitle })).toBeVisible()
  await expect(page.getByLabel('Choose photograph', { exact: true })).toBeFocused()
  await chooseFile(page, page.getByLabel('Choose photograph', { exact: true }), differentlyLabeled)
  await expectPhotograph(page, 'reference.jpg')
  expect(analysisRequests).toHaveLength(0)
})

test('unsupported content gets an actionable error before upload and can be replaced', async ({ page }) => {
  await page.goto('/#analyze')
  await chooseFile(page, page.getByLabel('Choose photograph', { exact: true }), {
    name: 'unsupported.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image'),
  })
  await expect(page.getByRole('alert')).toContainText('Export it in a supported format')
  await expect(page.getByRole('heading', { name: welcomeTitle })).toBeVisible()
  await chooseFile(page, page.getByLabel('Choose photograph', { exact: true }), referencePath)
  await expectPhotograph(page, 'last-light.webp')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('desktop file drag and drop opens the same viewer', async ({ page, context }) => {
  await page.goto('/#analyze')
  const target = page.locator('.drop-target')
  await target.scrollIntoViewIfNeeded()
  const bounds = (await target.boundingBox())!
  const session = await context.newCDPSession(page)
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
    await session.send('Input.dispatchDragEvent', {
      type, x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2,
      data: { items: [], files: [referencePath], dragOperationsMask: 1 },
    })
  }
  await expectPhotograph(page, 'last-light.webp')
})

for (const width of [1440, 1600, 1920, 390]) {
  test(`welcome and viewer use the workspace at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width > 390 ? 1000 : 844 })
    await page.goto('/#analyze')
    const welcome = page.locator('.welcome')
    const portrait = welcome.locator('img')
    await expect.poll(() => portrait.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
    const welcomeBounds = (await welcome.boundingBox())!
    const photoBounds = (await portrait.boundingBox())!
    const headline = page.getByRole('heading', { name: welcomeTitle })
    if (width > 390) {
      expect(welcomeBounds.width / width).toBeGreaterThan(0.9)
      expect(photoBounds.width / welcomeBounds.width).toBeGreaterThan(0.55)
      expect(photoBounds.width / welcomeBounds.width).toBeLessThan(0.60)
      expect(await headline.evaluate((element) => element.clientHeight /
        parseFloat(getComputedStyle(element).lineHeight))).toBeLessThan(1.1)
    } else {
      expect((await headline.boundingBox())!.y).toBeGreaterThan(welcomeBounds.y + photoBounds.height)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS) {
      await page.screenshot({ path: testInfo.outputPath('welcome.png'), fullPage: true })
    }
    await chooseFile(page, page.getByLabel('Choose photograph', { exact: true }), referencePath)
    await expectPhotograph(page, 'last-light.webp')
    const uploadedBounds = (await page.locator('.analysis-layout').boundingBox())!
    expect(uploadedBounds.width).toBeCloseTo(welcomeBounds.width, 0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS) {
      await page.screenshot({ path: testInfo.outputPath('uploaded.png'), fullPage: true })
    }
  })
}

test('recovers from a browser network failure and retains live analysis across stages', async ({ page }, testInfo) => {
  test.skip(process.env.DIRECTOR_LIVE_TEST !== '1', 'Set DIRECTOR_LIVE_TEST=1 to use the course gateway.')
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 1600, height: 1000 })
  await page.goto('/#analyze')
  await chooseFile(page, page.getByLabel('Choose photograph', { exact: true }), referencePath)
  await expectPhotograph(page, 'last-light.webp')
  const request = '**/api/reference/analysis'
  await page.route(request, (route) => route.abort('internetdisconnected'))
  await page.getByRole('button', { name: 'Analyze photograph' }).click()
  await expect(page.getByRole('alert')).toContainText('could not reach the analysis service')
  await page.unroute(request)
  if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS) {
    await page.screenshot({ path: testInfo.outputPath('network-error.png'), fullPage: true })
  }

  const response = page.waitForResponse((candidate) => candidate.url().endsWith('/api/reference/analysis'), { timeout: 100_000 })
  await page.getByRole('button', { name: 'Retry analysis' }).click()
  await expect(page.getByText('Reading the photograph', { exact: true })).toBeVisible()
  if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS) {
    await page.screenshot({ path: testInfo.outputPath('loading.png'), fullPage: true })
  }
  expect((await response).status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Frame study' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Palette & tone' })).toBeVisible()
  await expect(page.locator('.histogram-bars span')).toHaveCount(32)
  await expect(page.getByRole('heading', { name: 'Inside the frame' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Behind the frame' })).toBeVisible()

  await viewer(page).getByRole('button', { name: 'Zoom in' }).click()
  await expect(viewer(page).getByRole('status', { name: 'Zoom relative to fit' })).toHaveText('150%')
  await viewer(page).getByRole('button', { name: 'Fit' }).click()
  await viewer(page).getByRole('button', { name: 'Rule-of-thirds grid' }).click()
  await expect(viewer(page).locator('.thirds-grid i')).toHaveCount(4)
  await viewer(page).getByRole('button', { name: 'Expand preview' }).click()
  await expect(page.getByRole('dialog', { name: 'Expanded photograph preview' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS) {
    await page.screenshot({ path: testInfo.outputPath('results.png') })
  }
  await page.getByRole('link', { name: 'Continue to Reconstruct' }).click()
  await expect(page).toHaveURL(/#reconstruct/)
  await expect(page.getByRole('heading', { name: 'Plan your shoot.' })).toBeVisible()
  await expect(page.getByAltText('Current reference photograph')).toBeVisible()
  await expect(page.locator('.planning-reference-findings')).toContainText('Composition')
  await expect(page.locator('.planning-reference-findings dd')).toHaveCount(2)
  await page.getByRole('radio', { name: 'Smartphone' }).check()
  if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS) {
    await page.screenshot({ path: testInfo.outputPath('reconstruct-reference.png'), fullPage: true })
  }
  await page.getByRole('navigation', { name: 'Photography workflow' }).getByRole('link', { name: 'Analyze, complete' }).click()
  await expect(page.getByRole('heading', { name: 'Frame study' })).toBeVisible()
  await expect(viewer(page).getByText('last-light.webp')).toBeVisible()
  await expect(viewer(page).locator('.thirds-grid i')).toHaveCount(4)
  await page.getByRole('link', { name: 'Reconstruct', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Smartphone' })).toBeChecked()
  await expect(page.getByAltText('Current reference photograph')).toBeVisible()
  const inventorySections = page.getByRole('navigation', { name: 'Inventory sections' })
  await inventorySections.getByRole('button', { name: 'Creative brief' }).click()
  await page.getByRole('radio', { name: 'Simplicity' }).check()
  await page.getByLabel('Use only equipment you already have?').selectOption('yes')
  const setupRoute = '**/api/reconstruct/setup'
  await page.route(setupRoute, (route) => route.abort('internetdisconnected'))
  await page.getByRole('button', { name: 'Generate setup' }).click()
  await expect(page.getByRole('alert')).toContainText('could not reach the setup service')
  await page.unroute(setupRoute)

  async function collectSetup(action: string) {
    const response = page.waitForResponse((item) => item.url().endsWith('/api/reconstruct/setup'), { timeout: 100_000 })
    await page.getByRole('button', { name: action }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Matching the reference' })).toBeVisible()
    const completed = await response
    expect(completed.status(), await completed.text()).toBe(200)
    const setup = await completed.json()
    await expect(page.getByRole('article', { name: setup.title ?? 'Shoot plan' })).toBeVisible()
    return setup
  }

  const phone = await collectSetup('Retry setup')
  expect(phone.scene.bounds.unit).toBe('relative')
  expect(phone.scene.objects.map((item: { source: string }) => item.source).sort()).toEqual(['camera', 'subject'])
  expect(phone.settings).toEqual([])
  expect(phone.clarifications.length).toBeGreaterThan(0)
  await page.getByRole('link', { name: 'Capture', exact: true }).click()
  await page.getByRole('link', { name: 'Reconstruct', exact: true }).click()
  await expect(page.getByRole('article', { name: phone.title ?? 'Shoot plan' })).toBeVisible()

  // Hold a regeneration in a browser route and edit the inputs before its response.
  // This does not reach the gateway and reuses the genuine live result as the delayed payload.
  let release = () => {}
  const gate = new Promise<void>((resolve) => { release = resolve })
  await page.route(setupRoute, async (route) => {
    await gate
    await route.fulfill({ json: phone }).catch(() => {})
  })
  const inflight = page.waitForRequest((item) => item.url().endsWith('/api/reconstruct/setup'))
  await page.getByRole('button', { name: 'Regenerate setup' }).click()
  await inflight
  await expect(page.getByText('Reworking the setup around your inventory…')).toBeVisible()
  await page.getByRole('button', { name: 'Edit inventory' }).click()
  await inventorySections.getByRole('button', { name: 'Equipment' }).click()
  await page.getByRole('radio', { name: 'Mirrorless' }).check()
  release()
  await page.unroute(setupRoute)
  await expect(page.getByRole('button', { name: 'View current setup' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Continuous LED', exact: true }).click()
  await page.getByText('Camera model & lenses', { exact: false }).click()
  await page.getByRole('checkbox', { name: 'Aperture' }).check()
  await inventorySections.getByRole('button', { name: 'Space & subject' }).click()
  await page.getByLabel('Shooting location').selectOption('indoor')
  await page.getByText('Measured dimensions', { exact: false }).click()
  await page.getByLabel('Measurement units').selectOption('m')
  await page.getByLabel('Length (m)').fill('4')
  await page.getByLabel('Width (m)').fill('3')
  await page.getByLabel('Height (m)').fill('2.5')
  await page.getByLabel('Placement or movement limits').fill('Keep a clear route to the room door.')
  await inventorySections.getByRole('button', { name: 'Creative brief' }).click()
  await page.getByRole('radio', { name: 'Visual similarity' }).check()
  const professional = await collectSetup('Generate setup')
  expect(professional.scene.bounds.unit).toBe('m')
  expect(professional.scene.objects.some((item: { item_id: string }) => item.item_id === 'light:Continuous LED')).toBe(true)
  expect(professional.clearance_check).toBeTruthy()
  for (const [name, setup] of [['phone', phone], ['professional', professional]] as const) {
    console.log(`Live ${name} example:`, JSON.stringify({
      direction: setup.direction, framing: setup.framing,
      objects: setup.scene.objects.map(({ label, placement }: { label: string; placement: string }) => ({ label, placement })),
      settings: setup.settings, clarifications: setup.clarifications, compromises: setup.compromises,
    }))
  }
  if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS) {
    await page.screenshot({ path: testInfo.outputPath('studio-director-desktop.png') })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await expect(page.getByRole('article', { name: professional.title ?? 'Shoot plan' })).toBeVisible()
  if (process.env.DIRECTOR_CAPTURE_SCREENSHOTS) {
    await page.screenshot({ path: testInfo.outputPath('studio-director-mobile.png'), fullPage: true })
  }
  await page.getByRole('link', { name: 'Analyze, complete' }).click()
  await viewer(page).getByRole('button', { name: 'Remove photograph' }).click()
  await page.getByRole('link', { name: 'Reconstruct', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Generate setup' })).toBeDisabled()
  await expect(page.getByRole('article', { name: professional.title ?? 'Shoot plan' })).toHaveCount(0)

})

test('keyboard preview restores focus and a corrupt replacement keeps the reference', async ({ page }) => {
  await page.goto('/#analyze')
  await page.getByLabel('Choose photograph', { exact: true }).setInputFiles(referencePath)
  await expectPhotograph(page, 'last-light.webp')
  const expand = viewer(page).getByRole('button', { name: 'Expand preview' })
  await expand.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Expanded photograph preview' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Close expanded preview' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(expand).toBeFocused()
  await viewer(page).getByLabel('Replace', { exact: true }).setInputFiles({
    name: 'corrupt.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
  })
  await expect(page.getByRole('alert')).toContainText('This photograph could not be opened.')
  await expectPhotograph(page, 'last-light.webp')
  await page.getByRole('link', { name: 'Capture', exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Take the photograph.' })).toBeFocused()
  await expect(page.getByRole('link', { name: 'Go to Reconstruct' })).toBeVisible()
})

test('browser history closes an expanded viewer when leaving its stage', async ({ page }) => {
  await page.goto('/#capture')
  await page.getByRole('link', { name: 'Analyze', exact: true }).click()
  await page.getByLabel('Choose photograph', { exact: true }).setInputFiles(referencePath)
  await viewer(page).getByRole('button', { name: 'Expand preview' }).press('Enter')
  await expect(page.getByRole('dialog', { name: 'Expanded photograph preview' })).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/#capture$/)
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Take the photograph.' })).toBeFocused()
  await page.getByRole('link', { name: 'Go to Reconstruct' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Plan your shoot.' })).toBeVisible()
})
