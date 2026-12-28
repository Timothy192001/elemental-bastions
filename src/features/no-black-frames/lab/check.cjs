// Lost pixels through the real glow, with the guard and without it: PASS / FAIL, about ten seconds, no build needed.
//   node src/features/no-black-frames/lab/check.cjs
const { chromium } = require('playwright')
let bad = 0
const say = (what, ok, more) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  const { createServer } = await import('vite')
  const server = await createServer({ server: { port: 47399, strictPort: false }, logLevel: 'error' })
  await server.listen()
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.goto(`http://localhost:${server.config.server.port}/src/features/no-black-frames/lab/`)
  await page.waitForFunction(() => window.lab, null, { timeout: 60000 })
  const r = await page.evaluate(() => window.lab())
  const [page0] = r.none.without
  say('a sound page is the same with the guard', r.none.without.join() === r.none.guarded.join(), JSON.stringify(r.none))
  for (const [fault, v] of Object.entries(r)) if (fault !== 'none') {
    say(`"${fault}" spoils the page without the guard`, Math.abs(v.without[0] - page0) > 20, JSON.stringify(v.without))
    say(`"${fault}" leaves the page alone with it`, Math.abs(v.guarded[0] - page0) <= 6, JSON.stringify(v.guarded))
  }
  say('no errors', !errors.length, errors.join(' | '))
  await browser.close()
  await server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
