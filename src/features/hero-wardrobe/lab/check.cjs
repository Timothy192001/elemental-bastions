// The saved outfit on the hero of the walkable city and of its raid, in the running game (`npm run dev` first). PASS / FAIL.
// env: PORT (47321), FACTION (stone), PHONE=1 (844x390 touch), OUT=<folder> (pictures), TIME (goldenHour)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'stone'
const phone = !!env.PHONE
const KEY = 'elemental-bases-wardrobe-v1'
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: phone ? { width: 844, height: 390 } : { width: 960, height: 600 }, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || (/THREE\.WebGL(Program|Renderer)|outfit|mantle/.test(m.text()) && !/KHR_parallel/.test(m.text()))) errors.push(m.text().slice(0, 500)) })
  await page.addInitScript((f) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, faction)
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  /** Saves the faction's nth preset, or a mix of its own. */
  const save = (what) => page.evaluate(async ([f, w]) => {
    const m = await import('/src/bases/city-expansion/hero-outfit-wardrobe/index.ts')
    m.saveOutfit(f, typeof w === 'number' ? m.PRESETS[f][w].outfit : { ...m.PLAIN_OUTFIT, ...w })
    return m.loadOutfit(f)
  }, [faction, what])
  await page.evaluate(async () => { window.hw = (await import('/src/features/hero-wardrobe/register.ts')).default })
  const run = (s, draw = false) => page.evaluate(([s, d]) => window.__bastions.cityRun(s, d), [s, draw])
  const worn = () => page.evaluate(() => {
    const w = window.hw.wearer
    const on = []
    w.hero?.root.traverse((o) => { if (/^wardrobe_/.test(o.name)) on.push(o.name) })
    return { ...w.info(), on }
  })
  /** Until the mantle's pieces are on (`some`), or off. */
  const mantled = (some) => page.waitForFunction((s) => {
    let n = 0
    window.hw.wearer.hero?.root.traverse((o) => { if (/^wardrobe_(?!crest)/.test(o.name)) n++ })
    return n > 0 === s
  }, some, { polling: 50 })
  /** The city stands still, as it does while the Wardrobe is open; then it goes on. */
  const pause = async () => { await page.waitForTimeout(700); await run(0.05) }
  const shot = async (n, far = 2.6, side = 1, up = 1.35) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.evaluate(([far, side, up]) => {
      const p = window.hw.wearer.hero.root
      const a = p.rotation.y + (side > 0 ? 0.45 : Math.PI + 0.3)
      const { x, y, z } = p.position
      window.__bastions.cityView([x + Math.sin(a) * far, y + up, z + Math.cos(a) * far], [x, y + (far < 1.5 ? 1.55 : 0.95), z])
    }, [far, side, up])
    await run(0.03, true)
    await page.screenshot({ path: `${env.OUT}/${faction}-${n}.jpg`, type: 'jpeg', quality: 86 })
    await page.evaluate(() => window.__bastions.cityView(null))
  }
  /** Bones, stance, boots, height and face with the outfit on, and in the same moment without it. */
  const compare = () => page.evaluate(() => {
    const w = window.hw.wearer
    const { hero } = w
    const look = () => {
      const bones = []
      const face = {}
      hero.root.traverse((o) => {
        if (o.isBone) bones.push(o.name, ...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray())
        const m = o.material
        if (o.isMesh && /skin|eye|hair|brow|lash/i.test(m?.name ?? '')) face[m.name] = [m.uuid, m.version, m.color.getHex(), m.roughness, m.normalScale?.x, o.geometry.uuid, o.visible]
      })
      return { bones: JSON.stringify(bones), posture: window.__bastions.cityPosture(), face: JSON.stringify(face), faces: Object.keys(face), at: hero.root.position.toArray().concat(hero.root.scale.toArray()).join() }
    }
    const on = look()
    w.undress()
    const off = look()
    return { bones: on.bones === off.bones, at: on.at === off.at, posture: JSON.stringify(on.posture) === JSON.stringify(off.posture), face: on.face === off.face, faces: on.faces, was: on.posture }
  })
  const kept = async (where) => {
    const c = await compare()
    say(`${where}: every bone, the stance, the size and the boots are the same with and without it`, c.bones && c.at && c.posture, JSON.stringify(c.was))
    say(`${where}: so are skin, eyes and hair`, c.face && c.faces.length > 1, c.faces.join())
    return c.was
  }

  // ---- saved before the walk: worn as the gates open
  const first = await save(3)
  await page.evaluate(() => document.querySelector('[data-act="modes"]').click())
  await page.evaluate((t) => window.__bastions.openCity(undefined, { quality: 'low', time: t }), env.TIME || 'goldenHour')
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 100 })
  await page.evaluate(() => window.__bastions.cityHold(true))
  await run(0.1)
  await mantled(first.mantle !== 'none')
  let w = await worn()
  say('the saved outfit is on', JSON.stringify(w.outfit) === JSON.stringify(first) && w.on.length > 1 && w.on.includes('wardrobe_crest'), JSON.stringify(w.on))
  await run(0.8)
  await shot('walk')
  await shot('walk-back', 2.8, -1)
  await shot('face', 0.85, 1, 1.62)
  const stood = await kept('the walk')
  say('upright, with both boots on the ground', Math.abs(stood.lean) < 8 && Math.abs(stood.side) < 5 && stood.sole.every((s) => Math.abs(s) < 0.03))

  // ---- saved in the Wardrobe during the walk
  const second = await save(1)
  await pause()
  await mantled(second.mantle !== 'none')
  w = await worn()
  say('another one, saved meanwhile, is put on', JSON.stringify(w.outfit) === JSON.stringify(second))
  await shot('changed')

  // ---- the raid
  const third = await save({ fabric: 'slate', metal: 'silver', sash: 'ember', mantle: 'captain', crest: 'back' })
  await page.evaluate(() => window.__bastions.cityDefend(true))
  await run(0.1)
  await pause()
  await mantled(true)
  await run(1)
  w = await worn()
  say('worn on the walls', !!(await page.evaluate(() => window.__bastions.cityRaid())) && JSON.stringify(w.outfit) === JSON.stringify(third), JSON.stringify(w.on))
  await shot('raid')
  await kept('the raid')
  await pause()
  await page.evaluate(() => window.__bastions.cityDefend(false))

  // ---- as tailored again, and nothing left behind
  await save({})
  await pause()
  w = await worn()
  say('back to the robe as tailored', w.outfit.fabric === 'own' && !w.on.length, JSON.stringify(w.on))
  await page.evaluate(() => window.__bastions.closeCity())
  w = await worn()
  say('nobody is dressed once the city is closed', !w.dressed && w.outfit === null)
  say('the save is only read', await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).version === 1, KEY))
  say('no errors', !errors.length, [...new Set(errors)].join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
