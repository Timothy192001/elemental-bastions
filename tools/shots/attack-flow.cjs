// Fluid strikes (attack-flow.ts) measured in the hand-lab (dev server): a captain throws a combo's first hit and
// a cast; the fist's path is sampled every 1/60 s with the re-timing on and off. Prints where the fist is at the
// strike (it must not move), when it is fastest, its speed at the start and end of the clip, and the hips' sink.
// ELEMENT (fire), PORT (47321).
const { chromium } = require('playwright')
const PORT = process.env.PORT || 47321
const EL = process.env.ELEMENT || 'fire'

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 480, height: 480 } })
  page.on('pageerror', (e) => console.log('pageerror', e.message))
  await page.goto(`http://127.0.0.1:${PORT}/tools/hand-lab/`)
  await page.waitForFunction(() => window.lab)
  await page.evaluate((el) => window.lab.load(el), EL)
  await page.waitForFunction(() => window.lab.ready)
  const run = (warp, kind) =>
    page.evaluate(async ({ warp, kind }) => {
      const flow = await import('/src/game/attack-flow.ts')
      flow.FLOW.warp = warp
      const lab = window.lab
      const dt = 1 / 60
      lab.dt = dt
      lab.step(2, { speed: 0, comboStep: -1, cast: null })
      const hand = lab.scene.getObjectByName('hand_r')
      const pel = lab.scene.getObjectByName('pelvis')
      const V = hand.position.constructor
      const p = new V()
      const q = new V()
      const pts = []
      const hips = []
      const dur = 0.42
      const secs = kind === 'combo' ? dur : 0.6
      for (let t = 0; t < secs; t += dt) {
        // (a cast is a one-frame event, as in the game)
        const patch = kind === 'combo' ? { speed: 0, comboStep: 0, comboDur: dur } : { speed: 0, comboStep: -1, cast: t === 0 ? 'Kata_Punch' : null, castLead: 0.2 }
        lab.step(dt, patch)
        hand.getWorldPosition(p)
        pel.getWorldPosition(q)
        pts.push(p.clone())
        hips.push(q.y)
      }
      lab.step(0.5, { speed: 0, comboStep: -1, cast: null })
      const sp = pts.slice(1).map((v, i) => v.distanceTo(pts[i]) / dt)
      let top = 0
      sp.forEach((v, i) => { if (v > sp[top]) top = i })
      const hitI = Math.round((kind === 'combo' ? 0.23 / 0.48 * dur : 0.2) / dt)
      const at = pts[Math.min(pts.length - 1, hitI)]
      return {
        fistAtStrike: [at.x, at.y, at.z].map((v) => +v.toFixed(3)),
        peakAt: +(top * dt).toFixed(3),
        peakSpeed: +sp[top].toFixed(2),
        startSpeed: +((sp[1] + sp[2] + sp[3]) / 3).toFixed(2),
        endSpeed: +((sp[sp.length - 2] + sp[sp.length - 3] + sp[sp.length - 4]) / 3).toFixed(2),
        hipSinkMm: +((Math.max(...hips.slice(0, hitI)) - Math.min(...hips.slice(hitI))) * 1000).toFixed(1),
      }
    }, { warp, kind })
  for (const kind of ['combo', 'cast']) {
    console.log(kind, 'even  ', JSON.stringify(await run(0, kind)))
    console.log(kind, 'fluid ', JSON.stringify(await run(0.34, kind)))
  }
  await browser.close()
})()
