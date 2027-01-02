// The cloth's second motion in the running game (`npx vite --port $PORT --strictPort` first): in a match and in the
// walkable city the player's coat, hem, sash and hair answer a sprint, a stop and a cast, and it is all gone again on
// a change of mode. PASS / FAIL, numbers, and pictures of the same frame with the layer and without it.
// env: PORT (47321), PART (match,city), EL (fire), QUALITY (medium), OUT=<folder> (pictures)
const { chromium } = require('playwright')
const fs = require('fs')
const env = process.env
const el = env.EL || 'fire'
const foe = el === 'water' ? 'fire' : 'water'
const quality = env.QUALITY || 'medium'
const faction = { earth: 'stone', water: 'tide', fire: 'flame', air: 'gale' }[el]
const FILE = '/src/features/astra-cloth-robe-secondary-motion/register.ts'
const MOVE = { fire: 'fire-ball', water: 'water-jet', earth: 'slab-shot', air: 'air-push' }[el]
let bad = 0

async function open(browser, name) {
  const say = (what, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', `${name}: ${what}`, more) }
  const page = await (await browser.newContext({ viewport: { width: 760, height: 560 }, serviceWorkers: 'block' })).newPage()
  page.setDefaultTimeout(300000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' || /switched off/.test(m.text())) errors.push(m.text().slice(0, 400)) })
  await page.addInitScript(([faction, quality]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality }))
    localStorage.setItem('elemental-bases-save-v1', JSON.stringify({ version: 1, faction, resources: { gold: 250, essence: 50 } }))
    window.observed = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', (e) => window.observed.push(e.detail))
  }, [faction, quality])
  await page.goto(`http://127.0.0.1:${env.PORT || 47321}/`)
  await page.waitForFunction(() => window.__bastions && document.getElementById('boot').hidden && !window.__bastions.loadInfo().up, null, { polling: 200 })
  await page.evaluate(async (f) => {
    window.sway = (await import(f)).default
    // one track of a run: every tick the springs, the pieces' turns and whether it casts
    window.track = (step, ticks, each) => {
      const rows = []
      const out = []
      for (let i = 0; i < ticks; i++) {
        each(i)
        const d = window.mine()
        if (!d) { rows.push(null); continue }
        d.offsets(out)
        const row = { speed: d.state.speed, drag: d.state.drag, casting: d.state.casting }
        for (const o of out) row[o.name] = o.off * 57.2958
        rows.push(row)
      }
      return rows
    }
  }, FILE)
  const shot = async (n) => {
    if (!env.OUT) return
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: `${env.OUT}/${name}-${el}-${n}.png` })
  }
  return { page, say, shot, errors }
}

/** What a track says: the most each kind of piece turned over ticks [a, b), degrees. */
const most = (rows, a, b, re) => {
  let m = 0
  for (const r of rows.slice(a, b)) if (r) for (const k of Object.keys(r)) if (re.test(k)) m = Math.max(m, r[k])
  return +m.toFixed(2)
}
const range = (rows, a, b, k) => {
  const v = rows.slice(a, b).filter(Boolean).map((r) => r[k])
  return +(Math.max(...v) - Math.min(...v)).toFixed(2)
}

async function match(browser) {
  const { page, say, shot, errors } = await open(browser, 'match')
  await page.evaluate(([el, foe]) => window.__bastions.startMode(el, {
    mode: 'duel', map: 'ruined-plain', teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai',
    weather: 'clear', army: 'standard', duel: { foe, rounds: 3, standoff: false, dojo: 'stand' },
  }), [el, foe])
  await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.state) && !window.__bastions.loadInfo().up, null, { polling: 200 })
  const rep = await page.evaluate((MOVE) => {
    const h = window.__bastions
    h.skipIntro()
    h.freezeSim(true)
    h.advanceSim(3)
    h.stillFoes(600, true)
    h.filmLook(true)
    // (a duel's moves wait for "Hajime!"; running does not)
    for (let i = 0; i < 900 && h.duelInfo().phase !== 'fight'; i++) h.playOut(1 / 30, 1 / 30)
    h.warp(6, -10)
    h.warpFoe(30, 30)
    window.phase = h.duelInfo().phase
    window.mine = () => {
      for (const d of window.sway.sway.drapes.values()) {
        const p = h.snapshot().player
        const e = d.root.parent.matrixWorld.elements
        if (Math.abs(e[12] - p.x) < 0.05 && Math.abs(e[14] - p.z) < 0.05) return d
      }
      return null
    }
    const step = 1 / 60
    const tick = (o) => { window.sway.update(null, step); h.hold(o); h.playOut(step, step) }
    const rows = window.track(step, 600, (i) => {
      // 0-1 s stand, 1-3.5 s sprint, 3.5-6 s stopped, a cast at 6.5 s, then stand to 10 s
      if (i === 390) h.trial2Force('me', MOVE, true)
      tick(i >= 60 && i < 210 ? { yaw: 0, forward: 1, sprint: true } : { yaw: 0 })
    })
    const d = window.mine()
    return { rows, pieces: d ? d.pieces.map((p) => p.bone.name) : [], most: window.sway.sway.most, size: window.sway.sway.drapes.size, phase: window.phase }
  }, MOVE)
  console.log('duel phase', rep.phase)
  const r = rep.rows
  say('the player has it', rep.pieces.length >= 8, `${rep.pieces.length} pieces: ${rep.pieces.join(' ')}; ${rep.size} of at most ${rep.most} bodies`)
  const run = { hem: most(r, 120, 210, /^hem_/), skirt: most(r, 120, 210, /^skirt_/), sash: most(r, 120, 210, /sash/), hair: most(r, 120, 210, /hair|hood/), stride: range(r, 120, 210, 'hem_back_l') }
  const stand = most(r, 30, 60, /^(hem|skirt)_/)
  const stop = { past: +Math.min(...r.slice(210, 300).filter(Boolean).map((x) => x.drag)).toFixed(2), settled: most(r, 360, 390, /^(hem|skirt)_/) }
  const cast = { seen: r.slice(390, 480).some((x) => x && x.casting), hem: most(r, 390, 480, /^hem_/), after: most(r, 570, 600, /^(hem|skirt)_/) }
  console.log(JSON.stringify({ stand, run, stop, cast }))
  // (a fighter's ready stance bounces on its knees: the hem opens and closes a degree or so with it)
  say('nearly still while standing', stand < 2.5, `${stand} deg`)
  say('a sprint trails the hem and swings it with the stride', run.hem > 4 && run.stride > 1, JSON.stringify(run))
  say('the stop swings it past the body and it settles', stop.past < -0.3 && stop.settled < 1.5, JSON.stringify(stop))
  say('a cast throws it open and it settles again', cast.seen && cast.hem > 2 && cast.after < 1.5, JSON.stringify(cast))

  // pictures: the same frame with the layer and without it, from the side
  const pair = async (n, plan) => {
    await page.evaluate(({ plan }) => {
      const h = window.__bastions
      const step = 1 / 60
      for (let i = 0; i < plan.ticks; i++) {
        if (plan.press && i === 0) h.trial2Force('me', plan.press, true)
        window.sway.update(null, step)
        h.hold(plan.hold)
        h.playOut(step, step)
      }
      const { camera } = h.debug()
      const p = h.snapshot().player
      camera.position.set(p.x + 3.1, 1.25, p.z + 0.2)
      camera.lookAt(p.x, 0.85, p.z)
      camera.updateMatrixWorld()
    }, { plan })
    const draw = (on) => page.evaluate((on) => {
      const h = window.__bastions
      const d = window.mine()
      const kept = d ? d.pieces.map((p) => p.bone.quaternion.clone()) : []
      if (d && !on) d.pieces.forEach((p) => p.bone.quaternion.copy(p.given))
      d?.root.updateMatrixWorld(true)
      h.debug().post.render()
      if (d && !on) d.pieces.forEach((p, i) => p.bone.quaternion.copy(kept[i]))
    }, on)
    await draw(false)
    await shot(`${n}-off`)
    await draw(true)
    await shot(`${n}-on`)
  }
  await pair('sprint', { ticks: 100, hold: { yaw: 0, forward: 1, sprint: true } })
  await pair('stop', { ticks: 14, hold: { yaw: 0 } })
  await pair('cast', { ticks: 70, hold: { yaw: 0 } })
  await pair('cast-throw', { ticks: 12, hold: { yaw: 0 }, press: MOVE })

  const ms = await page.evaluate(() => {
    const d = window.mine()
    const o = { dt: 1 / 60, element: 'fire', casting: false, holding: false, blow: -1, serial: -1, calm: false, fine: true }
    const t = performance.now()
    for (let i = 0; i < 2000; i++) { d.lift(); d.step(o) }
    return (performance.now() - t) / 2000
  })
  say('cheap', ms < 0.1, `${ms.toFixed(4)} ms a body a frame here (software renderer box)`)
  const gone = await page.evaluate(() => { window.sway.onModeChange(); return window.sway.sway.drapes.size })
  say('given back on a change of mode', gone === 0)
  say('no errors', !errors.length, errors.join(' | '))
}

async function city(browser) {
  const { page, say, shot, errors } = await open(browser, 'city')
  await page.evaluate(async (q) => {
    document.querySelector('[data-act="modes"]')?.click()
    await window.__bastions.openCity(undefined, { quality: q, time: 'midday' })
  }, quality)
  await page.waitForFunction(() => { const i = window.__bastions.cityInfo(); if (i?.failed) throw Error(String(i.failed)); return i?.ready }, null, { polling: 200 })
  const rep = await page.evaluate(() => {
    const h = window.__bastions
    h.cityHold(true)
    h.cityRun(1)
    h.cityWarp(0, 28, Math.PI)
    h.cityRun(0.5)
    window.mine = () => window.sway.sway.drapes.values().next().value ?? null
    const key = (code, down) => document.body.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }))
    const step = 1 / 30
    const rows = window.track(step, 210, (i) => {
      window.sway.update(null, step)
      if (i === 15) { key('KeyW', true); key('ShiftLeft', true) }
      if (i === 105) { key('KeyW', false); key('ShiftLeft', false) }
      h.cityRun(step)
    })
    const d = window.mine()
    return { rows, pieces: d ? d.pieces.map((p) => p.bone.name) : [], size: window.sway.sway.drapes.size }
  })
  const r = rep.rows
  say('the hero has it', rep.pieces.length >= 8 && rep.size === 1, `${rep.pieces.length} pieces: ${rep.pieces.join(' ')}`)
  const run = { speed: +Math.max(...r.slice(60, 105).filter(Boolean).map((x) => x.speed)).toFixed(2), hem: most(r, 60, 105, /^hem_/), stride: range(r, 60, 105, 'hem_back_l') }
  const stop = { past: +Math.min(...r.slice(105, 150).filter(Boolean).map((x) => x.drag)).toFixed(2), settled: most(r, 190, 210, /^(hem|skirt)_/) }
  console.log(JSON.stringify({ run, stop }))
  say('the base sprint trails and swings the hem', run.hem > 3 && run.stride > 0.8, JSON.stringify(run))
  say('the stop swings it past and it settles', stop.past < -0.2 && stop.settled < 1.5, JSON.stringify(stop))
  await page.evaluate(() => {
    const h = window.__bastions
    const key = (code, down) => document.body.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }))
    key('KeyW', true); key('ShiftLeft', true)
    for (let i = 0; i < 40; i++) { window.sway.update(null, 1 / 30); h.cityRun(1 / 30) }
    const a = h.cityInfo().at
    h.cityView([a.x + 3, (a.y ?? 0) + 1.25, a.z], [a.x, (a.y ?? 0) + 0.85, a.z])
    window.sway.update(null, 1 / 30)
    h.cityRun(1 / 30, true)
  })
  await shot('sprint-on')
  say('no errors', !errors.length, errors.join(' | '))
}

;(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROME_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const parts = { match, city }
  for (const p of (env.PART || 'match,city').split(',')) await parts[p](browser)
  await browser.close()
  console.log(bad ? `${bad} FAILED` : 'all passed')
  process.exit(bad ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
