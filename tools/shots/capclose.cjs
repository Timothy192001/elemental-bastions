// Look plan Steps 20 / 22 check: the player's captain from 1.6 m, chest and shoulders, so worn plate edges (20.2)
// and element marks (22) can be seen. One match per element; front, side and back, plain and marked.
// usage: node capclose.cjs <label> [elements]   (elements: comma list, default fire,water,earth,air)
// env: PORT (47321), QUALITY (medium), MARK (element for the marked half; default water / earth / fire / fire),
//      LOADWAIT (s to wait for play, 600). Pictures: shots/<label>/cap-<element>-<plain|mark>-<view>.png (OUT to change)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const label = process.argv[2] || 'capclose'
const els = (process.argv[3] || 'fire,water,earth,air').split(',')
// air leaves no mark, so earth's marked half is fire's scorch
const NEXT = { fire: 'water', water: 'earth', earth: 'fire', air: 'fire' }
const out = process.env.OUT || path.join(__dirname, 'shots', label)
fs.mkdirSync(out, { recursive: true })

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  for (const el of els) {
    const p = await browser.newPage({ viewport: { width: 960, height: 640 } })
    p.setDefaultTimeout(600000)
    p.on('pageerror', (e) => errors.push(el + ' pageerror ' + e.message))
    await p.addInitScript((q) => {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
      localStorage.setItem('eb_match', JSON.stringify({ map: 'bastions', mode: 'siege' }))
    }, process.env.QUALITY || 'medium')
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
    await p.waitForFunction(() => window.__bastions)
    // the mode-first menu (merged from main): pick the side through the hook
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), el, { timeout: 600000, polling: 200 })
    await p.click('.ebq-start')
    await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: +(process.env.LOADWAIT || 600) * 1000, polling: 500 })
    const B = (f, a) => p.evaluate(f, a)
    await B(() => { const b = window.__bastions; b.skipIntro(); b.stillFoes(3600); b.warp(0, -40); b.hold({ yaw: 0 }) })
    const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
    await frames(30)
    const shots = []
    const views = [['front', 0, 1.6], ['side', Math.PI / 2, 1.5], ['back', Math.PI, 1.6]]
    const mark = process.env.MARK || NEXT[el]
    for (const marked of [false, true]) {
      if (marked) await B((m) => window.__bastions.markPlayer(m), mark)
      for (const [name, a, d] of views) {
        await B(([a, d]) => {
          const b = window.__bastions
          const pl = b.snapshot().player
          b.pinCamera([pl.x + Math.sin(a) * d, 1.55, pl.z + Math.cos(a) * d], [pl.x, 1.25, pl.z])
        }, [a, d])
        await frames(6)
        const f = path.join(out, `cap-${el}-${marked ? 'mark' : 'plain'}-${name}.png`)
        await p.screenshot({ path: f, clip: { x: 230, y: 40, width: 500, height: 560 } })
        shots.push(f)
      }
    }
    console.log(JSON.stringify({ el, mark, shots: shots.length }))
    await p.close()
  }
  console.log(JSON.stringify({ label, errors }))
  await browser.close()
  process.exit(errors.length ? 1 : 0)
})()
