// Trial mode movement: each element's own carriage (element-gait.ts), side views in the hand-lab, running and standing.
// usage: node trial-gait.cjs [elements] (default all)   env: PORT (47321), OUT (shots/trial-gait), PLAIN=1 the old look too
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const els = (process.argv[2] || 'earth,fire,water,air').split(',')
const out = process.env.OUT || path.join(__dirname, 'shots', 'trial-gait')
fs.mkdirSync(out, { recursive: true })
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const looks = process.env.PLAIN ? [true, false] : [true]
  for (const el of els) for (const trial of looks) {
    const p = await browser.newPage({ viewport: { width: 480, height: 640 } })
    p.setDefaultTimeout(300000)
    p.on('pageerror', (e) => console.log('pageerror', e.message))
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/tools/hand-lab/`)
    await p.waitForFunction(() => window.lab)
    await p.evaluate(async ([el, t]) => { lab.trial(t); await lab.load(el); lab.light('day') }, [el, trial])
    const tag = `${el}-${trial ? 'trial' : 'plain'}`
    await p.evaluate(() => { lab.step(3, { speed: 0 }); lab.view([4.6, 1.0, 0], [0, 0.9, 0]); lab.render() })
    await p.screenshot({ path: path.join(out, `${tag}-stand.png`) })
    await p.evaluate(() => lab.step(1.5, { speed: 5.5 }))
    for (let i = 0; i < 3; i++) {
      await p.evaluate(() => { lab.step(0.11, { speed: 5.5 }); lab.view([4.6, 1.0, 0], [0, 0.9, 0]); lab.render() })
      await p.screenshot({ path: path.join(out, `${tag}-run${i}.png`) })
    }
    await p.close()
  }
  await browser.close()
  console.log('done', out)
})()
