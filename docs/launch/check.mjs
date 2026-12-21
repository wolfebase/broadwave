// Run against staged Pages output. No tuner, app backend or external accounts required.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../../web/package.json', import.meta.url))
const { chromium } = require('playwright')
const root = new URL(process.argv[2])
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
const errors = []
const page = await browser.newPage({ reducedMotion: 'reduce' })
page.setDefaultTimeout(5000)
page.on('pageerror', error => errors.push(error.message))
page.on('response', response => {
  if (response.status() >= 400) errors.push(response.url())
})

async function checkLinks() {
  const links = await page.locator('a[href], img[src], video[src], link[rel="stylesheet"]').evaluateAll(
    elements => [...new Set(elements.map(e => e.href || e.src))])
  for (const href of links) {
    const url = new URL(href)
    if (url.origin !== root.origin) continue
    const result = await page.request.get(href)
    assert.equal(result.status(), 200, href)
    if (url.hash) assert.ok((await result.text()).includes('id="' + url.hash.slice(1) + '"'), href)
  }
}

async function checkWidth() {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'Horizontal overflow at ' + page.viewportSize().width)
}

try {
  await page.goto(root.href)
  await checkLinks()
  assert.equal(await page.locator('video').getAttribute('src'), null, 'No video download on arrival')
  for (const width of [320, 390, 768, 920, 1440, 1920]) {
    await page.setViewportSize({ width, height: 844 })
    await checkWidth()
    await page.locator('.intro a').click()
    await page.locator('#host').waitFor()
    for (const host of ['linux', 'mac', 'unraid', 'nas', 'windows', 'binary']) {
      await page.selectOption('#host', host)
      assert.equal(await page.locator('#recipe > div:visible').count(), 1)
      assert.ok(await page.locator('#' + host).isVisible())
      assert.equal(await page.locator('.command').isVisible(), ['linux', 'mac'].includes(host))
      await checkWidth()
    }
    await page.locator('#connect summary').click()
    assert.ok(await page.locator('#connect div').isVisible())
    await page.locator('header .cta').click()
    await page.locator('#demo div').waitFor()
    for (const item of await page.locator('.chapters details').all()) {
      if (!(await item.evaluate(e => e.open))) await item.locator('summary').click()
      await item.locator('img').evaluate(e => e.decode())
      assert.equal(await page.locator('.chapters img:visible').count(), 1)
      await checkWidth()
    }
    if ([390, 1440].includes(width)) {
      await page.goto(root.href)
      for (const button of await page.locator('.stations button').all()) {
        await button.focus()
        await page.keyboard.press('Enter')
        await page.waitForFunction(() => {
          const v = document.querySelector('video')
          return !v.paused && v.currentTime > 0 && !document.querySelector('canvas').hidden
        })
        assert.equal(await button.getAttribute('aria-pressed'), 'true')
        await page.locator('#preview').click()
        assert.ok(await page.locator('video').evaluate(v => v.paused))
      }
    }
    console.log('Checked ' + width + 'px')
  }
  // Stub the browser clipboard so the test never overwrites a visitor's clipboard.
  await page.goto(new URL('#server', root).href)
  await page.selectOption('#host', 'mac')
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: text => { window.copied = text } } })
  })
  await page.locator('#copy-command').click()
  assert.equal(await page.evaluate(() => window.copied), 'curl -fsSL https://raw.githubusercontent.com/wolfebase/broadwave/main/scripts/install.sh | bash')
  const basic = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 820 } })
  await basic.goto(root.href)
  await basic.locator('#server summary').click()
  assert.ok(await basic.locator('#server noscript a').isVisible())
  assert.equal(await basic.locator('#tuner').isVisible(), false)
  await basic.close()
  await page.goto(new URL('launch/', root).href)
  await checkLinks()
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    await checkWidth()
  }
  await page.locator('video').evaluate(v => v.play())
  assert.deepEqual(errors, [])
  console.log('Launch media and local links passed')
} finally {
  await browser.close()
}
