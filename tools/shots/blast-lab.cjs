// Pictures of the element blasts from tools/blast-lab (dev server). Env: PORT (47321), SIZE (1.4), T (0.1,0.3,0.6),
// GROUND (hex), LABEL. Output shots/blastlab-<label>-<t>.png, elements fire / water / earth / air left to right.
const { chromium } = require('playwright')
;(async () => {
  const port = process.env.PORT || 47321
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1100, height: 520 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  await p.goto(`http://127.0.0.1:${port}/tools/blast-lab/`)
  await p.waitForFunction(() => window.ready, null, { timeout: 120000 })
  if (process.env.GROUND) await p.evaluate((h) => window.lab.ground(parseInt(h, 16)), process.env.GROUND)
  for (const t of (process.env.T || '0.1,0.3,0.6').split(',')) {
    const live = await p.evaluate((a) => window.lab.shot(Number(a.t), Number(a.size)), { t, size: process.env.SIZE || 1.4 })
    await p.screenshot({ path: `shots/blastlab-${process.env.LABEL || 'a'}-${t}.png` })
    console.log(t, 'live', live)
  }
  console.log(JSON.stringify({ errors }))
  await b.close()
})()
