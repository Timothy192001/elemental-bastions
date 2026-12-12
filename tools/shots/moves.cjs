// Movement strips for the look-and-move plan, Steps 38-49: one scene per run, the game's own follow camera
// (or a fixed one), cropped round the captain, as a contact sheet.
// usage: node moves.cjs <scene> [element]
//   scenes: flight (take-off, bank, landing; Step 47), slide (Step 44, sprint then dodge; SLOPE=1 downhill),
//           wall (Step 45, a foe thrown into stone), backpedal (Step 38, locked on, stick pulled back),
//           dodge (Step 49, locked on: a dodge left, right, back and in; two pictures each),
//           vault (Step 42, a run over the low ruin wall nearest the middle; the Ruined Plain unless MAP)
// env MAP (map id; mode by map), START=x,z,yaw (flight only)
// env: PORT (default 47321), QUALITY (medium), OUT (dir, default shots/moves), FRAMES, STEP (game frames apart)
// Out: <OUT>/<scene>-<element>-strip.jpg and a line of numbers per frame on stdout.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const { sheet } = require('./look-sheet.cjs')

const scene = process.argv[2]
const element = process.argv[3] || 'air'
if (!scene) {
  console.log('usage: node moves.cjs <flight|slide|wall|backpedal> [element]')
  process.exit(1)
}
const PORT = process.env.PORT || 47321
const OUT = process.env.OUT || path.join(__dirname, 'shots', 'moves')
fs.mkdirSync(OUT, { recursive: true })
const DEF = { flight: [8, 8], slide: [6, 4], wall: [6, 3], backpedal: [6, 9], dodge: [8, 5], vault: [8, 3] }[scene] || [6, 6]
const FRAMES = +(process.env.FRAMES || DEF[0])
const STEP = +(process.env.STEP || DEF[1])

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  const MAP = process.env.MAP || (scene === 'vault' ? 'ruined-plain' : 'bastions')
  const MODE = { bastions: 'siege', 'ruined-plain': 'stand', 'hollow-citadel': 'assault', 'kagami-caldera': 'conquest' }[MAP] || 'siege'
  await p.addInitScript(([Q, M, MODE]) => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: Q }))
    localStorage.setItem('eb_match', JSON.stringify({ map: M, mode: MODE }))
  }, [process.env.QUALITY || 'medium', MAP, MODE])
  await p.goto(`http://127.0.0.1:${PORT}/`)
  await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
  await p.click(`#choices .choice[data-faction="${element}"]`, { timeout: 120000 })
  await p.click('.ebq-start', { timeout: 120000 })
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 600000, polling: 200 })
  const B = (f, a) => p.evaluate(f, a)
  await B(() => window.__bastions.skipIntro())
  await p.clock.install()
  const frames = async (n) => { for (let i = 0; i < n; i++) await p.clock.runFor(1000 / 30) }
  await p.addStyleTag({ content: '#hud, #touch, button, .ebm-radar, #ebx-brief, #fps, .eb-fps { visibility: hidden !important }' })
  const state = () => B(() => {
    const b = window.__bastions
    const pl = b.snapshot().player
    const t = b.traverseInfo()
    const r = (v) => (typeof v === 'number' ? +v.toFixed(2) : v)
    return { x: r(pl.x), z: r(pl.z), y: r(pl.y), grounded: pl.grounded, sliding: t.sliding, slideV: t.slideV, wallHits: t.wallHits, foe: b.nearestFoe() }
  })
  const made = []
  const log = []
  let clip = { x: 340, y: 150, width: 600, height: 420 }
  // each scene sets up, then `shoot` takes FRAMES pictures STEP game frames apart, calling `during(i)` before each
  const shoot = async (during) => {
    for (let i = 0; i < FRAMES; i++) {
      if (during) await during(i)
      const file = path.join(OUT, `${scene}-${element}-${i}.jpg`)
      await p.screenshot({ path: file, type: 'jpeg', quality: 85, clip })
      made.push({ name: `t+${((i * STEP) / 30).toFixed(2)}s`, file })
      log.push(await state())
      await frames(STEP)
    }
  }
  let title = scene
  const start = (x, z) => B(([x, z]) => { const b = window.__bastions; b.warp(x, z); b.warpFoe(x + 40, z + 40, true); b.stillFoes(3600, true); b.hold({ yaw: 0 }) }, [x, z])
  if (scene === 'flight') {
    title = `Step 47 · ${element} flight: take-off, bank, landing${MAP !== 'bastions' ? ' (' + MAP + ')' : ''}`
    // START=x,z,yaw: where the flight starts and the way it heads (yaw 0 = +z; e.g. 0,60,3.1416 over the caldera lake)
    const [sx, sz, yaw] = process.env.START ? process.env.START.split(',').map(Number) : [-60, -30, 0]
    await start(sx, sz)
    await frames(15)
    await B((yaw) => window.__bastions.hold({ forward: 1, yaw }), yaw)
    await frames(12)
    await B((yaw) => { window.__bastions.act('jump'); window.__bastions.hold({ forward: 1, jump: true, yaw }) }, yaw)
    clip = { x: 290, y: 60, width: 700, height: 520 }
    await shoot(async (i) => {
      if (i === 3) await B((yaw) => window.__bastions.hold({ forward: 1, strafe: 1, jump: true, yaw }), yaw)
      if (i === 6) await B((yaw) => window.__bastions.hold({ forward: 1, yaw }), yaw)
    })
  } else if (scene === 'vault') {
    title = 'Step 42 · vault over a low ruin wall'
    // the low obstacle nearest the middle of the map, approached from the middle's side at a run
    const o = await B(() => window.__bastions.nearestLow(0, 0))
    if (!o) throw new Error('no low obstacles on ' + MAP)
    log.push({ obstacle: o })
    const d = Math.hypot(o.x, o.z) || 1
    const sx = o.x - (o.x / d) * 6
    const sz = o.z - (o.z / d) * 6
    const yaw = Math.atan2(o.x - sx, o.z - sz)
    await start(sx, sz)
    await frames(15)
    await B(([sx, sz]) => window.__bastions.warp(sx, sz), [sx, sz])
    await B((yaw) => window.__bastions.hold({ forward: 1, yaw }), yaw)
    clip = { x: 240, y: 80, width: 800, height: 560 }
    await shoot()
    log.push({ vaults: await B(() => window.__bastions.traverseInfo().vaults) })
  } else if (scene === 'slide') {
    title = `Step 44 · slide from a sprint${process.env.SLOPE ? ' (downhill)' : ''}`
    const [x, z, yaw] = process.env.SLOPE ? (process.env.SLOPE.split(',').map(Number).length === 3 ? process.env.SLOPE.split(',').map(Number) : [-30, 10, 0]) : [-60, -30, 0]
    await start(x, z)
    await frames(15)
    await B((yaw) => window.__bastions.hold({ forward: 1, sprint: true, yaw }), yaw)
    await frames(30)
    await B(() => window.__bastions.act('dodge'))
    await shoot()
  } else if (scene === 'wall') {
    title = 'Step 45 · a foe thrown into stone'
    const w = await B(() => window.__bastions.nearestWall(-60, -30))
    // the foe 3.2 m out from the stone's edge, the player behind it, thrown straight at it
    const nx = -60 - w.x
    const nz = -30 - w.z
    const d = Math.hypot(nx, nz) || 1
    const fx = w.x + (nx / d) * (w.r + 3.2)
    const fz = w.z + (nz / d) * (w.r + 3.2)
    await B(([fx, fz, nx, nz]) => { const b = window.__bastions; b.warp(fx + nx * 4, fz + nz * 4); b.warpFoe(fx, fz, true); b.stillFoes(3600, true); b.hold({ yaw: Math.atan2(-nx, -nz) }) }, [fx, fz, nx / d, nz / d])
    await frames(15)
    await B(([fx, fz, nx, nz]) => { const b = window.__bastions; b.warpFoe(fx, fz); b.pinCamera([fx + nx * 7 + nz * 4, 3.2, fz + nz * 7 - nx * 4], [fx - nx * 1.6, 1, fz - nz * 1.6]) }, [fx, fz, nx / d, nz / d])
    await frames(2)
    await B(([nx, nz]) => window.__bastions.knockFoe(-nx * 14, -nz * 14), [nx / d, nz / d])
    clip = { x: 240, y: 100, width: 800, height: 540 }
    await shoot()
  } else if (scene === 'backpedal') {
    title = 'Step 38 · backpedal from a locked foe'
    const P = [-60, -20]
    const F = [-60, -16]
    await B(([P, F]) => { const b = window.__bastions; b.warp(P[0], P[1]); b.warpFoe(F[0], F[1], true); b.stillFoes(3600, true); b.hold({ yaw: 0 }) }, [P, F])
    await frames(20)
    await B(([P, F]) => { const b = window.__bastions; b.warp(P[0], P[1]); b.warpFoe(F[0], F[1]); b.lockOn(true) }, [P, F])
    await frames(10)
    // fixed camera off to the side, wide enough for 3 m of backing away
    await B(([F]) => window.__bastions.pinCamera([F[0] + 9, 5, F[1] - 4], [F[0], 0.8, F[1] - 3.5]), [F])
    // 0.7: a full push is a sprint, and a sprint leaves the fight stance (the player just runs off)
    await B(() => window.__bastions.hold({ forward: -0.7, yaw: 0 }))
    await frames(6)
    clip = { x: 200, y: 120, width: 880, height: 520 }
    // the camera follows from the side (a fixed one lost the player once he had backed ~1 m)
    await shoot(async () => { await B(() => {
      const b = window.__bastions
      const pl = b.snapshot().player
      b.pinCamera([pl.x + 6, 2.6, pl.z + 1.5], [pl.x, 1.0, pl.z + 1])
    }); await frames(1); log.push({ lock: await B(() => window.__bastions.lockInfo()) }) })
  } else if (scene === 'dodge') {
    title = 'Step 49 · dodges round a locked foe: left, right, back, in'
    const P = [-60, -20]
    const F = [-60, -16]
    await B(([P, F]) => { const b = window.__bastions; b.warp(P[0], P[1]); b.warpFoe(F[0], F[1], true); b.stillFoes(3600, true); b.hold({ yaw: 0 }) }, [P, F])
    await frames(20)
    await B(([P, F]) => { const b = window.__bastions; b.warp(P[0], P[1]); b.warpFoe(F[0], F[1]); b.lockOn(true) }, [P, F])
    await frames(10)
    await B(([F]) => window.__bastions.pinCamera([F[0] + 2, 11, F[1] - 10], [F[0], 0.3, F[1] - 3.5]), [F])
    clip = { x: 240, y: 100, width: 800, height: 540 }
    const dirs = [{ strafe: -1 }, { strafe: 1 }, { forward: -1 }, { forward: 1 }]
    await shoot(async (i) => {
      if (i % 2 === 1) return
      // back to the start between dodges, then press dodge with the stick held that way
      await B(([P]) => { const b = window.__bastions; b.hold({ yaw: 0 }); b.warp(P[0], P[1]) }, [P])
      await frames(12)
      await B((d) => { const b = window.__bastions; b.hold({ ...d, yaw: 0 }); b.act('dodge') }, dirs[i / 2])
      await frames(2)
    })
  } else {
    console.log('unknown scene', scene)
    process.exit(1)
  }
  await B(() => window.__bastions.hold({}))
  for (const l of log) console.log(JSON.stringify(l))
  const out = path.join(OUT, `${scene}-${element}-strip.jpg`)
  await sheet(browser, made, out, title)
  console.log('strip', out)
  console.log('errors', JSON.stringify(errors))
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
