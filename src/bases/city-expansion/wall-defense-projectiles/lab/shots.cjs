// Pictures: node src/bases/city-expansion/wall-defense-projectiles/lab/shots.cjs <out dir> (dev server running).
// Env: PORT, TIER, W / H (of one picture), ONLY (aim, splash or cannon).
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
;(async () => {
  const out = process.argv[2] || 'shots'
  fs.mkdirSync(out, { recursive: true })
  const { PORT = 47321, TIER = 'high', W = 480, H = 270, ONLY = '' } = process.env
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text().slice(0, 900)))
  await p.goto(`http://127.0.0.1:${PORT}/src/bases/city-expansion/wall-defense-projectiles/lab/`)
  await p.waitForFunction(() => window.ready, null, { timeout: 60000 })
  for (const sheet of ['aim', 'splash', 'cannon'].filter((s) => !ONLY || s === ONLY)) {
    const url = await p.evaluate(({ sheet, TIER, W, H }) => {
      const { lab } = window
      lab.hold()
      lab.tier(TIER)
      const rows = ['flame', 'tide', 'stone', 'gale']
      const eye = [[0.6, 11.6, -1.2], [0, 0, 14]]
      const jobs = {
        aim: [
          ['ready', (f) => { lab.pick(f, 'ability'); lab.aim(-1, 15) }],
          ['locked, cannon', (f) => { lab.pick(f, 'cannon'); lab.aim(4, 20, 1, true) }],
          ['loading', (f) => { lab.pick(f, 'ability'); lab.aim(3, 12, 0.6) }],
          ['out of reach', (f) => { lab.pick(f, 'ability'); lab.aim(-9, 120) }, [0.6, 13, 4], [-3, 0, 46]],
          ['blocked, cannon', (f) => { lab.pick(f, 'cannon'); lab.aim(9, 39) }, [1, 10.5, 15], [7, 7, 30]],
        ],
        splash: [0.08, 0.3, 0.8, 2].map((t) => [`${t} s`, (f) => {
          lab.pick(f, 'ability')
          const a = lab.shoot(0, 17)
          lab.run(a.time + t)
        }, [5, 6.5, 6], [0, 1, 17]]).concat([['0.3 s, on a wall', (f) => {
          lab.pick(f, 'cannon')
          lab.run(lab.shoot(9, 39).time + 0.3)
        }, [1, 10.5, 15], [7, 7, 30]]]),
        cannon: [0.02, 0.08, 0.35, 1.1].map((t) => [`${t} s`, (f) => {
          lab.pick(f, 'cannon')
          lab.shoot(1, 26)
          lab.run(t)
        }, [5.2, 10.6, 5.2], [0.2, 8.3, 1.6]]),
      }[sheet]
      const c = Object.assign(document.createElement('canvas'), { width: W * jobs.length, height: H * rows.length })
      const g = c.getContext('2d')
      g.font = '15px sans-serif'
      rows.forEach((f, r) => jobs.forEach(([name, stage, from = eye[0], at = eye[1]], i) => {
        lab.clear()
        lab.hide()
        lab.view(W, H, from, at)
        stage(f)
        if (sheet === 'aim') lab.run(0.5)
        lab.frame()
        g.drawImage(document.querySelector('canvas'), i * W, r * H, W, H)
        g.fillStyle = '#fff'
        g.strokeText(`${f}, ${name}`, i * W + 8, r * H + 20)
        g.fillText(`${f}, ${name}`, i * W + 8, r * H + 20)
      }))
      return c.toDataURL('image/jpeg', 0.86)
    }, { sheet, TIER, W: Number(W), H: Number(H) })
    fs.writeFileSync(path.join(out, `${sheet}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
  }
  const numbers = await p.evaluate(() => {
    const { lab } = window
    lab.hold()
    lab.clear()
    const quiet = lab.calls()
    const cost = lab.cost()
    return { quiet, busy: lab.calls(), msATick: +cost.toFixed(3) }
  })
  console.log(JSON.stringify({ numbers, errors }, null, 1))
  await b.close()
})()
