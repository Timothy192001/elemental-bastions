// Pictures of the Squad Inspector, and a check that every button is there to be pressed. With `npm run dev` running:
//   node src/bases/city-expansion/garrison-barracks/lab/panel.cjs <out dir> [faction]
const { chromium } = require('playwright')
const [out = '.', faction = 'stone'] = process.argv.slice(2)
const SIZES = [[844, 390, true], [390, 844, true], [1280, 800, false]]
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  let bad = 0
  for (const [width, height, phone] of SIZES) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: phone, isMobile: phone })
    page.on('pageerror', (e) => { bad++; console.log('ERROR', e.message) })
    await page.goto(`http://127.0.0.1:${process.env.PORT || 47321}/${__dirname.split('/elemental-bastions/')[1]}/?still&faction=${faction}${phone ? '&quality=low' : ''}`)
    await page.waitForFunction('window.lab', null, { timeout: 60000 })
    await page.evaluate(() => window.lab.barracks.ready)
    await page.evaluate(() => {
      const { lab } = window
      lab.play(0.5)
      lab.barracks.open('infantry-1')
      const { eye, target } = lab.barracks.viewOf('infantry-1')
      lab.view(eye.toArray(), target.toArray())
    })
    for (const tab of ['Gear', 'Banner', 'Orders']) {
      await page.locator('.ebgb-tabs button', { hasText: tab }).click()
      const wrong = await page.evaluate(() => {
        const root = document.querySelector('.ebgb-root')
        const r = root.getBoundingClientRect()
        const list = []
        if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) list.push('sheet outside the page')
        if (root.scrollWidth > root.clientWidth + 1) list.push('sheet too wide')
        for (const b of root.querySelectorAll('button')) {
          if (!b.offsetParent) continue
          const q = b.getBoundingClientRect()
          if (q.width < 44 || q.height < 43.5) list.push(`${b.getAttribute('aria-label') || b.textContent}: ${Math.round(q.width)}x${Math.round(q.height)}`)
          if (b.scrollWidth > b.clientWidth + 1) list.push(`${b.textContent}: words cut`)
        }
        return list
      })
      if (wrong.length) { bad++; console.log(`${width}x${height} ${tab}`, wrong.join('; ')) }
      await page.screenshot({ path: `${out}/panel-${faction}-${width}-${tab}.jpg`, type: 'jpeg', quality: 90 })
    }
    await page.close()
  }
  await browser.close()
  console.log(bad ? `${bad} wrong` : 'panel fine')
  process.exitCode = bad ? 1 : 0
})()
