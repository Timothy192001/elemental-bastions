// The plugin in the running game (`npm run dev` first), one city a run. PASS / FAIL: the tokens are on while the city is
// drawn and off between two draws; Shadows and Particles work live, in the city, its Defend and the match field;
// everything is back after leaving.
// env: PORT (47321), FACTION (tide), OUT=<folder> (no checks: pictures of each hour with and without the plugin)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const env = process.env
const faction = env.FACTION || 'tide'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', what, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  page.setDefaultTimeout(150000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async (f) => {
    const { features } = await import('/src/features/registry.ts')
    const plugin = (await import('/src/features/faction-atmosphere/register.ts')).default
    const { baseSettings } = await import('/src/bases/city-expansion/graphics-settings-menu/index.ts')
    const { LOAD_SHED } = await import('/src/game/frame-budget.ts')
    const b = window.__bastions
    window.fa = {
      set: (s) => baseSettings.set(s),
      shed: () => LOAD_SHED.share,
      // the registry's own mount, taken down and put up again
      off: () => features.cleanups.get(plugin)(),
      on: () => { features.cleanups.set(plugin, plugin.mount(features.ctx)); plugin.onModeChange(features.ctx, features.ctx.mode) },
      field: () => { let l; features.ctx.scene.traverse((o) => { if (o.isDirectionalLight) l = o }); return { strength: l.shadow.intensity, draws: l.shadow.autoUpdate } },
    }
    // the city's scene and renderer, by a mesh of its own: seen in the middle of a draw
    window.look = () => {
      const c = window.fa.city
      const g = {}
      c.scene.traverse((o) => { if (['city-motes', 'city-smoke'].includes(o.name)) g[o.name] = o.geometry.instanceCount })
      return { mid: c.mid, now: c.read(), map: c.renderer.shadowMap.enabled && c.renderer.shadowMap.autoUpdate, cards: g, programs: c.renderer.info.programs.length }
    }
    b.openCity(f, { quality: 'medium' })
  }, faction)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 200 })
  await page.evaluate(async () => {
    const b = window.__bastions
    b.cityHold(true)
    // three.js tells the city's own hooks of a draw: the plugin's first, these within it
    const { features } = await import('/src/features/registry.ts')
    const proto = Object.getPrototypeOf(features.ctx.scene)
    const was = proto.onAfterRender
    proto.onAfterRender = function (r, s, c) {
      if (r.domElement.closest('.ebct-root') && s.fog) {
        const air = s.children.find((o) => o.name === 'city-atmosphere')
        const sun = air.children.find((o) => o.name === 'city-sun')
        const hemi = air.children.find((o) => o.name === 'city-sky')
        const read = () => ({ sun: sun.intensity, hemi: hemi.intensity, fog: s.fog.color.getHexString(), exposure: r.toneMappingExposure, env: s.environmentIntensity, shadow: sun.shadow.intensity })
        window.fa.city = { scene: s, renderer: r, read, mid: read() }
      }
      return was.apply(this, arguments)
    }
    window.fa.release = () => { proto.onAfterRender = was }
    for (const e of document.querySelectorAll('.ebct-hint, .ebgd-root')) e.style.visibility = 'hidden'
  })
  const draw = async (seconds = 0.1) => {
    await page.evaluate((s) => window.__bastions.cityRun(s, true), seconds)
    return page.evaluate(() => window.look())
  }
  const shot = async (n) => {
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.evaluate(() => { window.__bastions.cityRun(0, true) })
    await page.screenshot({ path: path.join(env.OUT, `${faction}-${n}.jpg`), type: 'jpeg', quality: 88 })
  }
  await page.evaluate(() => { window.__bastions.cityWarp(0, 17, Math.PI) })

  if (env.OUT) {
    for (const time of ['goldenHour', 'night']) {
      await page.evaluate((t) => window.__bastions.cityTime(t), time)
      await draw(0.4)
      await shot(`${time}-with`)
      await page.evaluate(() => { window.fa.release(); window.fa.off() })
      await shot(`${time}-without`)
      await page.evaluate(() => window.fa.on())
      await page.waitForTimeout(100)
    }
    console.log(errors.join('\n'))
    await browser.close()
    return
  }
  const { FACTION_TOKENS } = await page.evaluate(async () => ({ FACTION_TOKENS: (await import('/src/art/faction-tokens.ts')).FACTION_TOKENS }))
  for (const [time, phase] of [['goldenHour', 'day'], ['night', 'night']]) {
    await page.evaluate((t) => window.__bastions.cityTime(t), time)
    const { mid, now } = await draw()
    const t = FACTION_TOKENS[faction][phase]
    say(`${time}: drawn with the tokens`, Math.abs(mid.sun - t.lighting.sun.intensity) < 1e-6 && Math.abs(mid.hemi - t.lighting.hemisphere.intensity) < 1e-6 && Math.abs(mid.exposure - t.lighting.exposure) < 1e-6 && `#${mid.fog}` === t.fog.color, JSON.stringify(mid))
    // (by day some factions' own light is the token's to the digit)
    if (phase === 'night') say(`${time}: and the city's own again after`, now.exposure !== mid.exposure || now.sun !== mid.sun, JSON.stringify(now))
  }
  await page.evaluate(() => window.__bastions.cityTime('midday'))
  let l = await draw()
  say('midday is the city\'s own', JSON.stringify(l.mid) === JSON.stringify(l.now))

  const full = l
  say('shadows are on', l.map && l.mid.shadow > 0)
  // on the drawer itself, as a player does
  const press = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel)
  await press('.ebcs-open')
  await press('.ebcs-drawer [data-station="settings"]')
  await page.waitForSelector('.ebgq-root [data-key="shadows"]', { state: 'attached' })
  await press('.ebgq-root [data-key="shadows"]')
  await press('.ebgq-root [data-pick="particles"][data-value="few"]')
  await press('.ebgq-root .ebgq-done')
  l = await draw()
  say('Shadows off: no map drawn, no shadow seen, no shader made', !l.map && l.mid.shadow === 0 && l.programs === full.programs, `programs ${full.programs} -> ${l.programs}`)
  say('Particles few: fewer cards', l.cards['city-motes'] < full.cards['city-motes'] * 0.4 && l.cards['city-smoke'] < full.cards['city-smoke'] * 0.4, JSON.stringify([full.cards, l.cards]))
  say('and fewer in every pool of the game', Math.abs(await page.evaluate(() => window.fa.shed()) - 0.35) < 1e-6)
  say('the match field\'s sun draws none either', await page.evaluate(() => { const f = window.fa.field(); return f.strength === 0 && !f.draws }))
  await page.evaluate(() => window.__bastions.cityDefend(true))
  l = await draw()
  say('Defend keeps to them', !l.map && l.mid.shadow === 0 && !!(await page.evaluate(() => window.__bastions.cityInfo().defense)))
  await page.evaluate(() => window.fa.set({ shadows: true, particles: 'full' }))
  l = await draw()
  say('both back on in Defend', l.map && l.mid.shadow > 0 && l.cards['city-motes'] === full.cards['city-motes'])
  await page.evaluate(() => { window.fa.release(); window.__bastions.closeCity() })
  await page.waitForTimeout(400)
  say('nothing left behind after leaving', await page.evaluate(async () => {
    const { features } = await import('/src/features/registry.ts')
    const proto = Object.getPrototypeOf(features.ctx.scene)
    const f = window.fa.field()
    return !Object.hasOwn(proto, 'onBeforeRender') && !Object.hasOwn(proto, 'onAfterRender') && f.strength === 1 && f.draws && window.fa.shed() === 1
  }))
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 6).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
