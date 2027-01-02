// The layer in the built game: the player from close by (chest, hem and boots) and from play distance, with the layer
// and with `?lpca=0` (as before), side by side. Also lists the programs that carry it and any shader error.
// usage: npm run build && PORT=47391 node server.mjs &
//        PORT=47391 OUT=/tmp/lpca-shots EL=earth QUALITY=high node src/features/astra-layered-pbr-cloth-armor/lab/shots.cjs
// (playwright from NODE_PATH if the repository has none; CHROME_PATH for a browser of your own)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const out = process.env.OUT || '/tmp/lpca-shots'
const els = (process.env.EL || 'earth').split(',')
const quality = process.env.QUALITY || 'high'
const port = process.env.PORT || 47321
fs.mkdirSync(out, { recursive: true })

const VIEWS = [
  // name, angle round the player, distance, eye height, look-at height, clip
  ['chest', 0.35, 0.95, 1.35, 1.25],
  ['hem', 0.5, 1.0, 0.65, 0.45],
  ['back', Math.PI + 0.4, 1.1, 1.4, 1.2],
  ['play', 0.25, 3.6, 1.9, 1.0],
]

;(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  })
  const report = []
  for (const el of els) {
    for (const on of [true, false]) {
      const p = await browser.newPage({ viewport: { width: 1100, height: 760 } })
      p.setDefaultTimeout(600000)
      const errors = []
      p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
      p.on('console', (m) => {
        const t = m.text()
        if (m.type() === 'error' || /Shader Error|lpca|WebGLProgram/.test(t)) errors.push(t.slice(0, 400))
      })
      await p.addInitScript((q) => {
        localStorage.setItem('eb_tutorial_seen', '1')
        localStorage.setItem('eb_settings', JSON.stringify({ quality: q, timeOfDay: 'gold' }))
        localStorage.setItem('eb_match', JSON.stringify({ map: 'bastions', mode: 'siege' }))
      }, quality)
      await p.goto(`http://127.0.0.1:${port}/${on ? '' : '?lpca=0'}`)
      await p.waitForFunction(() => window.__bastions)
      await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), el, { polling: 200 })
      await p.click('.ebq-start')
      await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 900000, polling: 500 })
      const B = (f, a) => p.evaluate(f, a)
      await B(() => {
        const b = window.__bastions
        b.skipIntro()
        b.stillFoes(3600)
        b.warp(0, -40)
        b.hold({ yaw: 0 })
      })
      const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
      await frames(40)
      for (const [name, a, d, eye, at] of VIEWS) {
        await B(([a, d, eye, at]) => {
          const b = window.__bastions
          const pl = b.snapshot().player
          b.pinCamera([pl.x + Math.sin(a) * d, eye, pl.z + Math.cos(a) * d], [pl.x, at, pl.z])
        }, [a, d, eye, at])
        await frames(8)
        await p.screenshot({ path: path.join(out, `${el}-${name}-${on ? 'on' : 'off'}.png`) })
      }
      const programs = await B(() => window.__bastions.programList().filter((k) => k.includes('lpca')))
      const row = { el, on, programs: programs.length, sample: programs.slice(0, 6), errors: errors.slice(0, 6) }
      report.push(row)
      console.log(JSON.stringify(row))
      await p.close()
    }
  }
  console.log(JSON.stringify(report, null, 1))
  await browser.close()
})()
