// Pictures of the forge from fixed places. With `npm run dev` running:
//   node src/bases/city-expansion/forge-detail/lab/shots.cjs <out dir> [faction] [view,view] [tier] [quality]
const { chromium } = require('playwright')
const [out = '.', faction = 'stone', views = 'front,smith,racks,plinth,fire', tier = 'mix', quality = 'high'] = process.argv.slice(2)
const VIEWS = {
  front: [[2.5, 4.2, 13], [0, 1.9, -2], 50],
  side: [[-9.5, 3.2, 8.5], [0, 1.6, -2.5], 50],
  smith: [[0.9, 1.75, -0.35], [-0.45, 1.05, -3.0], 45],
  left: [[1.6, 1.6, -2.4], [-0.6, 1.1, -3.1], 45],
  hands: [[0.35, 1.5, -2.3], [-0.55, 1.1, -3.0], 32],
  fireside: [[0.6, 1.7, -2.3], [-0.1, 1.15, -3.3], 32],
  back: [[-2.9, 1.7, -2.3], [-0.5, 1.05, -3.1], 45],
  racks: [[-3.2, 1.7, -2.6], [-4.4, 1.5, -6.8], 50],
  stands: [[3.1, 1.6, -0.6], [5.6, 1.0, -3.0], 50],
  bench: [[-3.2, 1.7, -1.6], [-5.25, 1.05, -1.9], 45],
  plinth: [[5.05, 1.97, 5.7], [4.62, 1.52, 2.05], 45],
  fire: [[0.4, 1.8, -2.6], [1.2, 1.05, -5], 50],
}
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } })
  page.on('pageerror', (e) => console.log('ERROR', e.message))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 300)))
  await page.goto(`http://127.0.0.1:${process.env.PORT || 47321}/src/bases/city-expansion/forge-detail/lab/?still&faction=${faction}&seed=${process.env.SEED || 1}&tier=${tier}&quality=${quality}`)
  await page.waitForFunction('window.lab', null, { timeout: 60000 })
  console.log('smith', await page.evaluate(() => window.lab.forge.ready))
  const T = (process.env.T || '0.62').split(',').map(Number)
  let now = 0
  for (const t of T) {
    await page.evaluate((s) => window.lab.play(s), Math.max(0, t - now))
    now = t
    for (const v of views.split(',')) {
      const [a, b, fov] = VIEWS[v]
      await page.evaluate(([a, b, fov]) => window.lab.view(a, b, fov), [a, b, fov])
      await page.screenshot({ path: `${out}/${faction}-${v}${T.length > 1 ? `-${t}` : ''}.png` })
    }
  }
  console.log(JSON.stringify(await page.evaluate(() => window.lab.info())))
  await browser.close()
})()
