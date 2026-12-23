// usage: node fx-look.cjs <label> [elements]   -- element look pass: each element's big moves from a close
// camera behind the caster's shoulder, three pictures per move, the HUD hidden. Saves
// shots/fxl-<label>-<element>-<move>-<n>.png. Same match set-up as kit.cjs (PORT env for the server). WARM_MS: how long to wait for the menu warm-up (slow software graphics). TIMES: picture times for every move (e.g. 0.6,1.5,3).
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const els = (process.argv[3] || 'fire,earth,air,water').split(',')
// [name, button ('art' attack / 'skill'), swaps, held seconds, picture times after the press (or release)]
const MOVES = [
  ['shot', 'art', 0, 1.2, [0.08, 0.22, 0.45]],
  ['sig', 'art', 2, 0.9, [0.1, 0.4, 0.9]],
  ['tech1', 'art', 3, 0, [0.35, 0.6, 1.0]],
  ['tech2', 'art', 4, 0, [0.35, 0.6, 1.0]],
  ['control', 'skill', 1, 0, [0.25, 0.5, 0.9]],
]
// YAW: the way the caster faces (default away from the gold sun, so the glare does not hide the moves)
const YAW = Number(process.env.YAW || 4.04)
const only = process.env.MOVES ? process.env.MOVES.split(',') : null
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  for (const el of els) {
    const p = await b.newPage({ viewport: { width: 960, height: 600 } })
    p.on('pageerror', (e) => errors.push(el + ' pageerror ' + e.message))
    p.on('console', (m) => { if (m.type() === 'error') errors.push(el + ' console ' + m.text()) })
    await p.addInitScript((q) => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false })) } catch {} }, process.env.QUALITY || 'high')
    await p.addInitScript((y) => { window.__fxY = y }, YAW)
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
    await p.waitForFunction(() => window.__bastions && window.__bastions.warmed(), null, { timeout: Number(process.env.WARM_MS || 300000) })
    await p.evaluate(() => window.__bastions.openBending(false)) // the older kit's buttons (the player's own are Trial 2's now: every-mode.cjs)
    // the mode-first menu (Combat 41): pick the side through the hook, then Start
    await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), el, { timeout: 180000, polling: 200 })
    await p.click('.ebq-start', { timeout: 180000 })
    await p.evaluate(() => window.__bastions.skipIntro())
    const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
    await frames(10)
    await p.evaluate(() => window.__bastions.freezeSim(true))
    await p.addStyleTag({ content: '#hud, #touch, #eb-fps, .ebc-feed, .ebm-radar, #topbar, #vitals { visibility: hidden !important }' })
    const B = (fn, a) => p.evaluate(fn, a)
    const sim = (t) => B((t) => window.__bastions.advanceSim(t), t)
    const yaw = YAW
    const fx = Math.sin(yaw), fz = Math.cos(yaw)
    const setup = async (dist) => {
      const foe = await B(() => window.__bastions.warpFoe(24, 12, true))
      const s = { x: foe.x - fx * dist, z: foe.z - fz * dist }
      await B((s) => { window.__bastions.warp(s.x, s.z); window.__bastions.hold({ yaw: window.__fxY }) }, s)
      await B(() => window.__bastions.stillFoes(20))
      await sim(6)
      await B((a) => window.__bastions.warpFoe(a[0], a[1], true), [foe.x, foe.z])
      await B(() => window.__bastions.stillFoes(20))
      // behind the right shoulder, low, looking down the line of the move
      await B((a) => window.__bastions.pinCamera(a[0], a[1]), [[s.x - fx * 3.6 - fz * 2.2, 2.1, s.z - fz * 3.6 + fx * 2.2], [s.x + fx * 5, 1.1, s.z + fz * 5]])
    }
    const shot = async (name) => { await frames(2); await p.screenshot({ path: `shots/fxl-${label}-${el}-${name}.png` }) }
    for (const [name, button, swaps, held, times0] of MOVES) {
      const times = process.env.TIMES ? process.env.TIMES.split(",").map(Number) : times0
      if (only && !only.includes(name)) continue
      await setup(8)
      const swap = button === 'art' ? 'swap' : 'swapSkill'
      for (let i = 0; i < swaps; i++) await B((sw) => { window.__bastions.act(sw); window.__bastions.advanceSim(1 / 30) }, swap)
      await B(() => window.__bastions.stillFoes(20))
      if (button === 'art') await B(() => { window.__bastions.hold({ yaw: window.__fxY, ability: true }); window.__bastions.act('art'); window.__bastions.advanceSim(1 / 30) })
      else await B(() => { window.__bastions.act('skill'); window.__bastions.advanceSim(1 / 30) })
      // a held move (the charged shot, the flamethrower): pictures while held for the flame, after release otherwise
      const keep = held && name === 'sig'
      if (held && !keep) { await sim(held); await B(() => { window.__bastions.hold({ yaw: window.__fxY }); window.__bastions.advanceSim(1 / 30) }) }
      let t = 0
      for (let i = 0; i < times.length; i++) {
        await sim(Math.max(1 / 60, times[i] - t))
        t = times[i]
        await shot(`${name}-${i + 1}`)
      }
      await B(() => { window.__bastions.hold({ yaw: window.__fxY }); window.__bastions.advanceSim(1 / 30) })
      await sim(1.5)
      // back to the first move of that button's list (attack 5 moves, skill 4)
      const len = button === 'art' ? 5 : 4
      for (let i = 0; i < (len - swaps) % len; i++) await B((sw) => { window.__bastions.act(sw); window.__bastions.advanceSim(1 / 30) }, swap)
    }
    await p.close()
  }
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
