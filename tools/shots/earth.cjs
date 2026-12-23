// usage: node earth.cjs <label> [moves]   -- MASTER_PLAN 6.3 pictures: the Earth combo, each Earth bend and hits.
// Same method as fire.cjs.
// The sim is stepped exactly with advanceSim and frozen in rendered frames (freezeSim: software
// rendering takes seconds a frame and each screenshot draws extra frames, so frame timing is useless); a picture renders two frames at the chosen moment and saves
// shots/earth-<label>-<move>-<moment>.png. PORT picks the server (default 47321, the dev server).
// moves: comma list of combo,rock,boulder,wall,drop,hit,impact (default: all).
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const want = (process.argv[3] || 'combo,rock,boulder,wall,drop,hit,impact').split(',')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  // env PHONE=1: a touch phone's 844x390 view (phone tiers and levels)
  const p = await b.newPage(process.env.PHONE ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } : { viewport: { width: 960, height: 600 } })
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  p.setDefaultTimeout(600000)
  // env QUALITY (default medium), TOD (a time of day id, e.g. dusk; default the setting's)
  await p.addInitScript((q) => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false })) } catch {} }, process.env.QUALITY || 'medium')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  await p.evaluate(() => window.__bastions.openBending(false)) // the older kit's buttons (the player's own are Trial 2's now: every-mode.cjs)
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), 'earth', { timeout: 180000, polling: 200 })
  await p.click('.ebq-start')
  await p.evaluate(() => window.__bastions.skipIntro())
  if (process.env.TOD) await p.evaluate((t) => window.__bastions.timeOfDay(t), process.env.TOD)
  const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
  await frames(10)
  // from here the game only moves through advanceSim; rendered frames just draw it
  await p.evaluate(() => window.__bastions.freezeSim(true))
  await p.addStyleTag({ content: '#hud, #touch, .ebc-feed, .ebm-radar, #eb-fps { visibility: hidden !important }' })
  const B = (fn, a) => p.evaluate(fn, a)
  const sim = (t) => B((t) => window.__bastions.advanceSim(t), t)
  const snap = async (name) => {
    await frames(2)
    if (process.env.DEBUG) console.log(name, JSON.stringify(await p.evaluate(() => (window.__bastions.earthInfo ? window.__bastions.earthInfo() : window.__bastions.fireInfo()))))
    await p.screenshot({ path: `shots/earth-${label}-${name}.png` })
  }
  // a quiet spot on the grass between the Earth base and the middle of the map, facing the middle
  let home = null
  const place = async () => {
    // env HOME_XZ=x,z: put the spot there (another ground), facing the middle
    if (!home && process.env.HOME_XZ) {
      const [x, z] = process.env.HOME_XZ.split(',').map(Number)
      home = { x, z, yaw: Math.atan2(-x, -z) }
    }
    if (!home) {
      const pl = (await B(() => window.__bastions.bendInfo())).player
      const x = pl.x * 0.45, z = pl.z * 0.45
      home = { x, z, yaw: Math.atan2(-x, -z) }
    }
    await B((s) => { window.__bastions.warp(s.x, s.z); window.__bastions.hold({ yaw: s.yaw }) }, home)
    return home
  }
  // side camera: `side` m to the right, `back` m behind, looking `ahead` m in front of the spot
  const pin = async (s, side, up, back, ahead) => {
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), rx = -Math.cos(s.yaw), rz = Math.sin(s.yaw)
    await B((a) => window.__bastions.pinCamera(a[0], a[1]), [
      [s.x + rx * side - fx * back, up, s.z + rz * side - fz * back],
      [s.x + fx * ahead, 1.0, s.z + fz * ahead],
    ])
  }
  const combo = async () => (await B(() => (window.__bastions.earthInfo ? window.__bastions.earthInfo() : window.__bastions.fireInfo()))).combo
  // the four combo cuts: tap, step to just before the cut connects, picture, then just after
  const HIT_AT = [0.3, 0.32, 0.28, 0.5]
  const cuts = async (name, yaw) => {
    for (let k = 0; k < 4; k++) {
      await B((yaw) => { window.__bastions.hold({ attack: true, yaw }); window.__bastions.advanceSim(1 / 30); window.__bastions.hold({ yaw }) }, yaw)
      for (let i = 0; i < 20; i++) {
        const c = await combo()
        if (c && c.step === k && c.t >= HIT_AT[k] - 0.05) break
        await sim(1 / 30)
      }
      await snap(`${name}${k + 1}a`)
      await sim(0.08)
      await snap(`${name}${k + 1}b`)
      if (k === 3) {
        await sim(0.2)
        await snap(`${name}4c`)
        await sim(0.25)
        await snap(`${name}4d`)
      }
    }
  }
  const settle = async () => { await B(() => window.__bastions.release()); await sim(1.6) }
  await place()
  await sim(0.5)
  if (want.includes('combo')) {
    const s = await place()
    await pin(s, 3.6, 1.8, -0.6, 1.2)
    await cuts('combo', s.yaw)
    await settle()
  }
  // a charged bend: hold, let go with the direction still held, then pictures at the given times
  const bend = async (name, o, view, times) => {
    const s = await place()
    await pin(s, ...view)
    await sim(0.1)
    if (o.air) {
      // jump, and wait until actually off the ground (the jump starts with a short crouch)
      // press and step in one call: a background frame in between would take the press and drop it
      await B(() => { window.__bastions.act('jump'); window.__bastions.advanceSim(1 / 30) })
      for (let i = 0; i < 12; i++) {
        await sim(1 / 30)
        if (!(await B(() => window.__bastions.snapshot().player.grounded))) break
      }
    }
    await B((a) => window.__bastions.hold({ attack: true, forward: a.f, yaw: a.yaw }), { f: o.forward || 0, yaw: s.yaw })
    await sim(o.air ? 0.26 : 0.7)
    if (o.air) console.log('drop released in the air:', !(await B(() => window.__bastions.snapshot().player.grounded)))
    await B((a) => { window.__bastions.hold({ forward: a.f, yaw: a.yaw }); window.__bastions.advanceSim(1 / 30); window.__bastions.hold({ yaw: a.yaw }) }, { f: o.forward || 0, yaw: s.yaw })
    let at = 0
    for (const t of times) {
      await sim(Math.max(0, t - at))
      at = t + 0.1
      await snap(`${name}-${t.toFixed(2)}`)
    }
    await settle()
  }
  // the rock is torn out of the ground first (windup), so the first picture is the tear-out
  if (want.includes('rock')) await bend('rock', {}, [4.5, 2.2, 1.5, 6], [0.1, 0.3, 0.75, 1.2, 3])
  if (want.includes('boulder')) await bend('boulder', { forward: 1 }, [4.5, 2.6, 1.5, 6], [0.3, 0.8, 1.4, 2.5])
  if (want.includes('wall')) await bend('wall', { forward: -1 }, [6, 2.6, 1, 3], [0.05, 0.15, 0.3, 1.5])
  if (want.includes('drop')) await bend('drop', { air: true }, [7, 3.5, 2, 3], [0.05, 0.25, 0.5, 1.2])
  // a foe right in front: warp next to the nearest one and cut it, then throw a water blast at one
  const nearFoe = async (dist) => {
    const foe = await B(() => window.__bastions.nearestFoe())
    if (!foe) return null
    const yaw = 0.7
    const s = { x: foe.x - Math.sin(yaw) * dist, z: foe.z - Math.cos(yaw) * dist, yaw }
    await B((s) => { window.__bastions.warp(s.x, s.z); window.__bastions.hold({ yaw: s.yaw }) }, s)
    return s
  }
  if (want.includes('hit')) {
    const s = await nearFoe(1.6)
    if (s) {
      await pin(s, 3.2, 1.9, -1.2, 1.6)
      await cuts('hit', s.yaw)
      await settle()
    } else console.log('no foe for the hit picture')
  }
  if (want.includes('impact')) {
    const s = await nearFoe(7)
    if (s) {
      await pin(s, 4, 2.4, -2, 6.5)
      await B((yaw) => window.__bastions.hold({ attack: true, yaw }), s.yaw)
      await sim(0.7)
      await B((yaw) => window.__bastions.hold({ yaw }), s.yaw)
      for (let i = 0; i < 30; i++) {
        const shots = (await B(() => window.__bastions.bendInfo())).shots.length
        if (i > 3 && shots === 0) break
        await sim(1 / 30)
      }
      await snap('impact-a')
      await sim(0.15)
      await snap('impact-b')
      await sim(1.5)
      await snap('impact-c')
    } else console.log('no foe for the impact picture')
  }
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
