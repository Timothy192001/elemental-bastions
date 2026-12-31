// Do weapons hang in the air where a soldier is seen through? In the built game (npm run build first): PASS / FAIL, about a
// minute, most of it the game loading. The hero stands among their own army and looks round; at each stop every weapon is
// compared with the soldier who carries it, and the picture with one without weapons.
//   node src/features/siege-weapons-in-sight/lab/check.cjs
// env: OWN / FOE (flame / stone), SIDE=attacker|defender, SIZE=844x390 (or 390x844), OUT=<folder> for pictures,
//   ROOT=<folder> (dist; a build from before fails), STOPS=<number> (6), TIMES=1 for what takes how long
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { OWN = 'flame', FOE = 'stone', SIDE = 'attacker', SIZE = '844x390', ROOT = 'dist', STOPS = '6', OUT } = process.env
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
const t0 = Date.now()
const mark = (what) => process.env.TIMES && console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s: ${what}`)
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${OWN} ${SIDE} ${SIZE}:`, what, more) }
;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (small while it loads: drawing in software is what takes the time)
  const page = await browser.newPage({ viewport: { width: 200, height: 120 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
  page.setDefaultTimeout(110000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load resource/.test(m.text())) || /switched off/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.addInitScript((f) => {
    Element.prototype.requestFullscreen = () => Promise.resolve()
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
    // (three.js tells its developer tools of each scene that is made)
    const scenes = (window.__scenes = [])
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const find = (name) => { for (const s of scenes) { const o = s.getObjectByName(name); if (o) return o } }
    /** Weapons in the picture whose bearer is mostly left out, and how many of those are not. */
    window.__loose = () => {
      const men = []
      for (const s of scenes) s.traverse((o) => {
        if (!o.isInstancedMesh || !/^crowd-.*-coat$/.test(o.name) || !o.visible) return
        const at = o.instanceMatrix.array
        const fade = o.geometry.attributes.aFade.array
        for (let i = 0; i < o.count; i++) men.push([at[i * 16 + 12], at[i * 16 + 14], fade[i]])
      })
      let clear = 0
      let loose = 0
      for (const m of find('siege-soldier-arms').children) {
        const at = m.instanceMatrix.array
        const own = m.geometry.attributes.aFade?.array
        for (let i = 0; i < m.count; i++) {
          // the bearer: the nearest. (where two stand so close that it could be either, the thing says nothing)
          const [x, z] = [at[i * 16 + 12], at[i * 16 + 14]]
          const near = men.map((q) => [Math.hypot(q[0] - x, q[1] - z), q[2]]).sort((a, b) => a[0] - b[0])
          if (!near[0] || near[0][0] > 0.9 || (near[1] && near[1][0] - near[0][0] < 0.3) || near[0][1] < 0.6) continue
          clear++
          if (near[0][1] - (own ? own[i] : 0) > 0.05) loose++
        }
      }
      return { clear, loose }
    }
    /** The same moment as it was before: nothing is left out of a weapon (false), or as it is now. */
    const kept = new Map()
    window.__follow = (on) => {
      for (const m of find('siege-soldier-arms').children) {
        const a = m.geometry.attributes.aFade
        if (!a) continue
        if (!kept.has(m)) kept.set(m, [a, new a.constructor(new a.array.constructor(a.count), 1)])
        m.geometry.setAttribute('aFade', kept.get(m)[on ? 0 : 1])
      }
      window.__bastions.frameCost(1, false, window.__bastions.filmClock())
    }
    /** The share of the picture that weapons cover: it is drawn with them and without, in the same moment. */
    window.__cover = () => {
      const H = window.__bastions
      const arms = find('siege-soldier-arms')
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]
      const k = document.createElement('canvas')
      k.width = 422
      k.height = Math.round((422 * c.height) / c.width)
      const g = k.getContext('2d', { willReadFrequently: true })
      const clock = H.filmClock()
      const take = (on) => {
        arms.visible = on
        H.frameCost(1, false, clock)
        g.drawImage(c, 0, 0, k.width, k.height)
        return g.getImageData(0, 0, k.width, k.height).data
      }
      take(true)
      const a = take(true)
      const b = take(false)
      arms.visible = true
      let n = 0
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 45) n++
      return n / (a.length / 4)
    }
  }, OWN)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.evaluate(([s, a, b]) => void window.__bastions.startSiege(s, a, b, { wallLevel: 5, turretLevel: 5 }), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 100 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  mark('play begins')
  const shaders = () => page.evaluate(() => window.__bastions.programList().filter((p) => JSON.stringify(p).includes('eb-siege-arms')).length)
  const programs = await shaders()
  const rows = []
  for (let i = 0; i < +STOPS; i++) {
    await page.evaluate(([i, side]) => {
      const H = window.__bastions
      H.filmLook(true)
      H.setHealth(1)
      if (i === 0) H.siegeMatch().command({ command: 'follow-hero' })
      // before somebody of their own, who then stands between them and the camera; a little to one side, then to the other
      const men = H.siegeMatch().figures().filter((f) => f.side === side && f.alive && f.key > 0 && !f.lift)
      const f = men[(i * 7) % men.length]
      const yaw = (side === 'attacker' ? 0 : Math.PI) + (i % 3 - 1) * 0.5
      H.warp(f.x + Math.sin(yaw) * 2.4 + 0.2, f.z + Math.cos(yaw) * 2.4)
      H.hold({ yaw })
      H.playOut(0.7, 1 / 30)
    }, [i, SIDE])
    // (at its real size only for the pictures)
    await page.setViewportSize({ width, height })
    rows.push(await page.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(r))
      const cover = window.__cover()
      const got = window.__loose()
      window.__follow(false)
      const was = window.__cover()
      window.__bastions.frameCost(1, false, window.__bastions.filmClock())
      return { ...got, cover, was }
    }))
    if (OUT) {
      fs.mkdirSync(OUT, { recursive: true })
      // (the same moment twice: weapons as they were, and as they are)
      for (const now of [false, true]) {
        await page.evaluate((on) => window.__follow(on), now)
        await page.screenshot({ path: path.join(OUT, `${OWN}-${SIDE}-${SIZE}-${i}-${now ? 'now' : 'was'}.jpg`), type: 'jpeg', quality: 90 })
      }
    }
    await page.evaluate(() => window.__follow(true))
    await page.setViewportSize({ width: 200, height: 120 })
    mark(`stop ${i}`)
  }
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0)
  say('somebody was seen through', sum('clear') >= 4, `${sum('clear')} things in the hands of such soldiers`)
  say('none of what they carry is left hanging in the air', sum('loose') === 0, `${sum('loose')} of ${sum('clear')}`)
  for (const [k, what] of [['was', 'left whole, as before'], ['cover', 'now']]) console.log(`     weapons cover ${rows.map((r) => (r[k] * 100).toFixed(1)).join(' ')} % of the picture ${what}: mean ${((sum(k) / rows.length) * 100).toFixed(2)}`)
  const after = await shaders()
  say('the shader of the weapons is there as play begins, and no other is made', programs > 0 && after === programs, `${programs} then, ${after} now`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
