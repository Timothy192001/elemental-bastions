// How much of the hero shows through fire, smoke and dust, in the built game (`npm run build` first): PASS / FAIL, some two minutes
// a siege, most of it the way to the wall; run two at once. A moment stands still and is drawn with the feature and without, each with
// and without the hero: what the hero still changes in the picture, against what they change with no cards at all, is the share that shows.
// env: SIDE=attacker|defender, OWN=stone, FOE=flame, SIZE=844x390, FROM=36 (seconds to fight first), N=12 (moments), EVERY=1.5 (s),
// OUT=<folder> (pictures of the worst three, before and after), ROOT=dist, MOVE=splitstone (the hero's own move), WHO=1 (which meshes hide them)
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const { SIDE = 'attacker', OWN = 'stone', FOE = 'flame', SIZE = '844x390', FROM = '36', N = '12', EVERY = '1.5', OUT, ROOT = 'dist', MOVE = 'splitstone', WHO } = process.env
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
const ok = (what, good, more = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', `${Math.round((Date.now() - t0) / 1000)}s`, what, more) }

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 211, height: 98 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => (/hero-through-fire/.test(m.text()) || (m.type() === 'error' && !/Failed to load resource/.test(m.text()))) && errors.push(m.text().slice(0, 400)))
  await page.addInitScript((own) => {
    // three.js tells its developer tools of every scene and renderer that is made
    window.__made = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => window.__made.push(e.detail))
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: own, resources: { gold: 250, essence: 50 } }))
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium' }))
  }, OWN)
  const B = (f, a) => page.evaluate(f, a)
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await B(([s, a, b]) => void window.__bastions.startSiege(s, a, b), [SIDE, OWN, FOE])
  await page.waitForFunction(() => window.__bastions.siegeInfo() && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.waitForFunction(() => { window.__bastions.siegeSkip(); return document.body.dataset.state === 'play' }, null, { polling: 200 })
  const programs = async () => (await B(() => window.__bastions.programList())).map((p) => JSON.stringify(p)).filter((p) => /eb-plume|eb-earth-dust/.test(p))
  const was = await programs()
  await B((side) => {
    const b = window.__bastions
    b.filmLook(true)
    const m = b.siegeMatch()
    if (side === 'attacker') m.command({ command: 'attack-wall' })
    /** The hero goes with the fight, never falls, strikes who is near and uses one move. */
    window.fight = (seconds, move) => {
      for (let t = 0; t < seconds; t += 0.5) {
        const h = m.hero
        if (h && !m.result) {
          let q = null, d = 1e9
          for (const x of m.heroTargets(m.o.player)) { const k = Math.hypot(x.x - h.x, x.z - h.z); if (k < d) { d = k; q = x } }
          const gate = -43, at = m.opening
          let to = q
          if (side === 'attacker') {
            if (m.stage === 'inner' && at && h.z < gate + 5) to = Math.abs(h.x - at.x) > 1.5 ? { x: at.x, z: gate - 5 } : { x: at.x, z: gate + 8 }
            else if (m.stage === 'outer' && d > 8) to = m.ground.field.lanes.center.line.find((p) => p.z > h.z + 3) ?? q
          }
          b.hold({ forward: to && (to !== q || (d > q.r + 1.2 && (d < 24 || side === 'attacker'))) ? 1 : 0, yaw: to ? Math.atan2(to.x - h.x, to.z - h.z) : 0, attack: d < 4 })
          if (d < 14 && t % 2 < 0.5) b.trial2Press(move)
        }
        b.setHealth(1)
        b.advanceSim(0.5)
      }
    }
    const scene = window.__made.find((s) => s.isScene && s.getObjectByName('siege'))
    // the game's own renderer and camera: whoever draws the field next
    for (const r of window.__made.filter((x) => x.render && x.getContext)) {
      const own = r.render
      r.render = function (sc, cam) {
        if (sc === scene && cam.isPerspectiveCamera) Object.assign(window.lab, { renderer: r, camera: cam, own, target: r.getRenderTarget() })
        return own.apply(this, arguments)
      }
    }
    const key = (o) => (o.material && !Array.isArray(o.material) ? String(o.material.customProgramCacheKey?.() ?? '') : '')
    const cards = [], others = []
    scene.traverse((o) => {
      if (/^eb-(plume|earth-dust)/.test(key(o))) cards.push(o)
      else if (o.isMesh && o.material.transparent && o.material.depthWrite === false) others.push(o)
    })
    window.lab = {
      scene, cards, others,
      sight: (on) => { for (const c of cards) if (c.material.uniforms.uSight) c.material.uniforms.uSight.value = on ? 1 : 0 },
      name: (o) => { let p = o; while (p && !p.name) p = p.parent; return `${p?.name ?? ''}/${key(o).replace(/\s+/g, ' ').slice(0, 24)}` },
      show: (list, on) => { for (const o of list) o.layers.mask = on ? 1 : 0 },
      hero: () => {
        const p = b.snapshot().player
        const out = []
        for (const c of scene.children) {
          if (Math.hypot(c.position.x - p.x, c.position.z - p.z) > 0.7) continue
          let skin = false
          c.traverse((o) => { if (o.isSkinnedMesh) skin = true })
          if (skin) c.traverse((o) => { if (o.isMesh && o.layers.mask) out.push(o) })
        }
        return out
      },
    }
  }, SIDE)
  ok('both pools of cards make way', await B(() => window.lab.cards.length === 2 && window.lab.cards.every((c) => c.material.uniforms.uSight)), String(await B(() => window.lab.cards.length)))
  await B(([s, move]) => window.fight(s, move), [+FROM, MOVE])
  await page.setViewportSize({ width, height })
  await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important}' })
  const made = (await programs()).filter((p) => !was.includes(p))
  ok('no shader of the cards is made in the fight', was.length >= 1 && !made.length, `${was.length} before; ${made.join(' ').slice(0, 200)}`)
  const shot = async () => { await B(() => window.__bastions.frameCost(1, false)); return page.screenshot({ type: 'png' }) }
  await B(() => {
    const { lab } = window
    // straight from the renderer into the game's own target (its shaders are made for that), so that nothing moves between two
    // pictures and no bloom spreads one thing over another; light is pressed into 0..255 as a screen would
    const light = Float32Array.from({ length: 65536 }, (_, h) => {
      const e = (h >> 10) & 31, m = h & 1023
      const v = h >> 15 || e === 31 ? 0 : e ? 2 ** (e - 15) * (1 + m / 1024) : (m / 1024) * 2 ** -14
      return 255 * Math.sqrt(v / (1 + v))
    })
    lab.draw = () => {
      const { renderer: r, camera, own, scene, target } = lab
      const was = r.getRenderTarget(), auto = r.shadowMap.autoUpdate
      r.shadowMap.autoUpdate = false
      r.setRenderTarget(target)
      r.clear()
      own.call(r, scene, camera)
      const raw = new Uint16Array(target.width * target.height * 4)
      r.readRenderTargetPixels(target, 0, 0, target.width, target.height, raw)
      r.setRenderTarget(was)
      r.shadowMap.autoUpdate = auto
      return Float32Array.from(raw, (h) => light[h])
    }
    lab.pair = (hero) => {
      const a = lab.draw()
      lab.show(hero, false)
      const b = lab.draw()
      lab.show(hero, true)
      return [a, b]
    }
    /** The share of the hero that shows in each pair, by the pixels they have in the bare one. */
    lab.shares = ([bare, none], pairs) => {
      const diff = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
      const out = pairs.map(() => 0)
      let all = 0, n = 0
      for (let i = 0; i < bare.length; i += 4) {
        const d = diff(bare, none, i)
        if (d < 40) continue
        n++
        all += d
        pairs.forEach(([a, b], k) => (out[k] += Math.min(d, diff(a, b, i))))
      }
      return { n: n / (bare.length / 4), shares: out.map((v) => v / Math.max(1, all)) }
    }
    lab.moment = (who) => {
      const hero = lab.hero()
      lab.show(lab.cards, false)
      const bare = lab.pair(hero)
      lab.show(lab.cards, true)
      lab.sight(false)
      const before = lab.pair(hero)
      lab.sight(true)
      const now = lab.pair(hero)
      const out = { ...lab.shares(bare, [before, now]), others: [] }
      if (who) {
        lab.show(lab.cards, false)
        lab.show(lab.others, false)
        const clear = lab.pair(hero)
        for (const o of lab.others) {
          if (!o.visible || o.geometry.instanceCount === 0 || o.count === 0) continue
          lab.show([o], true)
          const [s] = lab.shares(clear, [lab.pair(hero)]).shares
          lab.show([o], false)
          if (s < 0.9) out.others.push(`${lab.name(o)} ${Math.round(s * 100)}%`)
        }
        lab.show(lab.others, true)
        lab.show(lab.cards, true)
      }
      return out
    }
  })
  const rows = []
  for (let i = 0; i < +N; i++) {
    await B(([s, move]) => { window.fight(s, move); window.__bastions.camStep(120); window.__bastions.playOut(0.06, 0.03); window.__bastions.frameCost(1, false) }, [+EVERY, MOVE])
    const { n, shares, others } = await B((who) => window.lab.moment(who), !!WHO)
    const row = { i, n, before: shares[0], now: shares[1], pics: [] }
    console.log(`     ${i}: hero on ${(n * 100).toFixed(1)}% of the page, before ${(row.before * 100).toFixed(0)}%, now ${(row.now * 100).toFixed(0)}%  ${others.join(', ')}`)
    // (nobody to be seen: behind a wall)
    if (n < 0.002) continue
    rows.push(row)
    if (OUT && row.before < 0.7) {
      await B(() => window.lab.sight(false))
      row.pics.push(await shot())
      await B(() => window.lab.sight(true))
      row.pics.push(await shot())
    }
  }
  const mean = (k) => rows.reduce((a, r) => a + r[k], 0) / rows.length
  const least = (k) => Math.min(...rows.map((r) => r[k]))
  console.log(`     hero that shows, mean: ${(mean('before') * 100).toFixed(0)}% -> ${(mean('now') * 100).toFixed(0)}%; at the worst moment ${(least('before') * 100).toFixed(0)}% -> ${(least('now') * 100).toFixed(0)}%; moments with less than half: ${rows.filter((r) => r.before < 0.5).length} -> ${rows.filter((r) => r.now < 0.5).length} of ${rows.length}`)
  ok('never harder to see than before', rows.every((r) => r.now > r.before - 0.03))
  // (what else is in the way, soldiers say, is in the way of both pictures: only the cards count)
  ok('at least half of the hero shows at every moment', rows.length > 0 && least('now') > 0.5)
  if (OUT) {
    fs.mkdirSync(OUT, { recursive: true })
    for (const r of [...rows].sort((a, b) => a.before - b.before).slice(0, 3)) r.pics.forEach((p, k) => fs.writeFileSync(path.join(OUT, `${SIDE}-${OWN}-${FOE}-${r.i}-${k ? 'now' : 'before'}.png`), p))
  }
  ok('no errors', !errors.length, [...new Set(errors)].join(' | ').slice(0, 800))
  await browser.close()
  server.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
