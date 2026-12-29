// How much of the picture one's own soldiers and their pennants hide in a base siege, in the built game (npm run build first).
// The squads follow the hero up the gate road; at each stop the picture is laid out in a grid of points.
//   node src/features/siege-clear-view/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), SIZE=844x390 (default) | 390x844,
//   SIDE=attacker | defender, OUT=<folder> for pictures, STOPS=<number> (8; at the last two
//   the hero is put 2.6 m before one of their soldiers, who then stands between them and the camera)
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { ROOT = 'dist', BEFORE, SIZE = '844x390', SIDE = 'attacker', OUT, STOPS = '8' } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (name, good, more = '') => {
  if (!good && !BEFORE) bad++
  console.log(`${BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL'}  ${SIDE} ${SIZE}: ${name}  ${more}`)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' || /switched off/.test(m.text())) && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 200)))
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low' }))
    // (three.js tells its developer tools of each scene that is made)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    /** Shares of the picture, and of the hero, behind one's own soldiers and any pennant: 0..1. */
    window.__hidden = (el, view) => {
      const { from, matrix, d, hero } = view
      const find = (name) => { for (const s of scenes) { const o = s.getObjectByName(name); if (o) return o } }
      const flat = (x, y, z) => {
        const m = matrix
        const w = m[3] * x + m[7] * y + m[11] * z + m[15]
        return w > 0.05 ? [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, w] : null
      }
      /** a box that faces the camera: left, right, bottom, top, how solid, how deep */
      const box = (x, y0, y1, z, half, k) => {
        const lo = flat(x, y0, z), hi = flat(x, y1, z)
        if (!lo || !hi) return null
        const wide = (half * Math.abs(hi[1] - lo[1])) / (y1 - y0) / view.aspect
        return [Math.min(lo[0], hi[0]) - wide, Math.max(lo[0], hi[0]) + wide, Math.min(lo[1], hi[1]), Math.max(lo[1], hi[1]), k, lo[2]]
      }
      const boxes = []
      let bodies = 0
      for (const s of scenes) s.traverse((o) => {
        if (!o.isInstancedMesh || !o.name.startsWith(`crowd-${el}-`) || !o.name.endsWith('-coat') || !o.count) return
        const at = o.instanceMatrix.array, fade = o.geometry.attributes.aFade.array
        for (let i = 0; i < o.count; i++) {
          const b = box(at[i * 16 + 12], at[i * 16 + 13], at[i * 16 + 13] + 1.8, at[i * 16 + 14], 0.3, 1 - fade[i])
          if (b && b[5] < d * 0.95) { boxes.push(b); bodies++ }
        }
      })
      const flags = find('squad-pennants')
      for (let i = 0; flags && i < flags.count; i++) {
        const at = flags.instanceMatrix.array.slice(i * 16, i * 16 + 16)
        const k = Math.hypot(at[0], at[1], at[2])
        const c = [at[12] + at[8] * -0.62, at[13], at[14] + at[10] * -0.62]
        if (k < 0.02) continue
        // (its cloth lies along the way its bearer looks: as wide as it is seen from here)
        const [vx, vz] = [from[0] - c[0], from[2] - c[2]]
        const turned = Math.abs(at[8] * vz - at[10] * vx) / k / Math.hypot(vx, vz)
        const b = box(c[0], c[1] + 2.35 * k, c[1] + 3 * k, c[2], Math.max(0.03, 0.6 * turned * k), 1)
        if (b && b[5] < d * 0.95) boxes.push(b)
      }
      const over = (x, y) => { let k = 0; for (const b of boxes) if (x > b[0] && x < b[1] && y > b[2] && y < b[3]) k = Math.max(k, b[4]); return k }
      let all = 0, n = 0
      for (let i = 0; i < 80; i++) for (let j = 0; j < 80; j++, n++) all += over((i + 0.5) / 40 - 1, (j + 0.5) / 40 - 1)
      const me = box(hero.x, hero.y, hero.y + 1.75, hero.z, 0.28, 1)
      let mine = 0
      if (me) for (let i = 0; i < 12; i++) for (let j = 0; j < 24; j++) mine += over(me[0] + ((me[1] - me[0]) * (i + 0.5)) / 12, me[2] + ((me[3] - me[2]) * (j + 0.5)) / 24)
      return { picture: all / n, hero: mine / 288, bodies }
    }
    /** The camera as it drew the last picture (it hangs in no scene, so it is taken as it is used). */
    window.__view = () => {
      const crowd = scenes.map((s) => s.getObjectByName('crowd')).find(Boolean)
      let scene = crowd
      while (scene.parent) scene = scene.parent
      return new Promise((done) => {
        const own = Object.getOwnPropertyDescriptor(scene, 'onAfterRender')
        const was = scene.onAfterRender
        scene.onAfterRender = function (r, s, camera, ...rest) {
          was.call(this, r, s, camera, ...rest)
          if (!camera.isPerspectiveCamera) return
          if (own) Object.defineProperty(scene, 'onAfterRender', own)
          else delete scene.onAfterRender
          const p = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse)
          const e = camera.matrixWorld.elements
          done({ matrix: p.elements.slice(), from: [e[12], e[13], e[14]], aspect: camera.aspect })
        }
      })
    }
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate((side) => void window.__bastions.startSiege(side, 'stone', 'flame', {}), SIDE)
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  const rows = []
  const took = []
  for (let i = 0; i < +STOPS; i++) {
    const from = Date.now()
    await page.evaluate(({ i, side, staged }) => {
      const b = window.__bastions
      const m = b.siegeMatch()
      if (side === 'attacker' && i % 2 === 0) m.command({ command: 'follow-hero' })
      b.setHealth(1)
      const p = b.snapshot().player
      // up the road, with a halt now and then, as somebody plays who waits for the others
      b.hold(i % 3 === 2 || side !== 'attacker' ? { yaw: p.yaw } : { forward: 0.75, yaw: 0 })
      b.filmLook(true)
      b.advanceSim(2.2)
      b.filmLook(false)
      b.hold({})
      if (!staged) return
      const man = m.figures().filter((f) => f.side === side && f.alive && f.key > 0)[i % 2 ? 1 : 0]
      b.warp(man.x + 0.15, man.z + 2.6 * (side === 'attacker' ? 1 : -1))
      b.hold({ yaw: side === 'attacker' ? 0 : Math.PI })
      b.filmLook(true)
      b.advanceSim(0.4)
      b.filmLook(false)
    }, { i, side: SIDE, staged: i >= +STOPS - 2 })
    const got = await page.evaluate(async () => {
      for (let k = 0; k < 6; k++) await new Promise((r) => requestAnimationFrame(r))
      const view = await window.__view()
      const p = window.__bastions.snapshot().player
      const h = window.__bastions.groundHere(p.x, p.z).h + (p.y ?? 0)
      const hero = { x: p.x, y: h, z: p.z }
      return window.__hidden('earth', { ...view, hero, d: Math.hypot(view.from[0] - p.x, view.from[1] - h - 1.3, view.from[2] - p.z) })
    })
    rows.push(got)
    took.push(Date.now() - from)
    if (OUT) await page.screenshot({ path: path.join(OUT, `${BEFORE ? 'before' : 'now'}-${SIDE}-${SIZE}-${i}.jpg`), type: 'jpeg', quality: 88 })
  }
  const mean = (k) => rows.reduce((n, r) => n + r[k], 0) / rows.length
  const most = (k) => Math.max(...rows.map((r) => r[k]))
  const pc = (x) => `${(x * 100).toFixed(1)}%`
  say('own soldiers and pennants nearer than the hero hide little of the picture', mean('picture') < 0.03 && most('picture') < 0.07, `mean ${pc(mean('picture'))}, most ${pc(most('picture'))}`)
  say('and little of the hero', most('hero') < 0.4, `mean ${pc(mean('hero'))}, most ${pc(most('hero'))}`)
  say('there was somebody to look past', rows.some((r) => r.bodies), rows.map((r) => r.bodies).join(' '))
  say('no errors', !errors.length, [...new Set(errors)].join(' | '))
  console.log(`      ${took.join(' ')} ms a stop (the software renderer's)`)
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
