// Dibuja los íconos de la extensión a partir de scripts/icons.html.
import { chromium } from '@playwright/test'

const browser = await chromium.launch()
for (const size of [16, 48, 128]) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
  })
  await page.goto(new URL('icons.html', import.meta.url).href)
  await page.screenshot({
    path: `extension/icons/${size}.png`,
    omitBackground: true,
  })
}
await browser.close()
