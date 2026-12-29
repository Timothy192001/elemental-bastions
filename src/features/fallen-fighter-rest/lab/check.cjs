// A beaten fighter in the built game (`npm run build` first): a Duel (or another MODE), the nearest foe is struck down. PASS / FAIL, about a minute, most of it
// the game loading. env: FOE=water|earth|air|fire (who falls), EL=earth (the player), MAP=ruined-plain, MODE=duel, OUT=<folder> for pictures,
// SIZE=844x390, ROOT=dist (BEFORE=1: a build without the feature, to measure and to take the same pictures of)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'earth', FOE = 'water', MAP = 'ruined-plain', MODE = 'duel', OUT, SIZE = '844x390', ROOT = 'dist', BEFORE } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const [width, height] = SIZE.split('x').map(Number)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(res)
})
let bad = 0
const t0 = Date.now()
const ok = (what, good, more = '') => { if (!good && !BEFORE) bad++; console.log(BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/switched off/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(() => {
    // (a match asks for the whole screen, and a window that has it cannot be resized)
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
    // (three.js tells its developer tools of each scene that is made: that is how the drawn skeletons are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** the body nearest `at`: its white edge light, what its coat glows with, and how high its joints are over the ground (cm) */
    window.__lying = (at) => {
      let best = null
      let near = 1.5
      for (const s of scenes) s.traverse((o) => {
        if (!o.userData.rimU) return
        for (let t = o; t; t = t.parent) if (!t.visible) return
        const hips = o.getObjectByName('pelvis')
        if (!hips) return
        const e = hips.matrixWorld.elements
        const d = Math.hypot(e[12] - at.x, e[14] - at.z)
        if (d < near) { near = d; best = o }
      })
      if (!best) return null
      const cm = {}
      for (const n of ['pelvis', 'hand_l', 'hand_r', 'foot_l', 'foot_r']) {
        const b = best.getObjectByName(n)
        b.updateWorldMatrix(true, false)
        const e = b.matrixWorld.elements
        cm[n] = Math.round((e[13] - window.__bastions.groundHere(e[12], e[14]).h) * 100)
      }
      const r = best.userData.rimU.value
      // (the coat is the one material of a body the game lights up)
      let tint = 0
      best.traverse((o) => { if (o.isSkinnedMesh && [0xffb080, 0xff4a10, 0xa8dcff].includes(o.material.emissive?.getHex())) tint = Math.max(tint, o.material.emissiveIntensity) })
      return { white: r.x === 1 && r.y === 1 && r.z === 1 ? +r.w.toFixed(2) : 0, tint: +tint.toFixed(2), cm }
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([el, foe, map, mode]) => window.__bastions.startMode(el, { mode, map, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 3, standoff: false, dojo: null } }), [EL, FOE, MAP, MODE])
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(async () => {
    const H = window.__bastions
    H.skipIntro()
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && (H.duelInfo()?.phase ?? 'fight') === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(true)
    H.stillFoes(600, true)
  })
  await page.setViewportSize({ width, height })
  await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  // struck down the way a match does it, 2.2 m from the player
  const foe = await B(([mode, el]) => {
    const H = window.__bastions
    if (mode !== 'duel') {
      // (the field of a siege is wide: one of its own, close by)
      H.labQuiet()
      H.spawnDummy(el, 'stand', 2.2, 120)
      H.playOut(0.5, 1 / 30)
      const f = H.nearestFoe()
      window.__foe = { x: f.x, z: f.z }
      return f.id
    }
    H.warp(0, 6)
    H.warpFoe(0, 8.2)
    H.hold({ yaw: 0 })
    H.playOut(1, 1 / 30)
    const f = H.nearestFoe()
    window.__foe = { x: f.x, z: f.z }
    return f.id
  }, [MODE, FOE])
  let t = 0
  const at = (to) => B((s) => {
    const H = window.__bastions
    if (s > 0) H.playOut(s, 1 / 60)
    return window.__lying(window.__foe)
  }, to - t).finally(() => (t = to))
  const look = async (name) => {
    if (!OUT) return
    await B(() => {
      const H = window.__bastions
      const { x, z } = window.__foe
      const y = H.groundHere(x, z).h
      H.pinCamera([x + 1.9, y + 1.25, z + 0.1], [x, y + 0.3, z + 0.35])
      H.frameCost(1, false)
    })
    fs.mkdirSync(OUT, { recursive: true })
    await page.screenshot({ type: 'png', path: path.join(OUT, `${FOE}-${name}${BEFORE ? '-before' : ''}.png`) })
  }
  // (blow by blow: one that takes all their health at once would cover them in dust)
  const blows = await B(([id, el]) => {
    const H = window.__bastions
    for (let n = 1; n < 80; n++) {
      if (!H.unit(id)?.alive) return 0
      H.labStrike(id, el, false, 25)
      H.playOut(1 / 60 - 1e-5, 1 / 60)
      // (each blow pushes them on)
      const f = H.unit(id)
      if (f) window.__foe = { x: f.x, z: f.z }
      if (!f?.alive) return n
      H.playOut(0.25, 1 / 60)
    }
    return 0
  }, [foe, EL])
  ok('the foe is beaten', blows > 0, `${blows} blows`)
  await B(() => window.__bastions.frameCost(1, false))
  const hit = await at(0)
  ok('the last blow still flashes', !!hit && hit.white > 0.3, JSON.stringify(hit))
  // (a body burns for a few seconds and its armour cools within one)
  const soon = await at(0.5)
  ok('and the flash goes out', !!soon && soon.white === 0, JSON.stringify(soon))
  await at(1.1)
  await look('falls')
  // (a duel puts both back on their marks soon after)
  const lies = await at(1.9)
  await look('lies')
  ok('hands and boots lie on the ground (no joint of theirs over 13 cm)', !!lies && Math.max(lies.cm.hand_l, lies.cm.hand_r, lies.cm.foot_l, lies.cm.foot_r) <= 13, JSON.stringify(lies))
  ok('in their own colours', !!lies && lies.white === 0 && (EL === 'fire' || lies.tint === 0), `white ${lies?.white}, tint ${lies?.tint}`)
  ok('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e.message ?? e); process.exit(1) })
