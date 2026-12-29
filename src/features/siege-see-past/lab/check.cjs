// How much of the hero is hidden behind what stands on a siege's field, in the built game (npm run build first). The hero is put
// behind each kind of thing that rolls, the camera follows as it does in play, and lines are drawn from it to 60 points of the body.
//   node --experimental-strip-types src/features/siege-see-past/lab/check.cjs
// env: ROOT=<folder> (dist; with BEFORE=1 a build without the feature, which only prints), SIZE=844x390 (default) | 390x844,
//   SIDE=defender (default) | attacker, EL / FOE=stone | tide | flame | gale, QUALITY=low | medium, OUT=<folder> for pictures
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { ROOT = 'dist', BEFORE, SIZE = '844x390', SIDE = 'defender', EL = 'tide', FOE = 'gale', QUALITY = 'low', OUT } = process.env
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
  const { PAST, leftOut } = await import('../rules.ts')
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (m.type() === 'error' || /switched off/.test(m.text())) && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 200)))
  await page.addInitScript(({ quality, el, P, cut }) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ faction: el }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    // (three.js tells its developer tools of each scene that is made)
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) scenes.push(e.detail) })
    const PAST = P
    const smooth = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u) }
    const leftOut = (0, eval)(`(PAST, smooth) => (${cut})`)(PAST, smooth)
    const NAMES = ['siege-engines', 'medic-tents', 'supply-wagons', 'field-works']
    window.__find = (name) => { for (const s of scenes) { const o = s.getObjectByName(name); if (o) return o } }
    /** Where the line from a to b meets the triangles of a mesh: every place, as shares of the way. */
    const hits = (o, m, a, b, out) => {
      const p = o.geometry.attributes.position, ix = o.geometry.index
      const inv = m.clone().invert().elements
      const at = (v) => [inv[0] * v[0] + inv[4] * v[1] + inv[8] * v[2] + inv[12], inv[1] * v[0] + inv[5] * v[1] + inv[9] * v[2] + inv[13], inv[2] * v[0] + inv[6] * v[1] + inv[10] * v[2] + inv[14]]
      const A = at(a), B = at(b), d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]
      const n = ix ? ix.count : p.count
      for (let i = 0; i < n; i += 3) {
        const [i0, i1, i2] = ix ? [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)] : [i, i + 1, i + 2]
        const x0 = p.getX(i0), y0 = p.getY(i0), z0 = p.getZ(i0)
        const ux = p.getX(i1) - x0, uy = p.getY(i1) - y0, uz = p.getZ(i1) - z0
        const vx = p.getX(i2) - x0, vy = p.getY(i2) - y0, vz = p.getZ(i2) - z0
        const px = d[1] * vz - d[2] * vy, py = d[2] * vx - d[0] * vz, pz = d[0] * vy - d[1] * vx
        const det = ux * px + uy * py + uz * pz
        if (Math.abs(det) < 1e-9) continue
        const tx = A[0] - x0, ty = A[1] - y0, tz = A[2] - z0
        const u = (tx * px + ty * py + tz * pz) / det
        if (u < 0 || u > 1) continue
        const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux
        const v = (d[0] * qx + d[1] * qy + d[2] * qz) / det
        if (v < 0 || u + v > 1) continue
        const t = (vx * qx + vy * qy + vz * qz) / det
        if (t > 0 && t < 0.99) out.push(t)
      }
    }
    window.__hidden = (from, hero) => {
      const chest = [hero.x, hero.y + 1.3, hero.z]
      const way = Math.hypot(chest[0] - from[0], chest[2] - from[2])
      const [sx, sz] = [(chest[2] - from[2]) / way, -(chest[0] - from[0]) / way]
      let sum = 0, bare = 0, n = 0
      const things = []
      for (const name of NAMES) window.__find(name)?.traverse((o) => {
        if (!o.isMesh || !o.visible || o.material.transparent) return
        const seen = /see-past/.test(o.material.customProgramCacheKey?.() ?? '')
        if (!o.isInstancedMesh) return void things.push([o, o.matrixWorld, seen])
        for (let i = 0; i < o.count; i++) {
          const m = o.matrixWorld.clone().identity()
          m.fromArray(o.instanceMatrix.array, i * 16)
          if (Math.hypot(m.elements[12] - hero.x, m.elements[14] - hero.z) < 12) things.push([o, m.premultiply(o.matrixWorld), seen])
        }
      })
      for (let i = 0; i < 5; i++) for (let j = 0; j < 12; j++, n++) {
        const s = (i - 2) * 0.12
        const to = [hero.x + sx * s, hero.y + 0.12 + j * 0.145, hero.z + sz * s]
        let left = 1, whole = 1
        for (const [o, m, seen] of things) {
          const out = []
          hits(o, m, from, to, out)
          for (const t of out) {
            whole = 0
            const [x, y, z] = [0, 1, 2].map((k) => from[k] + (to[k] - from[k]) * t)
            // (what two leave out is left out at the same points of the picture)
            left = Math.min(left, seen ? leftOut(...from, ...chest, x, y, z) : 0)
          }
        }
        sum += 1 - left
        bare += 1 - whole
      }
      return { hidden: sum / n, behind: bare / n }
    }
    /** The camera as it drew the last picture (it hangs in no scene). */
    window.__from = () => {
      let scene = window.__find('crowd')
      while (scene.parent) scene = scene.parent
      return new Promise((done) => {
        const own = Object.getOwnPropertyDescriptor(scene, 'onAfterRender')
        const was = scene.onAfterRender
        scene.onAfterRender = function (r, s, camera, ...rest) {
          was.call(this, r, s, camera, ...rest)
          if (!camera.isPerspectiveCamera) return
          if (own) Object.defineProperty(scene, 'onAfterRender', own)
          else delete scene.onAfterRender
          done([12, 13, 14].map((i) => camera.matrixWorld.elements[i]))
        }
      })
    }
  }, { quality: QUALITY, el: EL, P: PAST, cut: leftOut.toString() })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(([a, b, c]) => void window.__bastions.startSiege(a, b, c), [SIDE, EL, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => {
    window.__bastions.siegeSkip()
    return document.body.dataset.state === 'play'
  }, null, { polling: 200 })
  const frames = (n) => page.evaluate((k) => new Promise((d) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : d()); f() }), n)
  await frames(2)
  const programs = () => page.evaluate(() => window.__bastions.programList().length)
  const made = await programs()
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  const run = (s) => page.evaluate((k) => { const b = window.__bastions; b.setHealth(1); b.filmLook(true); b.advanceSim(k); b.filmLook(false) }, s)
  const rows = []
  // Engines on their wheels and wagons: nobody's way is barred by those, so the camera does not keep out of them either. (Of what
  // stands still, as a tent, it does: `wallReach` in src/game/camera.ts.)
  await run(6)
  for (const [what, name, mesh, back] of [['ram', 'siege-engines', 'ram-carriage', 3.2], ['trebuchet', 'siege-engines', 'trebuchet-frame', 3], ['wagon', 'supply-wagons', 'supply-bed', 2.2]]) {
    let at = null
    for (let i = 0; i < 8 && !at; i++) {
      at = await page.evaluate(({ name, mesh }) => {
        const o = window.__find(name)?.getObjectByName(mesh)
        return o?.count ? [12, 14].map((i) => o.instanceMatrix.array[i]) : null
      }, { name, mesh })
      if (!at) { await run(4); await frames(2) }
    }
    if (!at) { console.log(`      no ${what} on the field`); continue }
    const got = await page.evaluate(async ({ at, ahead }) => {
      const b = window.__bastions
      b.freezeSim(false)
      b.setHealth(1)
      b.warp(at[0], at[1] + ahead)
      b.hold({ yaw: ahead > 0 ? 0 : Math.PI })
      b.filmLook(true)
      b.playOut(0.6, 1 / 30)
      b.filmLook(false)
      b.freezeSim(true)
      for (let k = 0; k < 3; k++) await new Promise((r) => requestAnimationFrame(r))
      const from = await window.__from()
      const p = b.snapshot().player
      return { ...window.__hidden(from, { x: p.x, y: b.groundHere(p.x, p.z).h + (p.y ?? 0), z: p.z }), far: Math.hypot(from[0] - p.x, from[2] - p.z) }
    }, { at, ahead: SIDE === 'attacker' ? back : -back })
    rows.push(got)
    say(`the hero behind a ${what}`, got.hidden < 0.25, `${Math.round(got.behind * 100)}% of the body behind it, ${Math.round(got.hidden * 100)}% hidden (camera ${got.far.toFixed(1)} m off)`)
    if (OUT) await page.screenshot({ path: path.join(OUT, `${BEFORE ? 'before' : 'now'}-${SIDE}-${SIZE}-${what}.jpg`), type: 'jpeg', quality: 88 })
  }
  say('something stood before the hero', rows.some((r) => r.behind > 0.3))
  say('no more shaders made in the fight than without it', true, `${(await programs()) - made} new since it began (compare with BEFORE=1)`)
  say('no errors', !errors.length, [...new Set(errors)].join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.log('FAIL', e.message.slice(0, 600)); process.exit(1) })
