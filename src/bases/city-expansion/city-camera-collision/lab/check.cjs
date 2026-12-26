// The shoulder camera and the walls in the real walkable city, all four factions, in a real page. PASS / FAIL.
// npm run dev, then: node src/bases/city-expansion/city-camera-collision/lab/check.cjs [faction ...]
// SHOTS=<folder> keeps pictures; PORT.
const { chromium } = require('playwright')
const { mkdirSync } = require('node:fs')
const { join } = require('node:path')

const SIZE = {
  stone: { viewport: { width: 1280, height: 720 } },
  flame: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true },
  tide: { viewport: { width: 1280, height: 720 } },
  gale: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
}
const shots = process.env.SHOTS
let bad = 0

async function check(browser, faction) {
  const ok = (what, yes, more) => {
    if (!yes) bad++
    console.log(`${yes ? 'PASS' : 'FAIL'} ${faction}: ${what}${yes ? '' : ` ${JSON.stringify(more)}`}`)
  }
  const page = await browser.newPage({ ...SIZE[faction], deviceScaleFactor: 1 })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 400)))
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 47321}/src/bases/city-expansion/city-camera-collision/lab/?auto=0&quality=${shots ? 'medium' : 'low'}&faction=${faction}${shots ? '' : '&hero=0'}`)
  await page.waitForFunction(() => window.lab?.ready)
  const go = (...a) => page.evaluate((v) => window.lab.go(...v), a)
  const shot = async (n) => {
    if (!shots) return
    await page.evaluate(() => window.lab.draw())
    await page.screenshot({ path: join(shots, `${faction}-${n}.png`) })
  }

  const r = await page.evaluate(() => window.lab.reach())
  ok('every door can be walked up to', Object.values(r.doors).every((d) => d < 0.6), r.doors)
  ok('all four stairs lead up to the walls', Object.keys(r.stairs).length === 4 && Object.values(r.stairs).every((d) => d < 0.6), r.stairs)

  const near = []
  let worst = 0
  const leg = async (...a) => {
    const at = await go(...a)
    near.push(...at.near)
    worst = Math.max(worst, at.worst)
    return at
  }
  await page.evaluate(() => window.lab.stand(0, 14, 0))
  await shot('plaza')
  // up a stair of the front wall, along the walk, and down
  const [f, t, z] = await page.evaluate(() => { const s = window.lab.walker.world.parts.ramps.find((q) => q.id === 'front-4/stair'); return [s.from, s.to, (s.minZ + s.maxZ) / 2] })
  await page.evaluate(([x, z]) => window.lab.stand(x, z, Math.PI / 2), [f - 1.2, z])
  await shot('foot')
  await leg((f + t) / 2, z, 4)
  await shot('stair')
  let at = await leg(t + 0.65, z, 5)
  ok('the stair is climbed', at.y > 6.9, at)
  at = await leg(t + 0.65, 41.2, 2)
  await leg(t - 6, 41.2, 5)
  at = await leg(12, 41.2, 9)
  ok('the walk is walked', at.y > 6.9 && Math.abs(at.x - 12) < 0.4, at)
  await page.evaluate(() => window.lab.stand(14, 41.2, 0.5, 0.35))
  await shot('wall')
  await page.evaluate(() => window.lab.stand(14, 41.2, Math.PI + 0.35, 0.3))
  await shot('yard')
  await leg(t + 0.65, 41.2, 9)
  await leg(t + 0.65, z, 2)
  await leg((f + t) / 2, z, 4)
  await shot('down')
  at = await leg(f - 1.5, z, 5)
  ok('and down again', at.y < 0.1, at)
  // out by the gate, which opens as one comes
  await page.evaluate(() => window.lab.stand(0, 27, 0))
  at = await leg(0, 50, 9)
  ok('out through the War Gate', at.z > 49 && at.y < 0.3, at)
  await page.evaluate(() => window.lab.stand(0, 38.5, 0))
  await shot('gate')
  // back to a house, looking about
  await page.evaluate(() => window.lab.stand(15, -24.5, 0))
  const about = await page.evaluate(() => {
    const out = []
    for (let i = 0; i < 24; i++) {
      window.lab.stand(15, -24.5, (i / 24) * Math.PI * 2, 0.2, 0.1)
      const c = window.lab.crowded()
      if (c) out.push(c)
    }
    return out
  })
  ok('the lens is never in stone, on the way or turning about', !near.length && !about.length, [...near, ...about].slice(0, 6))
  ok('the camera never jumps', worst < 0.35, worst)
  ok('no errors', !errors.length, errors.slice(0, 4))
  await page.close()
}

void (async () => {
  if (shots) mkdirSync(shots, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const which = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SIZE)
  await Promise.all(which.map((f) => check(browser, f).catch((e) => (bad++, console.log(`FAIL ${f}: ${e.message}`)))))
  await browser.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exitCode = bad ? 1 : 0
})()
