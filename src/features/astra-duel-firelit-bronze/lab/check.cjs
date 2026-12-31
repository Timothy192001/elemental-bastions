// The duel ring's bronze bowls by their own fire, in the built game (`npm run build` first): PASS / FAIL and pictures.
//   OUT=<folder> node src/features/astra-duel-firelit-bronze/lab/check.cjs
// env: OUT (pictures, outside the repo), ROOT=dist, CHROME_PATH (else Playwright's own), QUALITY=medium
//
// What it looks at, each with the firelight on and off (the same moment twice, nothing else changed):
// - a low view along the ring at both phone sizes: the bowl insides brighten, collar, stem and foot do not change a pixel
// - close and at rim height: the glint on the rolled rim
// - each bowl's fire breathes on its own (two bowls over a second of the fires' clock)
// - the camera backs out of a bowl and away: wherever the bowl is left out of the picture its reflection is too, and as it comes
//   back the firelight per pixel of bronze never jumps above what a whole bowl shows (no flash)
// - no shader is built for it after the duel's first frame
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { OUT, ROOT = 'dist', CHROME_PATH, QUALITY = 'medium' } = process.env
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const t0 = Date.now()
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({
    ...(CHROME_PATH ? { executablePath: CHROME_PATH } : {}),
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  })
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((q) => {
    Element.prototype.requestFullscreen = async () => {}
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, QUALITY)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(() => void window.__bastions.startMode('air', { mode: 'duel', duel: { foe: 'fire' } }))
  await page.waitForFunction(() => { window.__bastions.skipIntro(); return document.body.dataset.state === 'play' }, null, { polling: 100 })
  const programs = () => B(() => window.__bastions.programList().map(String))
  const first = await B(() => {
    const H = window.__bastions
    H.advanceSim(5)
    H.freezeSim(true)
    const { scene, renderer, camera, post } = H.debug()
    const bowls = scene.getObjectByName('combat-braziers')
    const fires = scene.getObjectByName('combat-sparks')
    const mat = bowls.material
    const U = () => renderer.properties.get(mat).uniforms || {}
    const a = bowls.instanceMatrix.array
    const at = (i) => ({ x: a[i * 16 + 12], y: a[i * 16 + 13], z: a[i * 16 + 14] })
    const c2d = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    // `fire` 0/1, `cut` the fire-bowls-aside share (0: every bowl whole), `see`: its eye and hero (else as the game left them)
    const render = (o = {}) => {
      const u = U()
      if (u.uEbdbLook) u.uEbdbLook.value.x = o.fire ?? 1
      if (u.uEbdbClock && o.clock !== undefined) u.uEbdbClock.value = o.clock
      if (u.uEbfbOn) u.uEbfbOn.value = o.cut ?? 0
      if (o.see && u.uEbfbEye) { u.uEbfbEye.value.set(o.see[0], o.see[1], o.see[2]); u.uEbfbHero.value.set(o.see[3], o.see[4], o.see[5]) }
      bowls.visible = o.bowls ?? true
      fires.visible = o.fires ?? true
      if (o.raw) renderer.render(scene, camera)
      else post.render()
      bowls.visible = fires.visible = true
      if (u.uEbdbLook) u.uEbdbLook.value.x = 1
      const cv = renderer.domElement
      c2d.canvas.width = cv.width
      c2d.canvas.height = cv.height
      c2d.drawImage(cv, 0, 0)
      return c2d.getImageData(0, 0, cv.width, cv.height).data
    }
    const jpeg = () => c2d.canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
    // |a - b| x4, on black: where the firelight is
    const diffJpeg = (x, y) => {
      const img = c2d.createImageData(c2d.canvas.width, c2d.canvas.height)
      for (let k = 0; k < x.length; k += 4) for (let c = 0; c < 3; c++) img.data[k + c] = Math.min(255, Math.abs(x[k + c] - y[k + c]) * 4)
      for (let k = 3; k < x.length; k += 4) img.data[k] = 255
      c2d.putImageData(img, 0, 0)
      return jpeg()
    }
    const project = (i, ly) => { const p = at(i); V.set(p.x, p.y + ly, p.z).project(camera); return { x: (V.x * 0.5 + 0.5) * renderer.domElement.width, y: (0.5 - V.y * 0.5) * renderer.domElement.height, z: V.z } }
    // the summed firelight (luma) in the screen box of bowl i, from y0 to y1 of its own height
    const energy = (x, y, i, y0, y1) => {
      const a = project(i, y0), b = project(i, y1), cv = renderer.domElement
      if (a.z > 1 || b.z > 1) return 0
      const h = Math.abs(a.y - b.y), w = h * 0.75
      let e = 0
      for (let yy = Math.max(0, Math.floor(Math.min(a.y, b.y))); yy < Math.min(cv.height, Math.ceil(Math.max(a.y, b.y))); yy++)
        for (let xx = Math.max(0, Math.floor(a.x - w / 2)); xx < Math.min(cv.width, Math.ceil(a.x + w / 2)); xx++) {
          const k = (yy * cv.width + xx) * 4
          e += 0.2126 * (x[k] - y[k]) + 0.7152 * (x[k + 1] - y[k + 1]) + 0.0722 * (x[k + 2] - y[k + 2])
        }
      return e
    }
    const aim = (e, t) => {
      camera.position.set(e.x, e.y, e.z)
      camera.lookAt(t.x, t.y, t.z)
      camera.updateMatrixWorld(true)
    }
    const V = new camera.position.constructor()
    // the pixel (3x3 mean, 0..255 per channel) where bowl i's own point (local r toward the eye, y) is seen
    const sample = (img, i, r, y, side) => {
      const p = at(i)
      const dx = camera.position.x - p.x, dz = camera.position.z - p.z, l = Math.sqrt(dx * dx + dz * dz)
      const s = side ?? 1
      V.set(p.x + (dx / l) * r * s, p.y + y, p.z + (dz / l) * r * s).project(camera)
      const cv = renderer.domElement
      const px = Math.round((V.x * 0.5 + 0.5) * cv.width), py = Math.round((0.5 - V.y * 0.5) * cv.height)
      let R = 0, G = 0, Bl = 0, n = 0
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const x = px + ox, yy = py + oy
        if (x < 0 || yy < 0 || x >= cv.width || yy >= cv.height) continue
        const k = (yy * cv.width + x) * 4
        R += img[k]; G += img[k + 1]; Bl += img[k + 2]; n++
      }
      return n ? [R / n, G / n, Bl / n] : [NaN, NaN, NaN]
    }
    window.__eb = { H, scene, renderer, camera, bowls, U, at, render, jpeg, diffJpeg, energy, aim, sample, count: bowls.count, program: () => renderer.properties.get(mat).currentProgram, version: () => mat.version }
    render()
    const u = U()
    return { key: mat.customProgramCacheKey(), has: !!u.uEbdbLook, cut: !!u.uEbfbOn, lights: (() => { let n = 0; scene.traverse((o) => { if (o.isLight) n++ }); return n })() }
  })
  say('the bowls’ shader has the firelight and fire-bowls-aside’s cut', first.has && first.cut && /astra-duel-firelit-bronze/.test(first.key) && /fire-bowls-aside/.test(first.key), JSON.stringify(first))
  const was = new Set(await programs())
  const before = await B(() => { const E = window.__eb; E.firstProgram = E.program(); return E.version() })
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  const save = async (name) => { if (OUT) fs.writeFileSync(path.join(OUT, name + '.jpg'), Buffer.from(await B(() => window.__eb.jpeg()), 'base64')) }
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

  // ---- the low view along the ring, both phone sizes, and two close views
  const views = {
    // from inside the ring a few metres before bowl 1, at a standing eye height, along the ring past bowls 1 and 2
    along: (E) => { const a1 = (1.5 * Math.PI * 2) / 12; const R = 22.94; return [{ x: Math.sin(a1 - 0.17) * (R - 1.25), y: E.at(1).y + 1.7, z: Math.cos(a1 - 0.17) * (R - 1.25) }, { x: Math.sin(a1 + 0.2) * R, y: E.at(1).y + 1.15, z: Math.cos(a1 + 0.2) * R }] },
    close: (E) => { const p = E.at(1); const l = Math.hypot(p.x, p.z); return [{ x: p.x - (p.x / l) * 1.75, y: p.y + 2.35, z: p.z - (p.z / l) * 1.75 }, { x: p.x, y: p.y + 1.2, z: p.z }] },
    rim: (E) => { const p = E.at(1); const l = Math.hypot(p.x, p.z); return [{ x: p.x - (p.x / l) * 2.1 + (p.z / l) * 0.5, y: p.y + 1.66, z: p.z - (p.z / l) * 2.1 - (p.x / l) * 0.5 }, { x: p.x, y: p.y + 1.25, z: p.z }] },
  }
  for (const [width, height, sizes] of [[844, 390, ['along', 'close', 'rim']], [390, 844, ['along', 'close']]]) {
    await page.setViewportSize({ width, height })
    await B(() => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d))))
    for (const view of sizes) {
      const got = await B(([src, clock]) => {
        const E = window.__eb
        const [e, t] = new Function('E', 'return (' + src + ')(E)')(E)
        E.aim(e, t)
        // measured without the post pass (bloom spreads light past an edge; the game's eye adapts from frame to frame)
        const off = E.render({ fire: 0, clock, raw: true })
        const on = E.render({ fire: 1, clock, raw: true })
        const again = E.render({ fire: 0, clock, raw: true })
        const stats = {}
        for (const i of [1, 2]) {
          const part = (r, y, side) => [E.sample(off, i, r, y, side), E.sample(on, i, r, y, side), E.sample(again, i, r, y, side)]
          stats[i] = {
            // the upper inside wall beyond the middle (seen over the near rim), the crown nearest the eye, collar, stem, foot
            inside: part(0.44, 1.42, -1),
            crown: part(0.53, 1.46),
            collar: part(0.27, 1.08),
            stem: part(0.21, 0.62),
            foot: part(0.5, 0.0),
            // whole regions: the bowl (cup and rim) and everything under it
            bowl: E.energy(on, off, i, 1.2, 1.5),
            under: E.energy(on, off, i, -0.16, 0.75),
            noise: E.energy(again, off, i, -0.16, 1.5),
          }
        }
        let changed = 0
        for (let k = 0; k < on.length; k += 4) if (Math.abs(on[k] - off[k]) + Math.abs(on[k + 1] - off[k + 1]) + Math.abs(on[k + 2] - off[k + 2]) > 6) changed++
        const diff = E.diffJpeg(on, off)
        E.render({ fire: 1, clock })
        const shotOn = E.jpeg()
        E.render({ fire: 0, clock })
        const shotOff = E.jpeg()
        return { stats, changed: +((changed / (on.length / 4)) * 100).toFixed(2), diff, shotOn, shotOff }
      }, [views[view].toString(), 0.37])
      if (OUT) for (const [k, v] of [['on', got.shotOn], ['off', got.shotOff], ['diff', got.diff]]) fs.writeFileSync(path.join(OUT, `${view}-${width}-${k}.jpg`), Buffer.from(v, 'base64'))
      for (const i of ['1', '2']) {
        const s = got.stats[i]
        const d = (z) => +(lum(z[1]) - lum(z[0])).toFixed(1)
        const line = Object.fromEntries(['inside', 'crown', 'collar', 'stem', 'foot'].map((k) => [k, d(s[k])]))
        console.log(`     ${view} ${width}x${height} bowl ${i}: luma gain`, JSON.stringify(line), `| in its box: bowl ${Math.round(s.bowl)}, under it ${Math.round(s.under)}, noise ${Math.round(s.noise)}`)
      }
      const s = got.stats[1]
      console.log(`     ${view} ${width}x${height}: ${got.changed}% of the picture changes`)
      say(`${view} ${width}x${height}: the bowl brightens`, s.bowl > 200 && s.bowl > 20 * Math.abs(s.noise), `+${Math.round(s.bowl)}`)
      const quiet = ['collar', 'stem', 'foot'].map((k) => (Number.isNaN(s[k][0][0]) ? 0 : Math.abs(lum(s[k][1]) - lum(s[k][0]))))
      say(`${view} ${width}x${height}: collar, stem and foot keep their shade`, Math.abs(s.under) < Math.max(40, s.bowl * 0.01) && Math.max(...quiet) < 1, `stem and foot ${Math.round(s.under)} against ${Math.round(s.bowl)} in the bowl; collar, stem, foot points ${quiet.map((v) => v.toFixed(1))}`)
    }
  }

  // ---- each fire its own: the far inside wall of bowls 1 and 2 over a second of the fires' clock
  await page.setViewportSize({ width: 844, height: 390 })
  const breath = await B((src) => {
    const E = window.__eb
    const [e, t] = new Function('E', 'return (' + src + ')(E)')(E)
    E.aim(e, t)
    const off = E.render({ fire: 0, clock: 3, raw: true, fires: false })
    const a = [], b = []
    for (let k = 0; k < 24; k++) {
      const img = E.render({ clock: 3 + k * 0.041, raw: true, fires: false })
      a.push(E.energy(img, off, 1, 1.2, 1.5))
      b.push(E.energy(img, off, 2, 1.2, 1.5))
    }
    return { a, b }
  }, ((E) => { const m = (1.5 + 0.5) * Math.PI * 2 / 12; return [{ x: Math.sin(m) * 13, y: E.at(1).y + 3.2, z: Math.cos(m) * 13 }, { x: Math.sin(m) * 23, y: E.at(1).y + 1.2, z: Math.cos(m) * 23 }] }).toString())
  const spread = (v) => (Math.max(...v) - Math.min(...v)) / Math.max(1, mean(v))
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length
  const corr = (() => { const ma = mean(breath.a), mb = mean(breath.b); let n = 0, da = 0, db = 0; for (let i = 0; i < breath.a.length; i++) { n += (breath.a[i] - ma) * (breath.b[i] - mb); da += (breath.a[i] - ma) ** 2; db += (breath.b[i] - mb) ** 2 } return n / Math.sqrt(da * db || 1) })()
  say('each bowl’s firelight breathes on its own', spread(breath.a) > 0.08 && spread(breath.b) > 0.08 && corr < 0.9, `bowl 1 ±${(50 * spread(breath.a)).toFixed(0)}%, bowl 2 ±${(50 * spread(breath.b)).toFixed(0)}%; correlation ${corr.toFixed(2)}`)

  // ---- backing out of a bowl and away from it, its fire-bowls-aside cut on, as the game sets it
  const walk = await B(() => {
    const E = window.__eb
    const p = E.at(4)
    const l = Math.hypot(p.x, p.z), nx = p.x / l, nz = p.z / l
    // the hero far to one side, so only the near-the-eye rule leaves the bowl out (whole from 5.8 m)
    const hero = [p.x - nx * 1 + nz * 6, p.y + 1.3, p.z - nz * 1 - nx * 6]
    const rows = []
    const diff = (x, y, k) => Math.abs(x[k] - y[k]) + Math.abs(x[k + 1] - y[k + 1]) + Math.abs(x[k + 2] - y[k + 2])
    for (let d = 0; d <= 8.01; d += d < 3.4 || d > 6.4 ? 0.5 : 0.25) {
      const e = { x: p.x - nx * d, y: p.y + 1.7, z: p.z - nz * d }
      E.aim(e, { x: p.x, y: p.y + 1.1, z: p.z })
      const see = [e.x, e.y, e.z, ...hero]
      const none = E.render({ cut: 1, see, clock: 1, bowls: false, fires: false, raw: true })
      const bare = E.render({ cut: 1, see, clock: 1, fires: false, raw: true })
      const bareDark = E.render({ cut: 1, see, clock: 1, fires: false, fire: 0, raw: true })
      const whole = E.render({ cut: 0, see, clock: 1, fires: false, raw: true })
      const wholeDark = E.render({ cut: 0, see, clock: 1, fires: false, fire: 0, raw: true })
      let metal = 0, lit = 0, orphan = 0, gain = 0, full = 0
      for (let k = 0; k < bare.length; k += 4) {
        const m = diff(bare, none, k) > 0
        const f = diff(bare, bareDark, k) > 3
        if (m) metal++
        if (f) { lit++; if (!m) orphan++ }
        gain += Math.max(0, (bare[k] + bare[k + 1] + bare[k + 2]) - (bareDark[k] + bareDark[k + 1] + bareDark[k + 2]))
        full += Math.max(0, (whole[k] + whole[k + 1] + whole[k + 2]) - (wholeDark[k] + wholeDark[k + 1] + wholeDark[k + 2]))
      }
      rows.push({ d: +d.toFixed(2), metal, lit, orphan, gain: Math.round(gain / 3), full: Math.round(full / 3) })
    }
    return rows
  })
  for (const r of walk) if (r.d % 1 === 0 || (r.d > 4 && r.d < 6.1)) console.log(`     ${r.d.toFixed(2)} m: bronze px ${r.metal}, lit px ${r.lit}, lit without bronze ${r.orphan}; firelight ${r.gain} of a whole bowl's ${r.full} (${r.full ? Math.round((100 * r.gain) / r.full) : 0}%)`)
  const gone = walk.filter((r) => r.d < 4.3)
  say('while the camera is in the bowl or near it, no reflection is left behind', gone.every((r) => r.lit <= 2 && r.orphan <= 2), JSON.stringify(gone.filter((r) => r.lit > 2).slice(0, 3)))
  say('as the bowl comes back, its light comes only with its bronze', walk.every((r) => r.orphan === 0), JSON.stringify(walk.filter((r) => r.orphan > 0).slice(0, 3)))
  const share = walk.map((r) => (r.full > 200 ? r.gain / r.full : r.gain > 50 ? 9 : 0))
  let rise = true
  for (let i = 1; i < share.length; i++) if (share[i] < share[i - 1] - 0.05) rise = false
  say('…coming back as the bronze does, never brighter than the whole bowl', share.every((v) => v <= 1.02) && rise, share.map((v) => v.toFixed(2)).join(' '))
  if (OUT) for (const d of [0.25, 3, 4.75, 5.25, 5.75, 7]) {
    await B((d) => {
      const E = window.__eb
      const p = E.at(4)
      const l = Math.hypot(p.x, p.z), nx = p.x / l, nz = p.z / l
      const e = { x: p.x - nx * d, y: p.y + 1.7, z: p.z - nz * d }
      E.aim(e, { x: p.x, y: p.y + 1.1, z: p.z })
      E.render({ cut: 1, see: [e.x, e.y, e.z, p.x - nx + nz * 6, p.y + 1.3, p.z - nz - nx * 6], clock: 1 })
    }, d)
    await save(`back-out-${String(d).replace('.', '_')}`)
  }

  const after = await B(() => { const E = window.__eb; return { same: E.program() === E.firstProgram, version: E.version() } })
  const more = (await programs()).filter((p) => !was.has(p) && /firelit|fire-bowls/.test(p))
  say('the bowls’ program is never built again in the fight', after.same && after.version === before && !more.length, JSON.stringify(after) + ' ' + more.join(' ').slice(0, 200))
  // ---- the same views at dusk (a different hour builds its own programs: after the check above, and pictures only)
  if (OUT) {
    await page.setViewportSize({ width: 844, height: 390 })
    await B(() => { window.__eb.H.timeOfDay('dusk'); return new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d))) })
    for (const view of ['along', 'rim', 'close']) {
      const got = await B((src) => {
        const E = window.__eb
        const [e, t] = new Function('E', 'return (' + src + ')(E)')(E)
        E.aim(e, t)
        const rawOn = E.render({ fire: 1, clock: 0.37, raw: true })
        const rawOff = E.render({ fire: 0, clock: 0.37, raw: true })
        const diff = E.diffJpeg(rawOn, rawOff)
        E.render({ fire: 1, clock: 0.37 })
        const on = E.jpeg()
        E.render({ fire: 0, clock: 0.37 })
        return { on, off: E.jpeg(), diff }
      }, views[view].toString())
      for (const k of ['on', 'off', 'diff']) fs.writeFileSync(path.join(OUT, `dusk-${view}-844-${k}.jpg`), Buffer.from(got[k], 'base64'))
    }
  }

  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 900)); process.exit(1) })
