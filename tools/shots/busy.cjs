// The busy-fight benchmark (look-and-move plan, Step 4): one fixed, seeded fight measured the same way before and
// after every step that adds things to the scene.
// usage: node busy.cjs [quality] [map]     quality low | medium | high (default medium), map id (default bastions)
// env: SEED (default 7), RUNS (default 1), PORT (default 47321), PHONE=1 (844x390 touch screen; default 1280x720),
//      JSON=1 (one JSON line per run only), LOADWAIT (s to wait for play, 600), BLOCKS (1 s blocks measured, 20;
//      fewer for the slowest settings in software WebGL; with 8: the 3 s of flamethrower and 5 s of strikes)
// Needs the dev server (npm run dev). The fight: the player (Fire) faces two armies of 25 meeting 10 m ahead, every
// team filled to 50 (army hook; on the Ruined Plain and the Hollow Citadel their own mode's foes instead), 12 of them
// drawn as full captains (fullCaptains), the player's flamethrower lighting the grass for the first 3 s, then strikes.
// It runs 20 s of game time in 1 s blocks through the frameCost hook (each block 30 frames of 1/30 s: sim, visuals
// and render timed apart) and prints the medians: frame ms (sim / visuals / render / total), draw calls, triangles,
// live particles, fighters alive, full captains and crowd soldiers.
const { chromium } = require('playwright')

const quality = process.argv[2] || 'medium'
const map = process.argv[3] || 'bastions'
const MODE = { bastions: 'siege', 'ruined-plain': 'stand', 'hollow-citadel': 'assault', 'kagami-caldera': 'siege' }[map] || 'siege'
// where the fight happens: open ground on each map, the player looking at +z
const SPOT = { bastions: [0, -34], 'ruined-plain': [0, -40], 'hollow-citadel': [30, -712], 'kagami-caldera': [0, -66] }[map] || [0, -34]
const SEED = Number(process.env.SEED || 7)
const RUNS = Number(process.env.RUNS || 1)
const PORT = process.env.PORT || 47321

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

async function run(browser) {
  const ctx = await browser.newContext(process.env.PHONE ? { viewport: { width: 844, height: 390 }, hasTouch: true } : { viewport: { width: 1280, height: 720 } })
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 200)) })
  // Seeded Math.random, reseeded (window.__reseed) just before the fight is set up, and a switch (window.__holdRaf)
  // that stops the game's own frame loop while the benchmark steps the frames itself: otherwise the number of real
  // frames between steps (each drawing its own random numbers) changes the fight from run to run.
  await p.addInitScript((seed) => {
    let a = seed >>> 0
    Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
    window.__reseed = (s) => { a = s >>> 0 }
    const raf = window.requestAnimationFrame.bind(window)
    let held = []
    window.__holdRaf = (on) => {
      window.__rafHeld = on
      if (!on) { const h = held; held = []; for (const cb of h) raf(cb) }
    }
    window.requestAnimationFrame = (cb) => { if (window.__rafHeld) { held.push(cb); return 0 } return raf(cb) }
  }, SEED)
  await p.addInitScript(([Q, M, MODE]) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: Q }))
      localStorage.setItem('eb_match', JSON.stringify({ map: M, mode: MODE, teams: 'ffa', army: 50 }))
    } catch {}
  }, [quality, map, MODE])
  await p.goto(`http://127.0.0.1:${PORT}/`)
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  await p.evaluate(() => window.__bastions.openBending(false)) // the older kit's buttons (the player's own are Trial 2's now: every-mode.cjs)
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), 'fire', { timeout: 300000, polling: 200 })
  await p.click('.ebq-start', { timeout: 300000 })
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: +(process.env.LOADWAIT || 600) * 1000, polling: 200 })
  const B = (f, a) => p.evaluate(f, a)
  const on = await B(() => window.__bastions.mapInfo().map)
  if (on !== map) throw new Error(`asked for map ${map} but the match is on ${on}`)
  await B(() => { window.__bastions.skipIntro(); window.__bastions.freezeSim(true) })
  // the crowd bakes each element's clips once; measure only after that (as a player would after the first minute)
  for (let i = 0; i < 240; i++) {
    const c = await B(() => window.__bastions.crowdInfo())
    if (c.baked.length === 4) break
    await p.waitForTimeout(500)
  }
  // hold the game's frame loop (let one queued frame finish first), then start the fight from the same random state
  await B(() => window.__holdRaf(true))
  await p.waitForTimeout(300)
  const lines = await B(([x, z, seed]) => {
    window.__reseed(seed)
    const h = window.__bastions
    h.advanceSim(1)
    h.army(50)
    h.warp(x, z)
    h.hold({ yaw: 0 })
    const placed = []
    for (const el of ['earth', 'air', 'water']) {
      const side = placed.length === 0 ? 1 : -1
      const spots = []
      for (let i = 0; i < 25; i++) spots.push([x + ((i % 5) - 2) * 2.4, z + 10 + side * (3 + Math.floor(i / 5) * 2.2), side > 0 ? Math.PI : 0])
      if (h.placeBots(el, spots) > 0) placed.push(el)
      if (placed.length === 2) break
    }
    h.fullCaptains(12)
    return placed
  }, [...SPOT, SEED])
  // the first 3 s: the flamethrower into the grass in front (a burning patch); then strikes into the fight
  await B(() => window.__bastions.hold({ forward: 0.3, ability: true, yaw: 0 }))
  const blocks = []
  for (let s = 0; s < +(process.env.BLOCKS || 20); s++) {
    if (s === 3) await B(() => window.__bastions.hold({ attack: true, yaw: 0 }))
    const r = await B(() => {
      const h = window.__bastions
      const c = h.frameCost(30, true)
      const f = h.fireInfo()
      const crowd = c.crowd || {}
      return { sim: c.sim, visuals: c.visuals, render: c.render, calls: c.calls, tris: c.tris, alive: c.alive, full: c.rigged, crowd: crowd.drawn ?? crowd.soldiers ?? crowd.count ?? null, particles: (f.glow || 0) + (f.smoke || 0) }
    })
    blocks.push(r)
  }
  await B(() => window.__bastions.hold({}))
  await ctx.close()
  const m = (k) => +median(blocks.map((b) => b[k])).toFixed(2)
  const out = { map, quality, view: process.env.PHONE ? 'phone' : 'desktop', seed: SEED, armies: lines, frameMs: +(m('sim') + m('visuals') + m('render')).toFixed(2), sim: m('sim'), visuals: m('visuals'), render: m('render'), calls: Math.round(m('calls')), tris: Math.round(m('tris')), particles: Math.round(m('particles')), alive: Math.round(m('alive')), full: Math.round(m('full')), crowd: m('crowd'), errors }
  return out
}

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const runs = []
  for (let i = 0; i < RUNS; i++) {
    const r = await run(browser)
    runs.push(r)
    console.log(JSON.stringify(r))
  }
  if (runs.length > 1 && !process.env.JSON) {
    const f = runs.map((r) => r.frameMs)
    const spread = (Math.max(...f) - Math.min(...f)) / Math.min(...f)
    console.log(`median frame ${median(f).toFixed(2)} ms over ${runs.length} runs; spread ${(spread * 100).toFixed(0)}% (${spread <= 0.15 ? 'stable' : 'NOT stable: over 15%'})`)
  }
  await browser.close()
  process.exit(runs.some((r) => r.errors.length) ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
