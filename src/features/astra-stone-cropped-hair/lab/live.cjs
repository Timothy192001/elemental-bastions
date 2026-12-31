// The crop in the built game: a Stone player in a Duel (it loads quickest), the head close up from the front, the side, the back and above, the
// same turned a little (the grain must stay on the head), and the usual match camera on a phone in both ways round.
// Needs `npm run build` and `npx vite preview --port 47399 --strictPort` (PORT to change).
//   OUT=<folder> [QUALITY=high] [SIDE=earth] [OUTFIT=battlegear|samurai] node src/features/astra-stone-cropped-hair/lab/live.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { OUT = 'crop-live', QUALITY = 'high', SIDE = 'earth', OUTFIT = 'battlegear', PORT = '47399' } = process.env
fs.mkdirSync(OUT, { recursive: true })

;(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const errors = []
  const p = await browser.newPage({ viewport: { width: 960, height: 640 } })
  p.setDefaultTimeout(600000)
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error' && /shader|program|glsl|ebcr|uCrop/i.test(m.text())) errors.push(m.text().slice(0, 1200)) })
  // (the robes' hood covers the crop: it shows in the character designer's Battlegear and Samurai Armor)
  await p.addInitScript(([q, side, outfit]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'ruined-plain', mode: 'duel', teams: 'ffa', duel: { foe: 'fire', rounds: 1, standoff: false, dojo: null } }))
    localStorage.setItem('eb_character', JSON.stringify({ [side]: { outfit, gauntlets: 'own', extras: [] } }))
  }, [QUALITY, SIDE, OUTFIT])
  await p.goto(`http://127.0.0.1:${PORT}/`)
  await p.waitForFunction(() => window.__bastions)
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), SIDE, { timeout: 600000, polling: 200 })
  await p.click('.ebq-start')
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 600000, polling: 500 })
  const B = (f, a) => p.evaluate(f, a)
  await B(() => { const b = window.__bastions; b.skipIntro(); b.freezeSim(true); b.advanceSim(0.1); b.skipIntro() })
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await frames(40)
  // [name, angle round the player (rad, 0 = in front), eye height, distance, look-at height]
  const views = [['front', 0, 1.82, 0.62, 1.78], ['side', Math.PI / 2, 1.86, 0.6, 1.8], ['back', Math.PI, 1.92, 0.62, 1.8], ['above', 2.6, 2.3, 0.5, 1.8]]
  const shots = []
  for (const turn of [0, 0.35]) for (const [name, a, y, d, at] of views) {
    await B(([a, y, d, at]) => {
      const b = window.__bastions
      const pl = b.snapshot().player
      b.pinCamera([pl.x + Math.sin(a) * d, y, pl.z + Math.cos(a) * d], [pl.x, at, pl.z])
    }, [a + turn, y, d, at])
    await frames(8)
    const f = path.join(OUT, `live-${name}-t${turn}.png`)
    await p.screenshot({ path: f, clip: { x: 240, y: 80, width: 480, height: 480 } })
    shots.push(f)
  }
  await B(() => window.__bastions.pinCamera(null))
  for (const [w, h] of [[844, 390], [390, 844]]) {
    await p.setViewportSize({ width: w, height: h })
    await frames(30)
    const f = path.join(OUT, `live-match-${w}x${h}.png`)
    await p.screenshot({ path: f })
    shots.push(f)
  }
  console.log(JSON.stringify({ shots: shots.length, errors }))
  await browser.close()
  process.exit(errors.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
