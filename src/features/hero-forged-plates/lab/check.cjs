// Does the sculpted gear look forged, and does no plate turn into a lamp? In the built game (npm run build first): PASS / FAIL
// in about a minute, most of it the game loading. Each fighter of a duel is drawn from a few sides, each time twice in the same
// moment: with the plain gear and with the forged one. Only pixels that the gear covers are counted.
//   EL=earth FOE=water node src/features/hero-forged-plates/lab/check.cjs
// env: EL / FOE (fire | water | earth | air), SIZE=844x390 (or 390x844), OUT=<folder> for pictures, ROOT=<folder> (dist), TIMES=1 for what takes how long
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'earth', FOE = 'water', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const faction = { fire: 'flame', water: 'tide', earth: 'stone', air: 'gale' }[EL]
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const t0 = Date.now()
const mark = (what) => process.env.TIMES && console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s: ${what}`)
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${EL}-${FOE} ${SIZE}:`, what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 160 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off|could not be fitted/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    Element.prototype.requestFullscreen = () => Promise.resolve() // (a window that fills the screen cannot be given a size)
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  mark('menu')
  await page.evaluate(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 1, standoff: false, dojo: null } }), [EL, FOE])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  mark('duel loaded')
  const got = await page.evaluate(async () => {
    const H = window.__bastions
    const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r)) }
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await frames(1)
    }
    // (hidden or not: in so small a window the foe is drawn as one of a crowd, without gear)
    const gear = () => { const all = []; H.debug().scene.traverse((o) => { if (o.name === 'sculpted-gear') all.push(o) }); return all }
    for (let i = 0; i < 40 && gear().length < 2; i++) await frames(1)
    H.stillFoes(999, true)
    H.hold({ yaw: Math.PI / 2 })
    H.warp(-6, 8)
    H.warpFoe(-2, 8)
    H.playOut(1.2)
    H.freezeSim(true)
    // the switch between plain and forged: what the material hands to its shader
    const on = gear().map((o) => { const s = { uniforms: {}, vertexShader: '', fragmentShader: '' }; o.material.onBeforeCompile(s); return s.uniforms.uForge })
    window.__on = on
    return { worn: gear().length, forged: on.filter(Boolean).length, programs: H.programList().filter((p) => JSON.stringify(p).includes('forged-plates')).length }
  })
  mark('fight begins')
  say('both fighters wear forged gear', got.worn >= 2 && got.forged === got.worn, `${got.forged} of ${got.worn}`)
  if (!got.forged) return end()
  await page.setViewportSize({ width, height })
  const rows = await page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(r))
    const H = window.__bastions
    const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
    const k = document.createElement('canvas')
    const clock = H.filmClock()
    const gear = []
    H.debug().scene.traverse((o) => { if (o.name === 'sculpted-gear' && o.visible) gear.push(o) })
    const draw = () => { H.frameCost(1, false, clock); k.width = c.width; k.height = c.height; const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0); return g.getImageData(0, 0, k.width, k.height).data }
    const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
    const rows = []
    const d = H.duelInfo()
    for (const [who, p, s] of [['you', d.player, 1], ['foe', d.foe, -1]]) {
      for (const [side, from, to] of [['arm', [0.5, 1.6, 0.75], [0.1, 1.35]], ['back', [-1, 1.6, -0.5], [0, 1.3]]]) {
        H.pinCamera([p.x + from[0] * s, from[1], p.z + from[2]], [p.x + to[0] * s, to[1], p.z])
        draw()
        const row = { who, side, px: 0 }
        gear.forEach((o) => (o.visible = false))
        const without = draw()
        gear.forEach((o) => { o.visible = true; o.material.color.set(0) })
        const black = draw()
        gear.forEach((o) => o.material.color.set(0xffffff))
        const off = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
        for (const on of [0, 1]) {
          window.__on.forEach((u) => (u.value = on))
          const a = draw()
          let n = 0
          let white = 0
          let texture = 0
          for (let i = 0; i < a.length - 4; i += 4) {
// (the gear itself: gone without it, and darker when it is black. Cloth that only lies in its shade is not)
            if (off(a, without, i) < 60 || off(a, black, i) < 30) continue
            // (as bright when the gear is black: haze or a glow in front of it)
            if (lum(black, i) > 200) continue
            n++
            if (lum(a, i) > 228) white++ // (the tone curve never gets to 255)
            texture += Math.min(20, Math.abs(lum(a, i) - lum(a, i + 4)))
          }
          row[on ? 'now' : 'was'] = { white: white / Math.max(1, n), texture: texture / Math.max(1, n) }
          row.px = Math.max(row.px, n)
          row[on ? 'nowUrl' : 'wasUrl'] = c.toDataURL('image/jpeg', 0.92)
        }
        rows.push(row)
      }
    }
    H.pinCamera(null)
    draw()
    return rows
  })
  mark('measured')
  for (const r of rows) {
    console.log(`     ${r.who} ${r.side}: ${r.px} px of gear, burnt out ${(r.was.white * 100).toFixed(1)} -> ${(r.now.white * 100).toFixed(1)} %, grain ${r.was.texture.toFixed(2)} -> ${r.now.texture.toFixed(2)}`)
    if (OUT) for (const k of ['was', 'now']) {
      fs.mkdirSync(OUT, { recursive: true })
      fs.writeFileSync(path.join(OUT, `${EL}-${FOE}-${SIZE}-${r.who}-${r.side}-${k}.jpg`), Buffer.from(r[`${k}Url`].split(',')[1], 'base64'))
    }
  }
  const worst = Math.max(...rows.map((r) => r.now.white))
  say('no plate burns out to white', worst < 0.01, `${(worst * 100).toFixed(1)} % of the gear at most (plain: ${(Math.max(...rows.map((r) => r.was.white)) * 100).toFixed(1)} %)`)
  const after = await page.evaluate(() => window.__bastions.programList().filter((p) => JSON.stringify(p).includes('forged-plates')).length)
  say('its shader is there before the fight, and no other is made', got.programs > 0 && after === got.programs, `${got.programs} then, ${after} now`)
  if (OUT) await page.screenshot({ path: path.join(OUT, `${EL}-${FOE}-${SIZE}-page.jpg`), type: 'jpeg', quality: 88 })
  await end()
  async function end() {
    say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
    await browser.close()
    server.close()
    process.exit(bad ? 1 : 0)
  }
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
