// What a thrown move leaves behind, in the built game (`npm run build` first): PASS / FAIL, about a minute, most of it the
// game loading. A duel; the hero throws once; the game's own frames are gone through one by one, 60 a second.
//   node src/features/thrown-wakes/lab/check.cjs
// env: EL=earth|water|fire|air, MOVE=<a move that flies>, SIZE=844x390 (or 390x844), ROOT=<folder> (dist; a build from before fails),
//   OUT=<folder> for pictures: the flight from the side, and the page as a player sees it
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { EL = 'earth', SIZE = '844x390', ROOT = 'dist', OUT } = process.env
const MOVE = process.env.MOVE || { earth: 'slab-shot', water: 'tidal-rush', fire: 'fire-ball', air: 'air-blade' }[EL]
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${EL} ${MOVE}:`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 200, height: 120 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'flame', resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made)
    const scenes = (window.__scenes = [])
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    // the page's clock by hand: a feature's `update` runs only in the game's own frames, and those come far too seldom here
    const raf = window.requestAnimationFrame.bind(window)
    const now = performance.now.bind(performance)
    let [hand, t, late, queue] = [false, 0, 0, []]
    window.requestAnimationFrame = (f) => (hand ? queue.push(f) : raf(() => (hand ? queue.push(f) : f(now() + late))))
    performance.now = () => (hand ? t : now() + late)
    window.__hand = async (on) => {
      if (on) [t, hand] = [now() + late, true]
      else {
        const q = queue
        ;[late, hand, queue] = [t - now(), false, []]
        for (const f of q) window.requestAnimationFrame(f)
      }
      // (the frame that was on its way has to arrive)
      while (on && !queue.length) await new Promise((r) => setTimeout(r, 40))
    }
    window.__go = (n) => {
      for (; n-- > 0;) {
        t += 1000 / 60
        const q = queue
        queue = []
        for (const f of q) f(t)
      }
    }
  })
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([el, foe]) => void window.__bastions.startMode(el, { mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', endless: false, duel: { foe, rounds: 1, standoff: false, dojo: null } }), [EL, EL === 'earth' ? 'fire' : 'earth'])
  await page.waitForFunction(() => window.__bastions.duelInfo().active && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(async () => {
    const H = window.__bastions
    for (let i = 0; i < 60; i++) {
      if (H.snapshot().state === 'play' && !H.flow().countdown && H.duelInfo().phase === 'fight') break
      H.skipIntro()
      H.advanceSim(0.2)
      await new Promise((r) => requestAnimationFrame(r))
    }
    H.filmLook(false)
    window.__find = (name) => { for (const s of window.__scenes) { const o = s.getObjectByName(name); if (o) return o } }
    const { post, camera } = H.debug()
    const real = post.render
    // (a frame without its picture takes no time; the bodies' places are still worked out)
    window.__draw = (on) => { post.render = on ? real : () => { camera.updateMatrixWorld(); for (const s of window.__scenes) s.updateMatrixWorld() } }
    window.__throw = (id, side) => {
      H.stillFoes(999, true)
      H.duelHeal()
      H.setHealth(1)
      H.hold({ yaw: Math.PI / 2 })
      H.warp(-13, -6)
      H.warpFoe(-6, -6)
      window.__go(150)
      const y = H.groundHere(-10, -6).h
      if (side) H.pinCamera([-9.5, y + 1.7, -0.8], [-9.5, y + 1.1, -6])
      else H.pinCamera(null)
      window.__go(20)
      H.trial2Force('me', id, true, 0, 1)
      const ribbons = window.__find('combat-trails-ribbons')
      for (let i = 0; i < 150 && !ribbons.visible; i++) window.__go(1)
      return ribbons
    }
  })
  await page.setViewportSize({ width: 480, height: 240 })
  const got = await B(async (id) => {
    const H = window.__bastions
    await window.__hand(true)
    window.__draw(false)
    // (the trail's own program; others belong to what the camera sees for the first time from here)
    const made = () => H.debug().renderer.info.programs.filter((p) => p.name === 'combat-trails-ribbons').length
    const before = made()
    const ribbons = window.__throw(id, true)
    const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
    const sheet = document.createElement('canvas')
    const [w, h] = [480, 240]
    sheet.width = w * 4
    sheet.height = h * 2
    const g = sheet.getContext('2d', { willReadFrequently: true })
    const got = { seen: 0, front: 0, landed: 0, gold: 0 }
    const { aWay, aLook } = ribbons.geometry.attributes
    for (let k = 0; k < 26; k++) {
      window.__draw(k % 3 === 0)
      window.__go(1)
      // the newest place of a ribbon is the second row of the strip (the first only joins it on): how old, and how wide
      if (ribbons.visible) {
        got.seen++
        const age = aLook.array[2 * 4] * 0.34
        const wide = Math.abs(aWay.array[2 * 4 + 3])
        if (age < 0.001) got.front = Math.max(got.front, wide)
        else if (age > 0.055 && age < 0.2) got.landed = Math.max(got.landed, wide)
      }
      if (k % 3) continue
      const i = k / 3
      if (i > 7) continue
      const [x, y] = [(i % 4) * w, (i >> 2) * h]
      g.drawImage(c, 0, 0, c.width, c.height, x, y, w, h)
      // glaring gold between the two of them, at the height of the throw
      const d = g.getImageData(x + w * 0.27, y + h * 0.4, w * 0.36, h * 0.24).data
      let n = 0
      for (let p = 0; p < d.length; p += 4) if (d[p] > 232 && d[p + 1] > 190 && d[p] - d[p + 2] > 70) n++
      got.gold = Math.max(got.gold, n / (d.length / 4))
    }
    window.__draw(true)
    return { ...got, before, made: made(), strip: sheet.toDataURL('image/jpeg', 0.92) }
  }, MOVE)
  say('something flies and draws its trail', got.seen > 8 && got.front > 0.03, `${got.seen} frames, half ${(got.front * 100).toFixed(0)} cm wide in front`)
  say('once it has landed the trail is closed in front', got.landed < 0.01, `half ${(got.landed * 100).toFixed(1)} cm wide there`)
  if (EL === 'earth') say('a rock has no beam of light behind it', got.gold < 0.02, `${(got.gold * 100).toFixed(1)}% of the way is glaring gold`)
  say('the shader of the trail is there as the fight begins, and no other is made', got.before > 0 && got.made === got.before, `${got.before} then, ${got.made} now`)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, `${EL}-side.jpg`), Buffer.from(got.strip.split(',')[1], 'base64'))
    await page.setViewportSize({ width, height })
    await B((id) => {
      window.__draw(false)
      window.__throw(id, false)
      window.__go(6)
      window.__draw(true)
      window.__go(1)
      window.__bastions.filmLook(true)
    }, MOVE)
    await B(() => window.__hand(false))
    await page.screenshot({ path: path.join(OUT, `${EL}-page-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
