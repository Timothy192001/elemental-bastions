// Can the hero be seen while a siege champion is fought, and can they walk into it? In the built game (npm run build first): PASS /
// FAIL, about a minute, most of it the game loading; run two or three factions at once.
//   FOE=stone OWN=gale node src/features/siege-champion-body/lab/check.cjs
// env: SIDE=attacker|defender, SIZE=844x390, QUALITY=medium, OUT=<folder> for pictures, ROOT=dist (BEFORE=1: a build without the
//   feature; it only prints)
// The champion's own posed triangles are laid out in a small grid as the camera sees them, and the hero's figure is held against it.
const { chromium } = require('playwright')
const { transformSync } = require('esbuild')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const { SIDE = 'attacker', OWN = 'gale', FOE = 'stone', SIZE = '844x390', QUALITY = 'medium', OUT, ROOT = 'dist', BEFORE } = process.env
const [width, height] = SIZE.split('x').map(Number)
const root = path.resolve(__dirname, '../../../..', ROOT)
const rules = transformSync(fs.readFileSync(path.join(__dirname, '../rules.ts'), 'utf8'), { loader: 'ts' }).code
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]))
  if (f.endsWith('/')) f += 'index.html'
  if (!f.startsWith(root) || !fs.existsSync(f)) return void r.writeHead(404).end()
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' })
  fs.createReadStream(f).pipe(r)
})
let bad = 0
const say = (what, good, more = '') => {
  if (!good && !BEFORE) bad++
  console.log(BEFORE ? 'WAS ' : good ? 'PASS' : 'FAIL', `${SIDE} ${OWN} against ${FOE}, ${SIZE}: ${what}  ${more}`)
}

/** In the page. */
function tools() {
  const b = window.__bastions
  const boss = () => {
    for (const s of window.__scenes) {
      let r = null
      s.traverse((o) => { if (/^siege-boss-(stone|tide|flame|gale)$/.test(o.name) && o.visible) r = o })
      if (r) return r
    }
    return null
  }
  let cam = null
  let top = window.__scenes.map((s) => s.getObjectByName('crowd')).find(Boolean)
  while (top.parent) top = top.parent
  const own = top.onAfterRender
  top.onAfterRender = function (r, s, c, ...rest) {
    own.call(this, r, s, c, ...rest)
    if (c.isPerspectiveCamera) cam = c
  }
  b.frameCost(1, false)
  top.onAfterRender = own
  const [W, H] = [160, 80]
  /** shares of the hero's figure that are behind the champion: as it stands, and with what the rule leaves out */
  const hidden = () => {
    const o = boss()
    if (!o) return null
    cam.updateMatrixWorld()
    o.updateMatrixWorld(true)
    const P = cam.projectionMatrix.clone().multiply(cam.matrixWorld.clone().invert()).elements
    const c = cam.matrixWorld.elements
    const p = b.snapshot().player
    const g = b.groundHere(p.x, p.z).h + (p.y || 0)
    const flat = (x, y, z) => {
      const w = P[3] * x + P[7] * y + P[11] * z + P[15]
      return w > 0.1 ? [((P[0] * x + P[4] * y + P[8] * z + P[12]) / w + 1) / 2 * W, (1 - (P[1] * x + P[5] * y + P[9] * z + P[13]) / w) / 2 * H, w, x, y, z] : null
    }
    const chest = flat(p.x, g + 1.3, p.z)
    const [foot, head] = [flat(p.x, g + 0.05, p.z), flat(p.x, g + 1.8, p.z)]
    if (!chest || !foot || !head) return null
    const solid = new Float32Array(W * H)
    const kept = new Float32Array(W * H)
    const at = o.position.clone()
    o.traverse((m) => {
      if (!m.isSkinnedMesh || !m.visible) return
      const n = m.geometry.attributes.position.count
      const v = Array.from({ length: n }, (_, i) => {
        m.getVertexPosition(i, at)
        at.applyMatrix4(m.matrixWorld)
        return flat(at.x, at.y, at.z)
      })
      const ix = m.geometry.index
      for (let i = 0; i < (ix ? ix.count : n); i += 3) {
        const [q, d, e] = [0, 1, 2].map((k) => v[ix ? ix.getX(i + k) : i + k])
        if (!q || !d || !e) continue
        const area = (d[0] - q[0]) * (e[1] - q[1]) - (e[0] - q[0]) * (d[1] - q[1])
        if (Math.abs(area) < 1e-6) continue
        for (let y = Math.max(0, Math.floor(Math.min(q[1], d[1], e[1]))); y <= Math.min(H - 1, Math.max(q[1], d[1], e[1])); y++) {
          for (let x = Math.max(0, Math.floor(Math.min(q[0], d[0], e[0]))); x <= Math.min(W - 1, Math.max(q[0], d[0], e[0])); x++) {
            const [px, py] = [x + 0.5 - q[0], y + 0.5 - q[1]]
            const u = (px * (e[1] - q[1]) - (e[0] - q[0]) * py) / area
            const s = ((d[0] - q[0]) * py - px * (d[1] - q[1])) / area
            if (u < 0 || s < 0 || u + s > 1) continue
            const mix = (k) => q[k] * (1 - u - s) + d[k] * u + e[k] * s
            if (mix(2) >= chest[2]) continue
            const j = y * W + x
            solid[j] = 1
            // (every layer leaves out the same spots of the page: what is kept is what the most solid one keeps)
            kept[j] = Math.max(kept[j], 1 - window.__leftOut(mix(3), mix(4), mix(5), c[12], c[13], c[14], p.x, g + 1.3, p.z))
          }
        }
      }
    })
    const half = Math.abs(foot[1] - head[1]) * 0.15 * (W / H) / cam.aspect
    let [n, all, now] = [0, 0, 0]
    for (let y = Math.max(0, Math.floor(head[1])); y <= Math.min(H - 1, foot[1]); y++) {
      for (let x = Math.max(0, Math.floor(foot[0] - half)); x <= Math.min(W - 1, foot[0] + half); x++) {
        n++
        all += solid[y * W + x]
        now += kept[y * W + x]
      }
    }
    return n ? [all / n, now / n] : null
  }
  const to = () => {
    const [p, o] = [b.snapshot().player, boss()]
    return o ? [Math.atan2(o.position.x - p.x, o.position.z - p.z), Math.hypot(o.position.x - p.x, o.position.z - p.z)] : null
  }
  // m from its middle, half way in from its surface (the radius of `bossConfig.ts` in a siege champion's size, and half a hero)
  const deep = { stone: 1.29, tide: 0.86, flame: 0.92, gale: 0.71 }[boss()?.name.slice(11)] * 0.85
  let away = 0
  let [inside, longest] = [0, 0]
  /** Five seconds at its feet, three on the way past it, looking where one goes; half a second at a time. */
  const fight = (from, n) => {
    const rows = []
    for (let i = 0; i < n; i++) {
      const t = (from + i) / 2
      const w = to()
      if (!w) break
      b.setHealth(1)
      if (t % 8 < 5) {
        b.hold({ forward: w[1] > 1 ? 1 : 0, yaw: w[0] })
        away = w[0] + Math.PI * 0.8
      } else b.hold({ forward: 1, yaw: away })
      for (let k = 0; k < 10; k++) {
        b.playOut(0.05 - 1e-5, 0.05)
        inside = (to()?.[1] ?? 9) < deep ? inside + 0.05 : 0
        longest = Math.max(longest, inside)
      }
      const h = hidden()
      if (h) rows.push([longest, ...h])
    }
    return rows
  }
  window.__t = { boss, to, hidden, fight }
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // (a small picture while nobody looks: the software renderer is slow)
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(100000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/siege-champion-body/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 300)))
  await page.addInitScript(([own, quality]) => {
    // (three.js tells its developer tools of each scene that is made)
    window.__scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.isScene) window.__scenes.push(e.detail) })
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
  }, [OWN, QUALITY])
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  await B(() => window.__bastions.filmLook(true))
  const programs = () => B(() => window.__bastions.programList().map((p) => JSON.stringify(p)).filter((p) => /eb-siege-boss\|/.test(p)))
  const made = await programs()
  await page.setViewportSize({ width, height })
  await page.addScriptTag({ type: 'module', content: `${rules}\nwindow.__leftOut = leftOut` })
    // the wall is let fall, and the champion waits inside
  await B((attacker) => {
    const b = window.__bastions
    const m = b.siegeMatch()
    const p = m.walls.parts.find((q) => q.id === 'war-gate')
    p.hp = 0.01
    p.burnLeft = 5
    for (let i = 0; i < 24 && !m.inner; i++) b.advanceSim(0.5)
    b.warp(0, attacker ? -36 : 0)
    b.advanceSim(3)
  }, SIDE === 'attacker')
  await B(tools)
  say('the champion is there', await B(() => !!window.__t.boss()))

  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  const look = async (name, turn, seconds) => {
    if (!OUT) return
    await B(([turn, seconds]) => {
      const [b, t] = [window.__bastions, window.__t]
      b.setHealth(1)
      for (let i = 0; i < 40; i++) {
        const w = t.to()
        if (!w || w[1] < 2) break
        b.hold({ forward: 1, yaw: w[0] })
        b.playOut(0.1, 1 / 30)
      }
      const w = t.to()
      if (w) b.hold({ forward: 1, yaw: w[0] + turn })
      b.playOut(seconds, 1 / 30)
      b.frameCost(1, false)
    }, [turn, seconds])
    await page.screenshot({ path: path.join(OUT, `${BEFORE ? 'before' : 'now'}-${FOE}-${SIZE}-${name}.jpg`), type: 'jpeg', quality: 88 })
  }
  await look('leaving', Math.PI, 0.35)
  await look('round', Math.PI * 0.75, 0.3)
  const rows = []
  for (let i = 0; i < 64; i += 8) rows.push(...await B((i) => window.__t.fight(i, 8), i))
  const col = (k) => rows.map((r) => r[k])
  const pc = (x) => `${(x * 100).toFixed(1)}%`
  const mean = (l) => l.reduce((n, x) => n + x, 0) / l.length
  const seen = col(BEFORE ? 1 : 2)
  say('half a minute of the fight', rows.length > 40, `${rows.length} moments, the champion before the hero in ${col(1).filter((x) => x > 0.05).length}`)
  say('the hero is seen', mean(seen) < 0.05 && seen.filter((x) => x > 0.5).length <= 1, `hidden ${pc(mean(seen))} on average (${pc(mean(col(1)))} if it were solid), more than half in ${seen.filter((x) => x > 0.5).length} moments (${col(1).filter((x) => x > 0.5).length})`)
  // (Gale's leaps, and may land on them)
  say('and is not left standing inside it', Math.max(...col(0)) < 0.35, `${Math.max(...col(0)).toFixed(2)} s at the longest`)
  const now = await programs()
  say('all its shaders were there before the fight', made.length >= 4 && now.every((p) => made.includes(p) && /eb-champion-glass/.test(p)), `${now.length}`)
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join(' | '))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error('FAIL', e.message.slice(0, 600)); process.exit(1) })
