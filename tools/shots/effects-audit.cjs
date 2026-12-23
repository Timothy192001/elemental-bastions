// Look plan Step 56: the effects audit. For each element, every move of the kit (the attack button's five, the skill
// button's four) and the combo, fired at a still foe 8 m ahead: the most particles alive over the next 1.2 s, and the
// frame's draw calls, triangles and render ms (the hook frameCost, 4 frames) at 0.25 s; a picture at 0.25 s.
// usage: node effects-audit.cjs [elements]   env PORT, QUALITY (medium), OUT (dir; default shots/effects), ONLY (moves)
// Prints one JSON line per move ("row ...") and writes <OUT>/effects.json; pictures <OUT>/<element>-<move>.jpg.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const els = (process.argv[2] || 'fire,water,earth,air').split(',')
const PORT = process.env.PORT || 47321
const OUT = process.env.OUT || path.join(__dirname, 'shots', 'effects')
fs.mkdirSync(OUT, { recursive: true })
const MOVES = [
  ['combo', 'attack', 0],
  ['shot', 'art', 0],
  ['jab', 'art', 1],
  ['sig', 'art', 2],
  ['tech1', 'art', 3],
  ['tech2', 'art', 4],
  ['wall', 'skill', 0],
  ['control', 'skill', 1],
  ['utility', 'skill', 2],
  ['art', 'skill', 3],
]
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const rows = []
  const errors = []
  for (const el of els) {
    const p = await b.newPage({ viewport: { width: 960, height: 600 } })
    p.on('pageerror', (e) => errors.push(el + ' pageerror ' + e.message))
    await p.addInitScript((Q) => {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: Q, damageNumbers: false }))
      localStorage.setItem('eb_match', JSON.stringify({ map: 'bastions', mode: 'siege' }))
    }, process.env.QUALITY || 'medium')
    await p.goto(`http://127.0.0.1:${PORT}/`, { timeout: 180000 })
    await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
    await p.evaluate(() => window.__bastions.openBending(false)) // the older kit's buttons (the player's own are Trial 2's now: every-mode.cjs)
    // the mode-first menu (merged from main): pick the side through the hook
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), el, { timeout: 180000, polling: 200 })
    await p.click('.ebq-start', { timeout: 180000 })
    await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 600000, polling: 200 })
    const B = (fn, a) => p.evaluate(fn, a)
    await B(() => window.__bastions.skipIntro())
    await p.clock.install()
    const frames = async (n) => { for (let i = 0; i < n; i++) await p.clock.runFor(1000 / 30) }
    await p.addStyleTag({ content: '#hud, #touch, button, .ebm-radar, #ebx-brief, #fps, .eb-fps, .ebc-feed { visibility: hidden !important }' })
    await frames(10)
    const P = [-60, -30]
    const yaw = 0
    for (const [name, button] of MOVES) {
      if (process.env.ONLY && !process.env.ONLY.split(",").includes(name)) continue
      // a quiet field: player at P facing +z, a still fresh foe 8 m ahead, full Energy, the slot chosen
      await B(([P, yaw]) => { const h = window.__bastions; h.hold({ yaw }); h.warp(P[0], P[1]); h.warpFoe(P[0], P[1] + 8, true); h.stillFoes(30, true); h.fillEnergy() }, [P, yaw])
      await frames(20)
      // swap until the slot is this move (kitInfo names it), so a move run alone (ONLY) is still the right one
      if (button !== 'attack') {
        for (let i = 0; i < 8; i++) {
          const now = await B((b) => { const k = window.__bastions.kitInfo(); return b === 'skill' ? k.skill : k.attack }, button)
          if (now === name) break
          await B((b) => window.__bastions.act(b === 'skill' ? 'swapSkill' : 'swap'), button)
          await frames(1)
        }
      }
      await B(([P]) => { const h = window.__bastions; h.warp(P[0], P[1]); h.fillEnergy(); h.pinCamera([P[0] - 6, 3.4, P[1] + 1], [P[0], 1.1, P[1] + 5]) }, [P])
      await frames(2)
      const before = await B(() => window.__bastions.punchInfo().particles)
      if (button === 'attack') await B((yaw) => window.__bastions.hold({ yaw, attack: true }), yaw)
      else {
        await B(([yaw, b]) => { const h = window.__bastions; h.hold({ yaw, ability: b === 'art', skill: b === 'skill' }); h.act(b) }, [yaw, button])
      }
      let peak = 0
      let cost = null
      for (let i = 0; i < 12; i++) {
        await frames(3)
        if (i === 2) {
          await B((yaw) => window.__bastions.hold({ yaw }), yaw)
          await p.screenshot({ path: path.join(OUT, `${el}-${name}.jpg`), type: 'jpeg', quality: 80 })
          cost = await B(() => window.__bastions.frameCost(4, false))
        }
        peak = Math.max(peak, await B(() => window.__bastions.punchInfo().particles))
      }
      await B((yaw) => window.__bastions.hold({ yaw }), yaw)
      const row = { el, move: name, before, peak, calls: cost?.calls, tris: cost?.tris, render: cost?.render, visuals: cost?.visuals }
      rows.push(row)
      console.log('row', JSON.stringify(row))
      await frames(30)
    }
    await p.close()
  }
  fs.writeFileSync(path.join(OUT, 'effects.json'), JSON.stringify(rows, null, 1))
  console.log('errors', JSON.stringify(errors))
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
