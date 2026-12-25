// The skin in the running game (`npm run dev`, started after the last edit): PASS / FAIL, and pictures with and without it.
// env: PORT (47321), PART=city / match, FACTION (stone), MODE (duel), TIMES (midday,night), OUT=<folder>, VIEWS (face,side,hand), PHONE=1, QUALITY (low)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const faction = env.FACTION || 'stone'
const element = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }[faction]
const phone = !!env.PHONE
let bad = 0
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${faction}: ${what}`, more) }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: phone ? { width: 844, height: 390 } : { width: 720, height: 560 }, serviceWorkers: 'block', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await ctx.newPage()
  page.setDefaultTimeout(200000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || (/THREE\.WebGL(Program|Renderer)|skin could not/.test(m.text()) && !/KHR_parallel/.test(m.text()))) errors.push(m.text().slice(0, 700)) })
  await page.addInitScript(([f, q]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q, reduceMotion: true }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction: f, resources: { gold: 250, essence: 50 } }))
  }, [faction, env.QUALITY || 'low'])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden, null, { polling: 200 })
  await page.evaluate(async () => {
    window.skin = (await import('/src/features/hero-skin-shading/register.ts')).default
    window.registry = (await import('/src/features/registry.ts')).features
    window.bodies = () => { const w = window.skin.wearers; return w ? [...w.heroes.values(), w.fighter?.body].filter(Boolean) : [] }
    // (the match's fixed camera counts heights from the ground)
    window.heightAt = (await import('/src/game/terrain.ts')).heightAt
    // the same picture with the layer silent
    window.strength = (v) => { for (const b of window.bodies()) for (const l of b.layers.values()) l.strength.value = v }
    window.frames = (n) => new Promise((go) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : go()); f() })
    // where head and hand are, and which way the head looks
    window.spots = () => {
      const [{ root, skins }] = window.bodies()
      root.updateMatrixWorld(true)
      const o = {}
      skins[0].skeleton.bones.forEach((b) => { if (/^(Head|hand_l|middle_01_l|index_01_l|pinky_01_l)$/.test(b.name)) { const e = b.matrixWorld.elements; o[b.name] = { at: [e[12], e[13], e[14]], z: [e[8], e[9], e[10]] } } })
      return o
    }
  })
  const save = async (n, silent = true) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    const take = (more) => page.screenshot({ path: `${env.OUT}/${faction}-${n}${phone ? '-phone' : ''}${more}.png` })
    await page.evaluate(() => { for (const e of document.querySelectorAll('.ebct-root > :not(canvas), #hud, #touch, #ebf-pause')) e.style.opacity = 0 })
    await take('')
    if (!silent) return
    await page.evaluate(() => window.strength(0))
    await draw()
    await take('-before')
    await page.evaluate(() => window.strength(1))
  }
  let draw = async () => {}
  /** a camera `far` metres before the face, turned `side` radians round it; or over the hand */
  const look = (what, far, side) => page.evaluate(([what, far, side]) => {
    const s = window.spots()
    if (what === 'hand') {
      const [a, m, i, p] = [s.hand_l, s.middle_01_l, s.index_01_l, s.pinky_01_l].map((x) => x.at)
      const u = m.map((v, k) => v - a[k]); const w = i.map((v, k) => v - p[k])
      const n = [-(u[1] * w[2] - u[2] * w[1]), -(u[2] * w[0] - u[0] * w[2]), -(u[0] * w[1] - u[1] * w[0])]
      const l = Math.hypot(...n)
      return [m.map((v, k) => v + (n[k] / l) * far + (k === 1 ? 0.05 : 0)), m]
    }
    const { at, z } = s.Head
    const a = Math.atan2(z[0], z[2]) + side
    const mid = [at[0] + Math.sin(a - side) * 0.05, at[1] + 0.03, at[2] + Math.cos(a - side) * 0.05]
    return [[mid[0] + Math.sin(a) * far, mid[1] + 0.02, mid[2] + Math.cos(a) * far], mid]
  }, [what, far, side])
  const info = () => page.evaluate(() => window.skin.wearers.info())
  const views = [['face', 'face', 0.4, 0.35], ['side', 'face', 0.42, 1], ['hand', 'hand', 0.32, 0]].filter(([n]) => !env.VIEWS || env.VIEWS.includes(n))

  if (env.PART !== 'match') {
    const times = (env.TIMES || 'midday,night').split(',')
    await page.evaluate(([t, q]) => window.__bastions.openCity(undefined, { quality: q, time: t }), [times[0], env.QUALITY || 'low'])
    await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); return i && (i.ready || i.failed) }, null, { polling: 100 })
    await page.evaluate(() => { window.__bastions.cityHold(true); window.__bastions.cityRun(0.6) })
    const i = await info()
    say('the hero of the city is shaded', i.heroes === 1 && i.layers === 1 && i.shapes >= 1, JSON.stringify(i))
    let view = null
    draw = () => page.evaluate((v) => { window.__bastions.cityView(...v); window.__bastions.cityRun(0.001, true) }, view)
    for (const time of times) {
      await page.evaluate((t) => { window.__bastions.cityTime(t); window.__bastions.cityRun(6) }, time)
      for (const [name, what, far, side] of env.OUT ? views : []) {
        view = await look(what, far, side)
        await draw()
        await save(`city-${time}-${name}`)
      }
    }
    await page.evaluate(() => { window.__bastions.cityView(null); window.__bastions.closeCity() })
    const o = await info()
    say('nobody is once the city is closed', o.heroes === 0 && o.layers === 0, JSON.stringify(o))
  }

  if (env.PART !== 'city') {
    const mode = env.MODE || 'duel'
    await page.evaluate(([e, m]) => { void window.__bastions.startMode(e, { mode: m, ...(m === 'duel' ? { map: 'ruined-plain' } : {}), duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } }) }, [element, mode])
    await page.waitForFunction(() => { const i = window.__bastions.loadInfo(); return !i.up && !i.hold }, null, { polling: 200 })
    await page.evaluate(() => window.__bastions.skipIntro())
    const i = await info()
    say('the fighter is shaded before the screen lifts', i.match && i.layers >= 1, JSON.stringify(i))
    const programs = () => page.evaluate(() => window.__bastions.programList())
    const was = await programs()
    await page.evaluate(async () => { window.__bastions.advanceSim(1); await window.frames(3) })
    const fresh = (await programs()).filter((p) => !was.includes(p))
    say('no skin is compiled in the fight', was.some((p) => p.includes('skin-shading')) && !fresh.some((p) => p.includes('skin')), `${was.length} programs, new: ${fresh.join(' ')}`)
    await page.evaluate(() => { window.__bastions.stillFoes(60); window.__bastions.pause(true) })
        for (const [name, what, far, side] of env.OUT ? views : []) {
      // (a fighter breathes and sways under the pause: aimed anew for each picture)
      draw = async () => {
        const at = await look(what, far, side)
        await page.evaluate(async ([f, t]) => { const g = ([x, y, z]) => [x, y - window.heightAt(x, z), z]; window.__bastions.pinCamera(g(f), g(t)); await window.frames(1) }, at)
      }
      await draw()
      await save(`${mode}-${name}`)
    }
    // switched off in the middle of a match: every shape and material as it was
    const left = await page.evaluate(async () => {
      const [b] = window.bodies()
      const { root } = b
      const w = window.skin.wearers
      const { registry } = window
      registry.cleanups.get(window.skin)()
      const out = []
      root.traverse((o) => { if (o.isMesh && /skin$/.test(o.material.name)) out.push([!!o.geometry.attributes.aSkinTone, o.material.customProgramCacheKey().includes('hero-skin-shading')]) })
      await window.frames(3)
      return { out, info: w.info(), off: window.skin.wearers === null }
    })
    say('taken away whole in a running match', left.off && left.out.length > 0 && left.out.every(([a, k]) => !a && !k) && left.info.layers === 0 && left.info.shapes === 0, JSON.stringify(left))
  }
  say('no errors', !errors.length, [...new Set(errors)].slice(0, 4).join('\n'))
  await browser.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
