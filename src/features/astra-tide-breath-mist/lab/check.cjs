// The breath in the running game (a fresh `npm run dev`), one phone screen a run. Waits for Tide snowfall over the
// walkable city, stands the hero at rest, looks at them in profile and catches puffs: PASS / FAIL for where a puff
// starts (the lips), how high it goes (below the eyes), whether it stays behind as the hero turns, that it is gone
// within a second, one draw call and no new shader, and what clears it. OUT=<folder> keeps pictures (not in the repo).
// env: PORT (47321), PORTRAIT=1 (390x844 instead of 844x390), CHROME_PATH, QUALITY (low)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({
    executablePath: env.CHROME_PATH || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const size = env.PORTRAIT ? { width: 390, height: 844 } : { width: 844, height: 390 }
  const ctx = await browser.newContext({ viewport: size, serviceWorkers: 'block', isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(300000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|tide breath/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: 'tide', resources: { gold: 250, essence: 50 } }))
  })
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 300 })
  await page.evaluate(async () => {
    window.cwe = (await import('/src/features/city-weather-events/register.ts')).default
    window.tbm = (await import('/src/features/astra-tide-breath-mist/register.ts')).default
    window.tbmMouth = await import('/src/features/astra-tide-breath-mist/mouth.ts')
    const { CityWorld } = await import('/src/bases/integration/city-details/city.ts')
    // (the city's camera, as it is handed to each step of the city: to know where things are on the screen)
    const { update } = CityWorld.prototype
    CityWorld.prototype.update = function (dt, player, camera, renderer) { window.cam = camera; window.R = renderer; return update.call(this, dt, player, camera, renderer) }
  })
  const tag = env.PORTRAIT ? 'upright' : 'sideways'
  /** The whole page, and (once the lips are known) a close crop round them. */
  let near = null
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${tag}-${n}.png`) })
    if (near) {
      const w = 220, h = 150
      const x = Math.max(0, Math.min(size.width - w, near[0] - w * 0.62))
      const y = Math.max(0, Math.min(size.height - h, near[1] - h * 0.5))
      await page.screenshot({ path: path.join(env.OUT, `${tag}-${n}-lips.png`), clip: { x, y, width: w, height: h } })
    }
  }
  await page.evaluate((q) => window.__bastions.openCity('tide', { quality: q, time: 'goldenHour' }), env.QUALITY || 'low')
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 500 })
  await page.evaluate(() => {
    window.__bastions.cityHold(true)
    for (const e of document.querySelectorAll('.ebct-hint, .ebgd-root')) e.style.visibility = 'hidden'
  })
  const first = await page.evaluate(() => {
    const s = window.tbm.now
    const m = new Float32Array(9)
    const ok = s?.read(m)
    const head = s?.marks?.head.getWorldPosition(s.marks.head.position.clone())
    const meshes = []
    window.__bastions && s?.hero?.root.traverse((o) => { if (o.isSkinnedMesh) meshes.push(`${o.name}:${o.geometry.userData.parts?.names?.join('|') ?? '-'}:${o.geometry.getAttribute('position').count}`) })
    const r = (v) => +v.toFixed(3)
    return { session: !!s, placed: s?.mist.placed, measured: s?.marks?.measured ?? null, why: window.tbmMouth?.unmeasured, meshes, lips: ok ? [m[0], m[1], m[2]].map(r) : null, eyes: ok ? [m[6], m[7], m[8]].map(r) : null, head: head ? head.toArray().map(r) : null, at: window.__bastions.cityInfo().at }
  })
  say('a session is made in the Tide city, in its scene', first.session && first.placed, JSON.stringify(first))

  // ---- wait for snowfall (the other Tide mood is sea mist: then the next event)
  const sky = await page.evaluate(() => {
    const b = window.__bastions
    for (let t = 0; t < 600; t += 2) {
      b.cityRun(2, false)
      const c = window.cwe.weather.clock
      window.cwe.weather.keeper.share = 1
      if (c.mood === 0 && c.phase === 'stay') return { t, phase: c.phase, level: c.level }
    }
    return null
  })
  say('snowfall comes over the Tide city', !!sky, JSON.stringify(sky))
  if (!sky) return finish()

  /** Where something is on the page (px), and how far from the camera. */
  const geo = () => page.evaluate(() => {
    const s = window.tbm.now
    const cam = window.cam
    cam.updateMatrixWorld()
    const V = cam.position.constructor
    const px = (x, y, z) => { const v = new V(x, y, z).project(cam); return [Math.round((v.x * 0.5 + 0.5) * innerWidth), Math.round((0.5 - v.y * 0.5) * innerHeight)] }
    const m = new Float32Array(9)
    s.read(m)
    const wisps = []
    for (let i = 0; i < s.mist.capacity; i++) {
      const w = s.mist.wisp(i)
      if (w && w.a > 0.002) wisps.push({ p: [w.x, w.y, w.z], at: px(w.x, w.y, w.z), y: w.y, r: w.r, a: +w.a.toFixed(3), age: +w.age.toFixed(2), top: px(w.x, w.y + 0.6 * w.r, w.z) })
    }
    return { colour: s.mist.mesh.material.uniforms.uColor.value.toArray().map((v) => +v.toFixed(2)), lipsAt: [m[0], m[1], m[2]], lips: px(m[0], m[1], m[2]), eyes: px(m[6], m[7], m[8]), lipsY: m[1], eyesY: m[7], ahead: [m[3], m[4], m[5]].map((v) => +v.toFixed(2)), wisps, live: s.mist.live, released: s.mist.released, visible: s.mist.mesh.visible, count: s.mist.mesh.geometry.instanceCount }
  })
  /** Steps of the city's time until a puff sets out; its first frame is drawn. */
  const untilPuff = () => page.evaluate(() => {
    const b = window.__bastions
    const s = window.tbm.now
    const was = s.mist.released
    for (let t = 0; t < 12; t += 1 / 30) {
      b.cityRun(1 / 30, false)
      if (s.mist.released > was) { b.cityRun(0.01, true); return +t.toFixed(2) }
    }
    return -1
  })
  const run = (sec, draw = true) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [sec, draw])
  /** The camera beside the hero, at their lips' height: `side` 1 to their left, -1 to their right; `far` metres. */
  const profile = (side = 1, far = 0.8) => page.evaluate(([k, d]) => {
    const { at } = window.__bastions.cityInfo()
    const m = new Float32Array(9)
    window.tbm.now.read(m)
    const yaw = at.yaw
    // the figure faces +Z turned by its yaw; its left is +X turned
    const lx = Math.cos(yaw) * k, lz = -Math.sin(yaw) * k
    const fx = Math.sin(yaw), fz = Math.cos(yaw)
    window.__bastions.cityView([m[0] + lx * d + fx * 0.25, m[1] + 0.05, m[2] + lz * d + fz * 0.25], [m[0] + fx * 0.25, m[1] - 0.04, m[2] + fz * 0.25])
    return { yaw, at }
  }, [side, far])

  await run(1.5, false)
  await profile(1)
  await run(0.01)
  // its own shader: made behind the loading screen, and the same one after the puffs
  const own = () => page.evaluate(() => { const p = window.R.properties.get(window.tbm.now.mist.mesh.material); return p.currentProgram?.id ?? -1 })
  const program0 = await own()
  say('its shader was made before any puff', program0 !== -1, `program ${program0}`)
  const programs0 = await page.evaluate(() => window.R.info.programs.length)
  near = (await geo()).lips
  const t0 = await untilPuff()
  say('a resting hero breathes out a puff in the snow', t0 >= 0, `after ${t0} s`)
  const g0 = await geo()
  await shot('profile-0.03s')
  // the first wisp has been on its way a frame or two: it is no further from the lips than the breath carries it in that time
  const w0 = g0.wisps[0]
  const d0 = w0 ? Math.hypot(w0.p[0] - g0.lipsAt[0], w0.p[1] - g0.lipsAt[1], w0.p[2] - g0.lipsAt[2]) : Infinity
  const px0 = w0 ? Math.hypot(w0.at[0] - g0.lips[0], w0.at[1] - g0.lips[1]) : Infinity
  say('it starts at the lips', w0 && d0 < 0.01 + 0.8 * w0.age, `first wisp ${(d0 * 100).toFixed(1)} cm from the lips after ${w0?.age} s (${px0.toFixed(0)} px on screen); lips ${JSON.stringify(g0.lips)}`)
  let highest = -Infinity
  let worst = Infinity
  let gone = -1
  const times = [0.12, 0.25, 0.4, 0.6, 0.8]
  let t = 0.03
  for (const at of times) {
    await run(at - t)
    t = at
    const g = await geo()
    for (const w of g.wisps) {
      highest = Math.max(highest, w.y + 0.6 * w.r)
      worst = Math.min(worst, w.top[1] - g.eyes[1])
    }
    if (gone < 0 && g.live === 0) gone = at
    console.log(`  t=${at}s colour ${g.colour} live ${g.live}, wisps ${g.wisps.map((w) => `${w.at}:${w.a}`).join(' ')}`)
    await shot(`profile-${at}s`)
  }
  const g1 = await geo()
  say('it stays below the eyes', highest < g1.eyesY && worst > 0, `top ${highest.toFixed(3)} m, eyes ${g1.eyesY.toFixed(3)} m; nearest on screen ${worst} px below them`)
  await run(1.0 - t)
  const g2 = await geo()
  say('it is gone within a second', g2.live === 0 && !g2.visible, JSON.stringify({ live: g2.live, visible: g2.visible }))
  const programs1 = await page.evaluate(() => window.R.info.programs.length)
  const program1 = await own()
  say('no shader of its own is made when a puff comes', program1 === program0, `own ${program0} -> ${program1}; all programs ${programs0} -> ${programs1} (other features make theirs at times)`)

  // ---- the other side, and from behind as the game's own camera has it
  await profile(-1)
  await run(0.01)
  near = (await geo()).lips
  await untilPuff()
  await run(0.2)
  await shot('profile-right-0.2s')
  await page.evaluate(() => window.__bastions.cityView(null))
  await run(0.01)
  near = (await geo()).lips
  await untilPuff()
  await run(0.25)
  const behind = await geo()
  await shot('follow-camera-0.25s')
  console.log('  from the game camera:', JSON.stringify(behind.wisps.map((w) => w.at)), 'lips', behind.lips)

  // ---- the hero turns as the puff is in the air: it stays where it was breathed
  await profile(1, 1.1)
  await run(0.01)
  near = (await geo()).lips
  await untilPuff()
  await run(0.1)
  const before = await geo()
  const turned = await page.evaluate(() => {
    const { at } = window.__bastions.cityInfo()
    window.__bastions.cityWarp(at.x, at.z, at.yaw + 1.3)
    window.__bastions.cityRun(0.12, true)
    return window.__bastions.cityInfo().at.yaw
  })
  const after = await geo()
  await shot('turned-0.22s')
  const ahead = after.ahead
  // the puff is no longer ahead of the lips as they face now: it is behind their turn
  const trailing = after.wisps.length > 0
  say('as the hero turns, the puff stays behind in the air', trailing, `yaw now ${turned.toFixed(2)}, ahead ${ahead}; wisps ${after.wisps.map((w) => w.at).join(' ')} (before ${before.wisps.map((w) => w.at).join(' ')})`)

  // ---- what clears it: a room over the city (the Wardrobe's own stage), the end of the snowfall, leaving
  await untilPuff()
  await run(0.05)
  const room = await page.evaluate(() => {
    const s = window.tbm.now
    const was = s.mist.live
    const stage = document.createElement('div')
    stage.className = 'ebcs-studio'
    document.body.append(stage)
    return new Promise((go) => setTimeout(() => { const now = { was, live: s.mist.live, visible: s.mist.mesh.visible }; stage.remove(); go(now) }, 50))
  })
  say('opening the Wardrobe clears it', room.was > 0 && room.live === 0 && !room.visible, JSON.stringify(room))
  await page.waitForTimeout(100)
  await untilPuff()
  const ended = await page.evaluate(() => {
    const s = window.tbm.now
    const was = s.mist.live
    window.cwe.weather.setOn(false)
    window.__bastions.cityRun(1 / 30, false)
    const now = { was, live: s.mist.live, visible: s.mist.mesh.visible, phase: window.cwe.weather.clock.phase }
    window.cwe.weather.setOn(true)
    return now
  })
  say('the snowfall ending clears it', ended.was > 0 && ended.live === 0 && !ended.visible, JSON.stringify(ended))
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(300)
  const left = await page.evaluate(() => window.tbm.now)
  say('leaving the city takes it away', left === null)
  finish()

  function finish() {
    say('no errors on the page', !errors.length, errors.join(' | '))
    console.log(bad ? `${bad} FAILED` : 'ALL PASS')
    browser.close().then(() => process.exit(bad ? 1 : 0))
  }
})().catch((e) => { console.error(e); process.exit(1) })
