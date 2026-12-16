// Trial mode people: close-ups of a captain's face, hands and whole body in the hand-lab, Trial look on and off.
// usage: node trial-face.cjs [elements] (default fire)   env: PORT (47321), OUT (shots/trial-face), PLAIN=1 also the old look
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const els = (process.argv[2] || 'fire').split(',')
const out = process.env.OUT || path.join(__dirname, 'shots', 'trial-face')
fs.mkdirSync(out, { recursive: true })
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const looks = process.env.PLAIN ? [true, false] : [true]
  for (const el of els) for (const trial of looks) {
    const p = await browser.newPage({ viewport: { width: 720, height: 720 } })
    p.setDefaultTimeout(300000)
    p.on('pageerror', (e) => console.log('pageerror', e.message))
    p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()) })
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/tools/hand-lab/`)
    await p.waitForFunction(() => window.lab)
    await p.evaluate(async ([el, t]) => { lab.trial(t); await lab.load(el); lab.light('day'); lab.step(1.2, { speed: 0 }) }, [el, trial])
    const tag = `${el}-${trial ? 'trial' : 'plain'}`
    const views = { hands: [[0.35, 1.45, 1.25], [0, 1.32, 0]], face: [[0.05, 1.5, 0.7], [0, 1.47, 0]], side: [[0.6, 1.6, 0.15], [0, 1.55, 0]], body: [[0.6, 1.2, 3.4], [0, 0.95, 0]], back: [[-0.3, 1.65, -0.75], [0, 1.52, 0]] }
    for (const [name, [from, to]] of Object.entries(views)) {
      await p.evaluate(([f, t]) => { lab.view(f, t); lab.step(0.02); lab.render() }, [from, to])
      await p.screenshot({ path: path.join(out, `${tag}-${name}.png`) })
    }
    for (const v of ['back', 'palm']) {
      await p.evaluate((v) => { lab.handView('r', v, 0.35); lab.step(0.02); lab.render() }, v)
      await p.screenshot({ path: path.join(out, `${tag}-hand-${v}.png`) })
    }
    await p.close()
  }
  await browser.close()
  console.log('done', out)
})()
