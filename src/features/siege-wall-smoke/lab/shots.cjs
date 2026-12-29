// Before (left) and now (right), a row for each faction and moment; the dev server has to run:
//   PORT=47321 OUT=<file.jpg> FACTIONS=stone,flame MOMENTS=blow,worn,near TIER=high node src/features/siege-wall-smoke/lab/shots.cjs
const { chromium } = require('playwright')
const { PORT = 47321, OUT = 'wall-smoke.jpg', FACTIONS = 'stone,flame', MOMENTS = 'blow,worn', TIER = 'high', W = 640, H = 360 } = process.env
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 700, height: 400 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 400)))
  await page.goto(`http://127.0.0.1:${PORT}/src/features/siege-wall-smoke/lab/`)
  await page.waitForFunction(() => window.ready, null, { timeout: 90000 })
  // (the stone's pictures come in on their own)
  await page.evaluate(() => { window.lab.play('stone', 'blow'); window.lab.frame(64, 36) })
  await page.waitForTimeout(1200)
  const { url, cards } = await page.evaluate(({ rows, W, H, TIER }) => {
    const s = document.createElement('canvas')
    s.width = W * 2
    s.height = H * rows.length
    const g = s.getContext('2d')
    const cards = {}
    rows.forEach(([f, m], r) => [false, true].forEach((on, c) => {
      window.lab.play(f, m, on, TIER)
      window.lab.frame(W, H)
      g.drawImage(document.querySelector('canvas'), c * W, r * H, W, H)
      if (on) cards[`${f} ${m}`] = window.lab.cards()
    }))
    return { url: s.toDataURL('image/jpeg', 0.86), cards }
  }, { rows: FACTIONS.split(',').flatMap((f) => MOMENTS.split(',').map((m) => [f, m])), W: Number(W), H: Number(H), TIER })
  require('fs').writeFileSync(OUT, Buffer.from(url.split(',')[1], 'base64'))
  console.log(OUT, JSON.stringify(cards), JSON.stringify(errors))
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
