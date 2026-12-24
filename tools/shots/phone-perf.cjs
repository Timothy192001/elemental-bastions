// Mobile pass: frame times of an emulated phone while the elements fly, and what the frame budget
// (src/game/frame-budget.ts) did about them: the tier, its step, the particles' share. The game's own frame loop runs, drawn
// by software (some hundred ms a frame here), on a clock that is scaled: a calm frame at full size takes CALM ms on the
// made-up phone, every other frame as much more or less as it takes here, and each ends on a refresh of a 60 Hz screen.
// So the numbers compare builds and phones of different speed (CALM); they are not a real phone's.
// Two scenes: CLASH (Trial 2: both benders throw a big move every 0.9 s, the Seismic Slam first) and WAR (Bastion Siege with
// everybody round the player). After CLASH what each step of the budget costs: the same moment drawn at every step.
// Run it alone, or the other work is in the times. A few minutes a scene: loading takes most of it.
// env: ROOT (dist), PORT (47630), SCENES (clash,war), SECONDS (9, on the phone's clock), CALM (20 ms), QUALITY (auto),
//   VIEW=WxH (400x185), DPR (3), LADDER=0 (skip the steps), EL / FOE (earth / fire), SHOTS=<folder>, OUT=<json file>
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { serve } = require('./phone-common.cjs')
const env = process.env
const [width, height] = (env.VIEW || '400x185').split('x').map(Number)
const EL = env.EL || 'earth', FOE = env.FOE || 'fire'
const BIG = { earth: ['seismic-slam', 'splitstone', 'mountain-spikes', 'slab-shot'], water: ['tidal-rush', 'water-jet', 'ice-spikes', 'frost-nova'], fire: ['fire-ball', 'fire-barrage', 'fire-wall', 'fire-combustion'], air: ['air-cyclone', 'air-hurricane', 'air-wall', 'air-tunnel'] }

;(async () => {
  const began = Date.now()
  const server = await serve(Number(env.PORT || 47630), env.ROOT)
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: Number(env.DPR || 3) })
  page.setDefaultTimeout(600000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((q) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}') // (else the Faction Picker asks first)
    localStorage.setItem('eb_settings', JSON.stringify({ quality: q }))
  }, env.QUALITY || 'auto')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.__bastions && !window.__bastions.loadInfo().up && window.__bastions.warmed(), null, { polling: 300 })
  const all = []
  console.log(`up after ${((Date.now() - began) / 1000).toFixed(0)} s`)
  for (const scene of (env.SCENES || 'clash,war').split(',')) {
    const [mode, map] = scene === 'clash' ? ['trial2', 'tide-meadow'] : ['siege', 'bastions']
    await page.evaluate(([mode, map, el, foe]) => window.__bastions.startMode(el, { mode, map, teams: 'duo', difficulty: 'samurai', fighterClass: 'samurai', weather: 'clear', army: 'standard', duel: { foe, rounds: 3, standoff: false, dojo: false } }), [mode, map, EL, FOE])
    await page.waitForFunction(() => ['play', 'intro'].includes(window.__bastions.snapshot().state) && !window.__bastions.loadInfo().up, null, { polling: 250 })
    const r = await page.evaluate(async ([scene, seconds, calm, mine, foe]) => {
      const H = window.__bastions
      H.skipIntro()
      const step = () => H.skipIntro()
      for (let i = 0; i < 8; i++) H.advanceSim(0.5, 1 / 30), step()
      if (scene === 'clash') { H.warp(0, 0); H.warpFoe(6, 0) } else H.clash?.()
      const programs = H.drawInfo().programs
      const times = [], live = [], share = [], res = [], costs = []
      const c = document.querySelector('#app canvas, canvas'), gl = c.getContext('webgl2'), px = new Uint8Array(4)
      // the page's frames by hand from here on
      let waiting = []
      const own = window.requestAnimationFrame
      window.requestAnimationFrame = (f) => { waiting.push(f); return waiting.length }
      await new Promise((r) => setTimeout(r, 1500))
      const tick = 1000 / 60
      let now = performance.now(), k = 0, next = 0, turn = 0, most = 0
      const draw = () => {
        const l = waiting
        waiting = []
        const t = performance.now()
        for (const f of l) f(now)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
        return performance.now() - t
      }
      for (let i = 0; i < 13; i++) { now += tick; const ms = draw(); if (i > 3) costs.push(ms) }
      k = calm / costs.sort((a, b) => a - b)[4]
      let cost = calm
      for (let t = 0; t < seconds; ) {
        const dt = Math.max(1, Math.ceil(cost / tick - 1e-6)) * tick
        now += dt
        t += dt / 1000
        times.push(dt)
        if (t > next) {
          next = t + 0.9
          H.setHealth(1)
          if (scene === 'clash') {
            H.duelHeal?.()
            H.trial2Force('me', mine[turn % mine.length], true)
            if (foe.length) H.trial2Force('foe', foe[turn % foe.length], true)
          } else { H.healFoes?.(); H.trial2Press?.(mine[turn % mine.length]) }
          turn++
        }
        cost = draw() * k
        const p = H.perfInfo()
        if (p.frames) { live.push(p.frames.live); share.push(p.frames.share); res.push(p.frames.res); most = Math.max(most, p.frames.live) }
      }
      window.requestAnimationFrame = own
      for (const f of waiting) own(f)
      const half = times.slice(times.length >> 1)
      const s = [...times].sort((a, b) => a - b), at = (q) => +s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(1)
      const mean = (l) => (l.length ? +(l.reduce((a, b) => a + b, 0) / l.length).toFixed(2) : null)
      const p = H.perfInfo(), i = H.lookInfo()
      return { scene, frames: s.length, fps: +((1000 * s.length) / s.reduce((a, b) => a + b, 0)).toFixed(1), p50: at(0.5), p95: at(0.95), p99: at(0.99), worst: at(1), late: +(times.filter((t) => t > 20).length / times.length).toFixed(2), secondHalfFps: +((1000 * half.length) / half.reduce((a, b) => a + b, 0)).toFixed(1), softwareMs: +(calm / k).toFixed(0), tier: p.tier, pixelRatio: i.pixelRatio, live: mean(live), liveMost: most, share: mean(share), res: mean(res), newPrograms: H.drawInfo().programs - programs, telemetry: p.frames ?? null }
    }, [scene, Number(env.SECONDS || 9), Number(env.CALM || 20), BIG[EL] || BIG.earth, BIG[FOE] || []])
    all.push(r)
    console.log(JSON.stringify(r))
    if (scene === 'clash' && env.LADDER !== '0') {
      const cost = await page.evaluate(async (mine) => {
        const H = window.__bastions
        if (!H.forceBudget) return null
        const c = document.querySelector('#app canvas, canvas'), gl = c.getContext('webgl2'), px = new Uint8Array(4)
        H.freezeSim(true)
        const out = []
        for (const [step, share] of [[0, 1], [0, 0.4], [1, 1], [2, 1], [3, 1], [4, 1], [4, 0.4]]) {
          H.forceBudget(step, share)
          H.warp(0, 0); H.warpFoe(6, 0); H.advanceSim(3, 1 / 30); H.setHealth(1); H.duelHeal?.()
          H.trial2Force('me', mine[0], true)
          for (let i = 0; i < 50; i++) H.advanceSim(1 / 60, 1 / 60)
          const f = H.perfInfo().frames
          const ms = []
          for (let i = 0; i < 9; i++) { const t = performance.now(); H.frameCost(1, false); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ms.push(performance.now() - t) }
          ms.sort((a, b) => a - b)
          out.push({ step, share, res: f.res, live: f.live, ms: +ms[4].toFixed(1), size: c.width + 'x' + c.height })
        }
        H.forceBudget(null); H.freezeSim(false)
        return out
      }, BIG[EL])
      for (const c of cost || []) console.log('  step', JSON.stringify(c))
      r.ladder = cost
    }
    if (env.SHOTS) { fs.mkdirSync(env.SHOTS, { recursive: true }); await page.screenshot({ path: path.join(env.SHOTS, `perf-${scene}.jpg`), quality: 85, timeout: 180000 }) }
    await page.evaluate(() => window.__bastions.forceEnd('win'))
    await page.waitForFunction(() => document.querySelector('#resetup')?.offsetParent, null, { polling: 200 })
  }
  if (env.OUT) fs.writeFileSync(env.OUT, JSON.stringify(all, null, 1))
  console.log(errors.length ? 'FAIL' : 'PASS', 'no errors', errors.slice(0, 5))
  await browser.close()
  server.close()
  process.exit(errors.length ? 1 : 0)
})()
