// The folds of a face in the running game (`npm run dev` first, freshly started): the same held expression with the folds
// off and on, in the walkable base. PASS / FAIL and a sheet of close-ups (upper row without, lower row with).
// env: PORT (47321), FACTION (stone), TIME (midday), OUT=<folder> for the picture, TURN (0.3: how far round the head, rad)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { PORT = '47321', FACTION = 'stone', TIME = 'midday', OUT, TURN = '0.3' } = process.env
const LOOKS = {
  'at rest': ['calm'],
  'set for a fight': ['focus', { lid: 0.12, lower: 0.62, knit: 1.05, press: 0.8, jaw: 1 }],
  'in pain': ['flinch', { lid: 0.45, lower: 0.5, inner: 0.85, stretch: 0.9 }],
  smile: ['smirk', { lower: 0.4, smileL: 0.7 }],
}
const FACE = { x: 250, y: 420, width: 400, height: 360 }
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', FACTION, what, more) }

const t0 = Date.now()
const lap = (w) => process.env.LAPS && console.log(w, ((Date.now() - t0) / 1000).toFixed(1))
;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 240, height: 240 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' || /switched off/.test(m.text())) && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 600)))
  await page.addInitScript((faction) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 900, essence: 200 } }))
    localStorage.setItem('elemental-bases-onboarding-v1', '{"over":true,"done":[]}')
  }, FACTION)
  await page.goto(`http://127.0.0.1:${PORT}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  lap('menu')
  await page.evaluate(async (time) => {
    const at = '/src/features/'
    window.face = (await import(at + 'hero-facial-expressions/register.ts')).default
    window.moods = (await import(at + 'hero-facial-expressions/mood.ts')).MOOD
    window.rest = (await import(at + 'hero-facial-expressions/face-shape.ts')).restWeights
    window.folds = (await import(at + 'expression-creases/shading.ts')).on
    window.__bastions.openCity(undefined, { quality: 'medium', time })
  }, TIME)
  await page.waitForFunction(() => window.__bastions.cityInfo()?.ready && window.face.faces.length, null, { polling: 100 })
  await page.evaluate(() => { window.__bastions.cityHold(true); for (const e of document.querySelectorAll('.ebct-root > :not(canvas)')) e.style.visibility = 'hidden' })
  await page.setViewportSize({ width: 900, height: 900 })
  lap('base')
  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const shoot = async (folds) => {
    await page.evaluate(([folds, turn]) => {
      window.folds.value = folds
      const r = window.face.faces[0].root
      r.updateWorldMatrix(true, true)
      const head = r.getObjectByName('Head').getWorldPosition(new r.position.constructor())
      const e = r.parent.matrixWorld.elements
      const a = Math.atan2(e[8], e[10]) + turn
      const y = head.y + 0.035
      window.__bastions.cityView([head.x + Math.sin(a) * 0.5, y + 0.02, head.z + Math.cos(a) * 0.5], [head.x, y, head.z])
    }, [folds, Number(TURN)])
    await run(0, true)
    return (await page.screenshot({ type: 'png', clip: FACE })).toString('base64')
  }
  const apart = (a, b) => page.evaluate(async (two) => {
    const [p, q] = await Promise.all(two.map(async (s) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + s
      await img.decode()
      const g = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')
      g.drawImage(img, 0, 0)
      // (the face alone: leaves blow by behind it)
      return g.getImageData(80, 20, 230, 290).data
    }))
    let n = 0
    for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 18) n++
    return (400 * n) / p.length
  }, [a, b])
  // (the base goes on arriving for a while, and the first picture still has the camera from before)
  const programs = () => page.evaluate(() => window.__bastions.cityInfo().programs)
  await page.evaluate(() => { window.face.faces[0].clock.step = () => ({ ...window.rest(), ...window.moods.calm }) })
  for (let i = 0, was = await shoot(0), n = 0; i < 12; i++) {
    const [now, m] = [await shoot(0), await programs()]
    if (m === n && (await apart(was, now)) < 0.02) break
    was = now
    n = m
  }
  const rows = [[], []]
  let made = 0
  for (const [name, [mood, more]] of Object.entries(LOOKS)) {
    await page.evaluate(([mood, more]) => { const w = { ...window.rest(), ...window.moods[mood], ...more }; window.face.faces[0].clock.step = () => w }, [mood, more])
    await run(1)
    const off = await shoot(0)
    const before = await programs()
    const folded = await shoot(1)
    made += (await programs()) - before
    rows[0].push([name, off])
    rows[1].push([name, folded])
    lap(name)
    // (a leaf or a cloud goes by between two pictures: what changes without the folds does not count)
    const noise = await apart(off, await shoot(0))
    const share = (await apart(off, folded)) - noise
    say(name === 'at rest' ? 'a face at rest stays smooth' : `${name}: the skin folds`, name === 'at rest' ? share < 0.05 : share > 0.15 + 2 * noise, `${share.toFixed(2)}% of the face (and ${noise.toFixed(2)}% by itself)`)
  }
  say('no program is made as the folds come', made === 0, made)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 3).join(' | '))
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width: 1600, height: 720 })
    await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(4,400px)">${rows.flat().map(([, b]) => `<img width=400 height=360 src="data:image/png;base64,${b}">`).join('')}`)
    await page.screenshot({ path: path.join(OUT, `${FACTION}.png`) })
  }
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
