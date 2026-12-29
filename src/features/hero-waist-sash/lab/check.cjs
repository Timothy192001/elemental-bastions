// The hero's sash in the built game (npm run build first): PASS / FAIL, and with OUT pictures of the old strip beside it.
//   node src/features/hero-waist-sash/lab/check.cjs
// env: SIDE fire | water | earth | air, WHERE duel | city, SIZE=844x390, QUALITY low | medium | high, OUT=<folder>
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'fire', WHERE = 'duel', SIZE = '844x390', QUALITY = 'medium', OUT } = process.env
const root = path.resolve(__dirname, '../../../../dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
const [width, height] = SIZE.split('x').map(Number)
const name = `${WHERE}-${SIDE}-${SIZE}`
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await (await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: true, hasTouch: true })).newPage()
  page.setDefaultTimeout(80000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load/.test(m.text())) || /switched off|WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn sash is found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    window.sash = () => {
      for (const s of scenes) {
        const cloth = s.getObjectByName('hero-waist-sash')
        if (cloth) return { cloth, strip: s.getObjectByName('sprint-sash') }
      }
    }
  }, [{ earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[SIDE], QUALITY])
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  const city = WHERE === 'city'
  if (city) {
    await B(() => { document.querySelector('[data-act="modes"]')?.click(); window.__bastions.openCity(undefined, { quality: 'low', time: 'midday' }) })
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
    await B(() => window.__bastions.cityHold(true))
  } else {
    await B((el) => window.__bastions.startMode(el, { mode: 'duel', duel: { foe: el === 'earth' ? 'water' : 'earth', practice: true } }), SIDE)
    await page.waitForFunction(() => { window.__bastions.skipIntro(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
    await B(() => { window.__bastions.stillFoes?.(600); window.__bastions.filmLook(true); window.__bastions.advanceSim(4) })
  }
  const programs = () => (city ? [] : B(() => window.__bastions.programList()))
  /** Seconds of play; the sash moves in drawn pictures, at most a tenth of a second in each. */
  const run = (s) => B(([s, city]) => { const b = window.__bastions; if (city) b.cityRun(s, true); else for (; s > 0.01; s -= 0.1) { b.playOut(Math.min(s, 0.1), 1 / 60); b.frameCost(1, false) } }, [s, city])
  /** A picture from `yaw` round the hero (0: behind), of the old strip and of the cloth. */
  const shot = async (n, yaw, far = 1.7, on = 0) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    for (const old of [false, true]) {
      if (old && on) await run(on)
      await B(([yaw, far, old, city]) => {
        const b = window.__bastions
        const { cloth, strip } = window.sash()
        strip.visible = old
        cloth.visible = !old
        const p = cloth.geometry.attributes.position.array
        const facing = city ? cloth.parent.parent.children.find((o) => o.name.startsWith('base-hero-')).rotation.y : b.snapshot().player.yaw
        const a = facing + Math.PI + yaw
        const to = [p[0], p[1] - 0.1, p[2]]
        const from = [to[0] + Math.sin(a) * far, to[1] + 0.3, to[2] + Math.cos(a) * far]
        if (city) { b.cityView(from, to); b.cityRun(1e-4, true) } else { b.pinCamera(from, to); b.playOut(1e-4, 1e-4); b.frameCost(1, false) }
      }, [yaw, far, old, city])
      await page.screenshot({ path: path.join(OUT, `${name}-${n}-${old ? 'before' : 'now'}.jpg`), type: 'jpeg', quality: 88 })
    }
  }
  const at = () => B(() => {
    const { cloth, strip } = window.sash()
    const p = cloth.geometry.attributes.position.array
    return { cloth: cloth.visible && cloth.parent.visible, strip: strip.visible, tip: p[17 * 9 * 3 + 4 * 3 + 1] - p[1], finite: p.every(Number.isFinite), lit: cloth.material.isMeshStandardMaterial }
  })
  if (OUT) await page.addStyleTag({ content: 'body * { visibility: hidden } canvas { visibility: visible !important }' })
  await run(0.6)
  const made = await programs()
  let s = await at()
  say('the cloth is worn and the strip is not', s.cloth && !s.strip && s.lit && s.finite, JSON.stringify(s))
  say('standing, it hangs', s.tip < -0.45, s.tip.toFixed(2))
  await shot('stand-back', -0.35)
  if (city) {
    await B(() => window.__bastions.cityView(null))
    await page.keyboard.down('Shift')
    await page.keyboard.down('w')
  } else await B(() => { window.__bastions.pinCamera(null); window.__bastions.hold({ forward: 1, sprint: true }) })
  await run(city ? 1 : 0.7)
  s = await at()
  say('at a sprint it streams', s.tip > -0.45 && s.finite, s.tip.toFixed(2))
  if (city) {
    // (a duel's hero stops at the foe before a second picture is taken)
    await shot('sprint-back', -0.7, 1.9, 0.1)
    await shot('sprint-side', -1.4, 1.9, 0.1)
  } else {
    const late = (await programs()).filter((p) => !made.includes(p))
    say('no shader was made for it in the fight', !late.some((p) => /cloth-sash/.test(p)), `${made.length}, later: ${late.join('  ')}`)
  }
  say('no error', !errors.length, errors.join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', name, e.message); process.exit(1) })
