// The loading screen's trailer (Tim 16 Dec: "a visual trailer of the game playing on the screen until everything is
// loaded"): films one shot of the built game frame by frame (each frame one 1/30 s sim step, the visuals on a fixed
// clock, a slow film camera), as JPEGs for tools/shots/trailer-cut.sh. Our own game only.
// usage: npm run build && PHONE=1 VIEW=1280x720 OUT=<dir> SHOT=<name> node tools/shots/trailer.cjs
// SHOT duel-<el>-<foe> (Trial) | clash-<el>-<foe> (Duel on the Ruined Plain) | stand-<el> (Last Stand, wave 4)
// env FRAMES (120), WARM (s of fight before filming, 3), ORBIT (radians a second, 0.12), SIDE (1 | -1), PORT
const { startMatch } = require('./combat-common.cjs')
const fs = require('fs')
;(async () => {
  const shot = process.env.SHOT || 'duel-earth-fire'
  const [kind, el, foe] = shot.split('-')
  const OUT = process.env.OUT
  fs.mkdirSync(OUT, { recursive: true })
  const mode = kind === 'duel' ? 'trial' : kind === 'clash' ? 'duel' : 'stand'
  const map = mode === 'trial' ? 'drowned-field' : 'ruined-plain'
  const run = await startMatch({ element: el, map, mode, quality: process.env.QUALITY || 'medium', port: Number(process.env.PORT || 47480), duel: { foe: foe || 'fire', rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  await page.addStyleTag({ content: 'body > *:not(canvas):not(#app) { visibility: hidden !important } button, #touch, #hud, #vitals, .ebx-brief, #help, .hint, #ebz-btn, #pad-hud, #topbar, #count, .ebf-count, #ebf-call, #radar, #minimap, #killfeed { visibility: hidden !important }' })
  await B((m) => {
    const H = window.__bastions
    H.filmLook(true)
    if (m !== 'stand') H.duelSetup({ standoff: false })
    else H.standWave(4)
  }, mode)
  // fight a little before filming
  await B((a) => {
    const H = window.__bastions
    for (let i = 0; i < a.warm * 10; i++) {
      const d = H.duelInfo()
      if (d.active) {
        const yaw = Math.atan2(d.foe.x - d.player.x, d.foe.z - d.player.z)
        H.hold({ yaw, forward: Math.hypot(d.foe.x - d.player.x, d.foe.z - d.player.z) > 2.2 ? 0.7 : 0, attack: i % 9 < 6, block: i % 9 >= 7 })
        H.duelHeal()
      } else H.hold({ attack: true })
      H.setHealth(1)
      H.advanceSim(0.1)
    }
  }, { warm: Number(process.env.WARM || 3) })
  const FR = Number(process.env.FRAMES || 120)
  const orbit = Number(process.env.ORBIT || 0.12) * Number(process.env.SIDE || 1)
  let cam = null
  for (let f = 0; f < FR; f++) {
    const s = await B((a) => {
      const H = window.__bastions
      const d = H.duelInfo()
      let P, F
      if (d.active) {
        P = d.player
        F = d.foe
        const dist = Math.hypot(F.x - P.x, F.z - P.z)
        const yaw = Math.atan2(F.x - P.x, F.z - P.z)
        const beat = a.f % 50
        H.hold({ yaw, forward: dist > 2.3 && beat < 40 ? 0.7 : 0, attack: beat < 26 || (beat > 30 && beat < 40), block: beat >= 42 })
        if (a.f % 70 === 20) H.act('art')
        if (a.f % 90 === 55) H.act('skill')
        H.duelHeal()
      } else {
        P = H.snapshot().player || { x: 0, z: 0 }
        F = P
        H.hold({ attack: a.f % 40 < 28, yaw: a.f * 0.02 })
        if (a.f % 60 === 15) H.act('art')
      }
      H.setHealth(1)
      if (a.from) H.pinCamera(a.from, a.to)
      H.frameCost(1, true, a.clock)
      const d2 = H.duelInfo()
      return d2.active ? { P: d2.player, F: d2.foe } : { P, F }
    }, { f, clock: 100 + f / 30, from: cam && cam.from, to: cam && cam.to })
    const P = s.P, F = s.F
    const mx = (P.x + F.x) / 2, mz = (P.z + F.z) / 2
    const L = Math.hypot(F.x - P.x, F.z - P.z)
    if (!cam) cam = { mx, mz, L, a: Math.atan2(F.x - P.x, F.z - P.z) + Math.PI / 2 }
    cam.mx += (mx - cam.mx) * 0.08
    cam.mz += (mz - cam.mz) * 0.08
    cam.L += (L - cam.L) * 0.05
    cam.a += orbit / 30
    const r = kind === 'stand' ? 9 : Math.max(3.6, Math.min(7, cam.L * 1.3 + 1.6))
    const from = [cam.mx + Math.sin(cam.a) * r, kind === 'stand' ? 3.2 : 1.55, cam.mz + Math.cos(cam.a) * r]
    const to = [cam.mx, kind === 'stand' ? 1.0 : 1.05, cam.mz]
    cam.from = from
    cam.to = to
    if (f === 0) await B((a) => { const H = window.__bastions; H.pinCamera(a.from, a.to); H.frameCost(1, false, a.clock) }, { from, to, clock: 100 + f / 30 })
    await page.screenshot({ path: `${OUT}/${String(f).padStart(4, '0')}.jpg`, quality: 90, type: 'jpeg', timeout: 240000 })
    if (f % 20 === 0) console.error(`${shot}: frame ${f}/${FR}`)
  }
  console.log(JSON.stringify({ shot, errors: run.errors.slice(0, 5) }))
  await run.close()
})().catch((e) => { console.error(e); process.exit(1) })
