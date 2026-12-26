// The courtyard's small life in the running game (`npm run dev` freshly started), one city a run. PASS / FAIL, or with
// OUT=<folder> pictures. env: PORT (47321), FACTION (stone), QUALITY (medium), TIME (goldenHour), PHONE=1 (held sideways) or up
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'stone'
const quality = env.PHONE ? 'low' : env.QUALITY || 'medium'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const page = await browser.newPage({ viewport: env.PHONE === 'up' ? { width: 390, height: 844 } : { width: 844, height: 390 }, hasTouch: !!env.PHONE, isMobile: !!env.PHONE })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /WebGLProgram|base ambient life/.test(m.text())) errors.push(m.text().slice(0, 600)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', reduceMotion: false }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  // (a tap: the game's sound begins)
  await page.mouse.click(3, 3)
  await page.evaluate(async ([f, q, t]) => {
    window.life = (await import('/src/features/base-ambient-life/register.ts')).default
    window.__bastions.openCity(f, { quality: q, time: t })
  }, [faction, quality, env.TIME || 'goldenHour'])
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  const run = (s, draw = false) => page.evaluate(([s, d]) => {
    window.__bastions.cityRun(s, d)
    const { calls, triangles, programs, view } = window.__bastions.cityInfo()
    return { ...window.life.yard?.info(), calls, triangles, programs, view }
  }, [s, draw])

  if (env.OUT) {
    await page.evaluate(() => window.__bastions.cityHold(true))
    const { brazier } = await run(3)
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.addStyleTag({ content: '.ebct-root > :not(canvas), .ebgd-root { visibility: hidden }' })
    const s = -Math.sign(brazier.x)
    const shot = async (name, from, to, wait) => {
      await page.evaluate(([a, b]) => window.__bastions.cityView(a, b), [from, to])
      await run(wait, true)
      await page.screenshot({ path: path.join(env.OUT, `${faction}-${name}.jpg`), type: 'jpeg', quality: 88 })
    }
    await shot('brazier', [brazier.x + s * 1.9, 1.5, brazier.z + 1.6], [brazier.x, 0.95, brazier.z], 1.12)
    await shot('corner', [brazier.x + s * 9, 2.6, brazier.z + 7], [brazier.x, 1, brazier.z - 2], 0.4)
    // somebody's footfall on the earth, from low down and beside it, a moment after it came down
    const foot = await page.evaluate(() => {
      const { pool } = window.life.yard.dust
      let last = null
      const kick = pool.kick
      pool.kick = (...a) => { last = { x: a[3], z: a[5], dx: a[6], dz: a[7] }; kick.apply(pool, a) }
      window.__bastions.cityWarp(0, 14, 0)
      for (let i = 0; i < 400 && !last; i++) window.__bastions.cityRun(0.05)
      pool.kick = kick
      return last
    })
    if (foot) await shot('dust', [foot.x + foot.dz * 1.9 + foot.dx, 0.6, foot.z - foot.dx * 1.9 + foot.dz], [foot.x, 0.3, foot.z], 0.15)
    else say('somebody treads on the earth', false)
    for (const k of ['a', 'b']) await shot(`banners-${k}`, [s * 30.5, 2.3, -8], [s * 37, 2.9, -4], 1.6)
    say('no errors', !errors.length, errors.slice(0, 4).join('\n'))
    await browser.close()
    process.exit(bad ? 1 : 0)
  }

  // the sound runs on the page's own time: a few seconds with the city going by itself
  await page.waitForFunction(() => window.life.hum?.phrases > 0, null, { polling: 200, timeout: 40000 }).catch(() => undefined)
  const level = await page.evaluate(async () => {
    const { hum } = window.life
    if (!hum) return null
    const { ctx, city } = hum.graph
    const taps = [hum.out, city].map((n) => { const a = ctx.createAnalyser(); a.fftSize = 8192; n.connect(a); return a })
    const d = new Float32Array(8192)
    const top = [0, 0]
    for (let i = 0; i < 25; i++) {
      await new Promise((r) => setTimeout(r, 100))
      taps.forEach((a, k) => { a.getFloatTimeDomainData(d); top[k] = Math.max(top[k], Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length)) })
    }
    return { hum: +top[0].toFixed(5), city: +top[1].toFixed(5), phrases: hum.phrases, state: ctx.state }
  })
  say('somebody hums, quieter than the rest of the city', !!level && level.hum > 0.0005 && level.hum < level.city * 0.8, JSON.stringify(level))
  await page.evaluate(() => window.__bastions.cityHold(true))

  const first = await run(1, true)
  say('the yard is alive', first.here && first.banners > 0 && !!first.brazier, JSON.stringify(first))
  const { brazier } = first
  const cost = await page.evaluate(([b]) => {
    const { yard } = window.life
    const extra = [yard.brazier.group, yard.dust?.pool.kicks.mesh].filter(Boolean)
    window.__bastions.cityView([b.x - Math.sign(b.x) * 6, 2.4, b.z - 6], [b.x, 0.8, b.z])
    const count = () => { window.__bastions.cityRun(0, true); const { calls, triangles } = window.__bastions.cityInfo(); return { calls, triangles } }
    const on = count()
    const was = extra.map((o) => o.visible)
    extra.forEach((o) => { o.visible = false })
    const off = count()
    extra.forEach((o, i) => { o.visible = was[i] })
    return { calls: on.calls - off.calls, triangles: on.triangles - off.triangles, of: off.calls }
  }, [brazier])
  say('few draw calls', cost.calls <= 4, JSON.stringify(cost))
  // who walks by raises dust near the player; the crowd's people too
  await page.evaluate(() => window.__bastions.cityWarp(0, 14, 0))
  const later = await run(25, true)
  say('townsfolk raise dust on the earth', later.steps > first.steps, `${first.steps} -> ${later.steps}`)
  say('the coals crackle', later.crackles > first.crackles, `${later.crackles}`)
  say('no shader is made while one walks', later.programs === first.programs, `${first.programs} -> ${later.programs}`)
  // nobody walks through it, and nobody was meant to stand there
  const near = await page.evaluate(([b]) => {
    const { world } = window.life.yard
    const solids = world.colliders().filter((c) => c !== window.life.yard.brazier.solid)
    let gap = Infinity
    for (const c of solids) {
      const pts = c.kind === 'box' ? [[c.minX, c.minZ], [c.maxX, c.minZ], [c.maxX, c.maxZ], [c.minX, c.maxZ]] : c.points
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; for (let k = 0; k <= 20; k++) gap = Math.min(gap, Math.hypot(p[0] + (q[0] - p[0]) * k / 20 - b.x, p[1] + (q[1] - p[1]) * k / 20 - b.z)) })
    }
    let people = Infinity
    for (let i = 0; i < 30; i++) { window.__bastions.cityRun(0.5); for (const p of world.people()) people = Math.min(people, Math.hypot(p.x - b.x, p.z - b.z)) }
    return { gap: +gap.toFixed(2), people: +people.toFixed(2) }
  }, [brazier])
  say('there is room to walk round the brazier', near.gap > 1.2 && near.people > 0.6, JSON.stringify(near))
  await page.evaluate(() => document.querySelector('.ebct-top [data-do="city"]').click())
  say('not in the Giant City', !(await run(0.5)).here)
  await page.evaluate(() => document.querySelector('.ebct-top [data-do="outpost"]').click())
  await page.evaluate(() => window.__bastions.cityDefend(true))
  say('nor while the walls are held', !(await run(0.2)).here)
  await page.evaluate(() => window.__bastions.closeCity())
  await page.waitForTimeout(300)
  say('gone with the city', await page.evaluate(() => window.life.yard === null))
  say('no errors', !errors.length, errors.slice(0, 4).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
