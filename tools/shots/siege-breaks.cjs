// usage: node siege-breaks.cjs [outDir] [ids] -- Fortress Siege 10.9 looks: each breakable part (gate, weak sections,
// the Throne, palisade runs) at its four break stages, in tools/fortress-lab/ (`lab.breakTo`), one picture per stage
// (`<out>/10.9-<id>-<stage>.jpg`). PORT (47321). Camera: in front of the part (south), `DIST` m back (per id below).
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
// [back, up, side, look up] per part, from its middle
const CAM = {
  gate: [17, 3, 5, 2],
  'inner-gate': [17, 3, 5, 2],
  'weak-west': [24, 6, 9, 2],
  'weak-east': [24, 6, -9, 2],
  throne: [11, 5, 4, 0],
  'palisade-1': [9, 3, 6, 0],
}
const ids = (process.argv[3] || 'gate,weak-west,throne,palisade-1').split(',')
const SHARES = [0, 0.3, 0.7, 1]
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 960, height: 540 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  const port = process.env.PORT || 47321
  await p.goto(`http://127.0.0.1:${port}/tools/fortress-lab/`, { timeout: 180000 })
  await p.waitForFunction(() => window.lab, null, { timeout: 180000 })
  await p.waitForFunction(() => window.lab.breaksReady() && window.lab.readyMs > 0, null, { timeout: 60000 })
  console.log('built ms', await p.evaluate(() => window.lab.built), 'stages ready after ms', await p.evaluate(() => window.lab.readyMs), 'slowest stage ms', await p.evaluate(() => window.lab.info().slowestStageMs))
  console.log('ids', await p.evaluate(() => window.lab.breakIds()))
  for (const id of ids) {
    const c = await p.evaluate((id) => window.lab.where(id), id)
    if (!c) { console.log('no', id); continue }
    const [back, up, side, lift] = CAM[id] || [15, 4, 4, 0]
    for (let st = 0; st < 4; st++) {
      const shown = await p.evaluate((a) => window.lab.breakTo(a[0], a[1]), [id, SHARES[st]])
      await p.evaluate((a) => window.lab.view(a[0], a[1]), [[c[0] + side, c[1] + up, c[2] - back], [c[0], c[1] + lift, c[2]]])
      const f = await p.evaluate(() => window.lab.frame())
      console.log(id, 'stage', shown, f)
      await p.screenshot({ path: `${out}/10.9-${id}-${st}.jpg`, type: 'jpeg', quality: 84 })
    }
    await p.evaluate((id) => window.lab.breakTo(id, 0), id)
  }
  console.log('errors', errors.length, errors.slice(0, 6))
  await b.close()
})()
