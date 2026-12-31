// The marked ground in the built game (npm run build first): PASS / FAIL, a minute or two, most of it the game loading.
//   node src/features/siege-told-ground/lab/check.cjs
// An attack: the four elements' marks round the hero as the camera of the game sees them, measured; then the first warning a
// fighter gives by itself. SIDE=defender instead waits for the champion of the third wave and its first blow.
// env: SIDE, OWN=flame FOE=stone, SIZE=844x390 (the page's picture), QUALITY=low, OUT=<folder>, ROOT=dist (a build from before shows what it was)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OWN = 'flame', FOE = 'stone', SIZE = '844x390', QUALITY = 'low', OUT, ROOT = 'dist' } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }
;(async () => {
  const t0 = Date.now()
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads and plays: drawing without a graphics card is what takes the time)
  const page = await browser.newPage({ viewport: { width: 240, height: 120 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /siege-told-ground|switched off/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([own, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own }))
    // (three.js tells its developer tools of each scene that is made: that is how the marks are found)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    window.__sheet = () => {
      let m = null
      for (const s of scenes) s.traverse((o) => { if (o.name === 'siege-boss-ground') m = o.children.find((c) => c.geometry?.attributes.aWhen) ?? m })
      return m
    }
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  const shot = async (name) => {
    if (!OUT) return
    fs.mkdirSync(OUT, { recursive: true })
    await page.setViewportSize({ width, height })
    await B(async () => {
      const H = window.__bastions
      const { camera } = H.debug()
      H.filmLook(false)
      for (let i = 0; i < 90; i++) {
        await new Promise((r) => requestAnimationFrame(r))
        const p = H.snapshot().player
        if (Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < 6) break
      }
    })
    await page.screenshot({ path: path.join(OUT, `${SIDE}-${name}-${SIZE}.jpg`), type: 'jpeg', quality: 90 })
  }
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b, {}), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 100 })
  // (a siege opens with a swing of the camera, which goes by the frames that are drawn)
  await page.waitForFunction(() => { const H = window.__bastions; const { camera } = H.debug(); const p = H.snapshot().player; return p && Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < 7 && camera.position.y < 5 }, null, { polling: 100 })
  await B(() => { const H = window.__bastions; H.freezeSim(true); H.filmLook(true) })
  const programs = () => B(() => window.__bastions.programList().map(String).filter((p) => /siege-(told|boss)-ground/.test(p)).length)
  /** Plays until a mark that has not struck yet lies on the ground; s played, or null. */
  const warned = (most, z, within) => B(([most, z, within]) => {
    const H = window.__bastions
    for (let t = 0; t < most; t += 0.1) {
      H.setHealth(1)
      if (z !== null && Math.round(t * 10) % 40 === 0) H.warp(0, z)
      H.playOut(0.1, 1 / 30)
      const m = window.__sheet()
      if (!m) continue
      const now = m.material.uniforms.uTime.value
      const { aWhen, position } = m.geometry.attributes
      const p = H.snapshot().player
      const w = aWhen.array
      for (let i = 0, k = 0; i < w.length; i += 4, k++) {
        if (w[i + 1] > now + 0.15 && w[i] < now - 0.5 && Math.hypot(position.getX(k) - p.x, position.getZ(k) - p.z) < within) return t
      }
    }
    return null
  }, [most, z, within])
  if (SIDE === 'attacker') {
    await B(() => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d))))
    const before = await programs()
    say('the marks are compiled behind the loading screen', before === 1, `${before} program(s)`)
    await page.setViewportSize({ width: 844, height: 390 })
    const got = await B(() => {
      const H = window.__bastions
      const sheet = window.__sheet()
      const a = sheet.geometry.attributes
      const u = sheet.material.uniforms
      const [kind, glow] = [u.uKind.value, u.uGlow.value.getHex()]
      // (nothing is told yet: shown for the pictures alone)
      Object.defineProperty(sheet, 'visible', { get: () => true, set() {}, configurable: true })
      H.setHealth(1)
      // (open ground, and the game's own place for the camera, which follows only in frames that are drawn)
      H.warp(2, -96)
      H.hold({ yaw: 0 })
      H.playOut(0.4, 1 / 30)
      const p = H.snapshot().player
      const y = H.groundHere(p.x, p.z).h
      H.pinCamera([p.x - 1.3, y + 2.65, p.z - 5], [p.x - 0.2, y + 1.1, p.z + 1])
      // as `BossGroundFx.lay` does it, in the first place
      const lay = ([shape, inner, outer, half], x, z, yaw, start, hit) => {
        const [s, c, e] = [Math.sin(yaw), Math.cos(yaw), 0.6]
        const wide = shape === 3 ? half + e : shape === 2 ? Math.sin(half) * outer + e : outer + e
        const from = shape === 3 ? inner - e : shape === 2 ? -e : -outer - e
        for (let j = 0, k = 0; j < 25; j++) for (let i = 0; i < 25; i++, k++) {
          const along = from + ((outer + e - from) * j) / 24
          const side = -wide + (2 * wide * i) / 24
          const X = x + s * along + c * side
          const Z = z + c * along - s * side
          a.position.setXYZ(k, X, H.groundHere(X, Z).h + 0.06, Z)
          a.aAt.setXY(k, side, along)
          a.aZone.setXYZW(k, inner, outer, half, shape)
          a.aWhen.setXYZW(k, start, hit, hit + 6, 0)
        }
        for (const n of ['position', 'aAt', 'aZone', 'aWhen']) { a[n].clearUpdateRanges(); a[n].needsUpdate = true }
      }
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const [w, h, times] = [300, 170, [-0.8, -0.45, -0.08, 0.04, 0.25, 1.5]]
      const pic = document.createElement('canvas')
      pic.width = w * times.length
      pic.height = h * 4
      const q = pic.getContext('2d', { willReadFrequently: true })
      const disc = [0, 0, 2, 0]
      const looks = [['stone', 1, 0xa6e05a, disc], ['flame', 2, 0xff6a1e, disc], ['tide', 0, 0x7fe0ff, disc], ['gale', 3, 0xbfe6ff, [3, 0, 12, 0.7]]]
      const now = u.uTime.value
      const white = {}
      looks.forEach(([name, k, colour, zone], row) => {
        u.uKind.value = k
        u.uGlow.value.set(colour)
        white[name] = times.map((t, col) => {
          if (zone[0] === 3) lay(zone, p.x + 3, p.z + 8, Math.PI + 0.35, now - 1 - t, now - t)
          else lay(zone, p.x, p.z, 0, now - 1 - t, now - t)
          H.frameCost(1, false, H.filmClock())
          const W = c.width * 0.6
          const T = (W * h) / w
          q.drawImage(c, (c.width - W) / 2, c.height * 0.98 - T, W, T, w * col, h * row, w - 2, h - 2)
          const d = q.getImageData(w * col, h * row, w - 2, h - 2).data
          let n = 0
          for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) > 205) n++
          return +((400 * n) / d.length).toFixed(1)
        })
      })
      u.uKind.value = kind
      u.uGlow.value.set(glow)
      lay([0, 0, 0.01, 0], 0, 500, 0, now - 20, now - 19)
      delete sheet.visible
      H.pinCamera(null)
      return { white, url: pic.toDataURL('image/jpeg', 0.92) }
    })
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      fs.writeFileSync(path.join(OUT, 'four.jpg'), Buffer.from(got.url.split(',')[1], 'base64'))
    }
    for (const [name, list] of Object.entries(got.white)) say(`${name}: nothing burns out to white`, Math.max(...list) < 2, `% of the picture: ${list.join(' ')}`)
    await page.setViewportSize({ width: 240, height: 120 })
    const t = await warned(60, -66, 4)
    say('a fighter tells of a blow by itself', t !== null, t === null ? '' : `after ${t.toFixed(1)} s near the wall`)
    await shot('told')
    say('no program is made for it in the fight', (await programs()) === before)
  } else {
    const t = await warned(200, null, 12)
    say('the champion tells of a blow', t !== null, t === null ? '' : `after ${t.toFixed(0)} s`)
    await shot('told')
    say('its marks have one program', (await programs()) === 1)
  }
  const look = await B(() => window.__sheet()?.material.customProgramCacheKey())
  say('they wear the new look', look === 'eb-siege-told-ground', look)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  console.log(`(${((Date.now() - t0) / 1000).toFixed(0)} s)`)
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
