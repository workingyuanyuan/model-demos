import { chromium } from 'playwright'

// Launch Chrome and collect every page error and console error in `errors`.
export async function openPage(options) {
  const browser = await chromium.launch({
    ...(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: process.env.CHROME_CHANNEL || 'chrome' }),
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 400 }, ...options })
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  return { browser, page, errors }
}

// Deterministic tests drive physics at their own cadence. Retain the initial
// real render, all loading frames, and any frames explicitly requested.
export async function manualFrames(page) {
  await page.addInitScript(() => {
    const schedule = window.requestAnimationFrame
    window.requestAnimationFrame = (callback) => {
      if (callback.name !== 'draw') return schedule(callback)
      window.nextFrame = callback
      return 1
    }
  })
}
