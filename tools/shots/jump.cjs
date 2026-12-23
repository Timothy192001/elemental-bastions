// The second jump's element boost and the third jump's wide flips, in the real game (run `npm run build` first): strips
// from a camera that stands still, and what the numbers say. Each check says PASS or FAIL.
//   node tools/shots/jump.cjs      ONLY=earth,fire,air,water   WHAT=boost,front,back,left,right   MODE=siege | trial2 ...
//   CLOSE=1  the camera goes along beside the flips, near enough to see the knees, with the frames of TIMES=0.03,0.1,...
//   SHOTS=<folder>  one picture a moment (tools/shots/jump-sheet.py lays them out)   QUALITY=high   DESIGN='{"fire":{"outfit":"samurai"}}'  PORT (47495)  ROOT (dist)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const env = process.env
const root = path.resolve(__dirname, '../..', env.ROOT || 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg' }
const els = (env.ONLY || 'earth,fire,air,water').split(',')
const what = (env.WHAT || 'boost,front,back,left,right').split(',')
const WAY = { front: [1, 0], back: [-1, 0], left: [0, -1], right: [0, 1] }
const BOOST = [0.05, 0.12, 0.2, 0.3, 0.42, 0.6, 0.85]
const FLIP = env.TIMES ? env.TIMES.split(',').map(Number) : env.CLOSE ? [0.03, 0.08, 0.14, 0.2, 0.27, 0.34, 0.42, 0.5, 0.58, 0.66, 0.76, 0.86] : [0.05, 0.14, 0.23, 0.32, 0.41, 0.5, 0.6, 0.72]
const [W, H] = (env.SIZE || '900x640').split('x').map(Number)
let bad = 0
const say = (who, ok, note = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${who} ${note}`) }

async function one(browser, port, el) {
  const page = await browser.newPage({ viewport: { width: W, height: H } })
  page.on('pageerror', (e) => say(`${el} no page error`, false, e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) say(`${el} no console error`, false, m.text().slice(0, 900)) })
  await page.addInitScript(([q, d]) => { try { localStorage.setItem('eb_tutorial_seen', '1'); if (d) localStorage.setItem('eb_character', d); localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false })) } catch {} }, [env.QUALITY || 'high', env.DESIGN || ''])
  await page.goto(`http://127.0.0.1:${port}/`, { timeout: 180000 })
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { timeout: 300000, polling: 200 })
  const B = (f, a) => page.evaluate(f, a)
  await B((m) => window.__bastions.menuMode(m), env.MODE || 'trial2')
  await page.waitForSelector('.ebq-start', { timeout: 60000 })
  await B((k) => { document.querySelector(`[data-key="side:${k}"]`)?.click(); document.querySelector('.ebq-start').click() }, el)
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { timeout: 600000, polling: 200 })
  await B(() => { const G = window.__bastions; G.skipIntro(); G.freezeSim(true) })
  await B(() => new Promise((r) => { let n = 0; const f = () => (++n > 3 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f) }))
  await B((duel) => { const G = window.__bastions; G.advanceSim(0.1); G.skipIntro(); if (duel) G.trial2Hold(true); G.hold({}); G.advanceSim(4); G.filmLook(true)}, (env.MODE || 'trial2') === 'trial2')
  await page.addStyleTag({ content: '#hud,.ebf-pause-btn,#touch,#topbar,#vitals,.ebe-base,[class^="ebe-"],[class*=" ebe-"],.ebm-root{visibility:hidden!important}' })
  // so many seconds on, the bodies posed sixty times a second (drawn only where a picture is taken)
  // (in a battle the soldiers are held: a blow in the middle of a flip is not what is looked at here)
  const go = (s, o = {}) => B(([s, o, held]) => {
    const G = window.__bastions
    if (held) { G.stillFoes(30, true); G.setHealth(1) }
    G.hold(o)
    G.playOut(s - 1e-4, 1 / 60)
    const p = G.snapshot().player
    return { x: p.x, z: p.z, y: p.y, grounded: p.grounded, flip: G.flipInfo(), pillar: G.pillarInfo(), boost: G.jumpInfo?.() }
  }, [s, o, (env.MODE || 'trial2') !== 'trial2'])
  const pic = async (name) => {
    if (!env.SHOTS) return
    fs.mkdirSync(env.SHOTS, { recursive: true })
    // (read in the same breath as it is drawn: a screenshot later may find the canvas cleared)
    const url = await B(() => { const G = window.__bastions; G.frameCost(1, false, G.filmClock()); return document.querySelector('canvas').toDataURL('image/jpeg', 0.9) })
    fs.writeFileSync(path.join(env.SHOTS, `${el}-${name}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
  }
  for (const w of what) {
    const [f, s] = WAY[w] || [0, 0]
    const stick = { forward: f, strafe: s, jump: false }
    await go(0.02)
    await B(() => { const G = window.__bastions; G.hold({}); G.advanceSim(3); G.warp(2, 4); if (G.trial2Info().foe) G.warpFoe(2, 16); G.hold({ yaw: 0 }); G.advanceSim(0.6); G.pinCamera(null) })
    const a = await go(0.3)
    const g = await B(([x, z]) => window.__bastions.groundHere(x, z).h, [a.x, a.z])
    // the camera stands beside it: from behind and a little to the side for the boosts, square on to the flip's way
    const cam = w === 'boost' ? [[a.x + 3.4, g + 1.9, a.z - 5.6], [a.x, g + 1.75, a.z]]
      : f ? [[a.x - 8.5, g + 2.4, a.z + 3 * f - 1], [a.x, g + 2.1, a.z + 3 * f]]
      : [[a.x - 2.6 * s, g + 2.6, a.z - 8.5], [a.x - 2.6 * s, g + 2.1, a.z]]
    if (!env.CHASE) await B((c) => window.__bastions.pinCamera(...c), cam)
    await B(() => window.__bastions.act('jump'))
    await go(0.3, stick)
    await B(() => window.__bastions.act('jump'))
    let t = 0
    let r
    if (w === 'boost') {
      const y0 = (await go(1 / 60, stick)).y
      let top = 0
      for (const to of BOOST) {
        while (t < to - 1e-6) { r = await go(1 / 60, stick); t += 1 / 60; top = Math.max(top, r.y) }
        await pic(`boost-${to.toFixed(2)}`)
      }
      say(`${el} the boost lifts`, top - y0 > 1.2, `${y0.toFixed(2)} -> ${top.toFixed(2)} m ${JSON.stringify(r.boost ?? {})}`)
      if (el === 'earth') say('earth one surge a boost', r.pillar.up <= 1, JSON.stringify(r.pillar))
      continue
    }
    await go(0.2, stick)
    await B(() => window.__bastions.act('jump'))
    const from = await go(1 / 60, stick)
    const dirs = from.flip.dir
    let over = false
    const knees = []
    for (const to of FLIP) {
      while (t < to - 1e-6) { r = await go(1 / 60, stick); t += 1 / 60; over = over || r.flip.over; if (r.flip.going) knees.push(r.flip.knees) }
      if (env.CLOSE) {
        // (heights over the ground, as pinCamera takes them)
        const y = r.y + 0.95
        await B((c) => { window.__bastions.pinCamera(...c); window.__bastions.camStep(1) }, f ? [[r.x - 3.3, y + 0.25, r.z + 0.5 * f], [r.x, y, r.z]] : [[r.x - 0.5 * s, y + 0.25, r.z - 3.3], [r.x, y, r.z]])
      }
      await pic(`${w}-${to.toFixed(2)}`)
    }
    if (knees[0]) console.log(`     knees, left/right, every other frame: ${knees.filter((_, i) => i % 2 === 0).map((k) => k.join('/')).join(' ')}`)
    say(`${el} flip ${w}`, dirs === w && over, `over ${over}, ${Math.hypot(r.x - from.x, r.z - from.z).toFixed(2)} m in ${t.toFixed(2)} s`)
  }
  await page.close()
}

;(async () => {
  if (!fs.existsSync(path.join(root, 'index.html'))) throw new Error('no build: run npm run build first')
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(req.url.split('?')[0]))
    if (file.endsWith('/')) file += 'index.html'
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  })
  const port = Number(env.PORT || 47495)
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const el of els) await one(browser, port, el).catch((e) => say(`${el} ran to the end`, false, e.message.slice(0, 400)))
  await browser.close()
  server.close()
  console.log(bad ? `${bad} failed` : 'all passed')
  process.exit(bad ? 1 : 0)
})()
