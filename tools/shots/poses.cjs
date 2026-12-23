// usage: [T=0.15,0.3,0.45,0.6] node poses.cjs <moves>   -- MASTER_PLAN 8.5: the caster's karate clip for each
// technique, pictured at fixed times after the press (shots/pose-<move>-<n>.png). A fixed page clock makes every
// real frame exactly 1/60 s of game and animation time and stops while a picture is taken, so the poses land
// at the asked times however slow headless Chrome is (the normal loop runs the animation on wall time).
// Skill moves (8.9) as <element>-<wall|control|utility>, e.g. fire-wall,water-control (the skill button).
// The punch-and-kick combo as combo-<element> (attack held: all four hits), e.g. T=0.9,1.05,1.5,1.7 combo-fire.
const { chromium } = require('playwright')
// swaps from the Element Shot on the attack button's list (8.9: shot, jab, signature, technique 1, technique 2)
const moves = { wheel: ['fire', 3], boulder: ['earth', 3], quake: ['earth', 4], blade: ['air', 3], cannon: ['air', 4], daggers: ['water', 3], geyser: ['water', 4], volley: ['fire', 4] }
const want = (process.argv[2] || 'wheel,boulder').split(',')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const mv of want) {
    const combo = mv.startsWith('combo-') ? mv.slice(6) : null
    const kit = !combo && mv.includes('-') ? mv.split('-') : null
    const [el, swaps] = combo ? [combo, 0] : kit ? [kit[0], { wall: 0, control: 1, utility: 2 }[kit[1]]] : moves[mv]
    const p = await b.newPage({ viewport: { width: 700, height: 500 } })
    p.on('pageerror', (e) => console.log('ERR', e.message))
    // a fixed clock: every real frame is exactly 1/60 s of game and animation time, however slow
    await p.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window)
      let fake = 0
      let last = -1
      window.requestAnimationFrame = (cb) => raf((ts) => { if (ts !== last) { last = ts; if (!window.__still) fake += 1000 / 60 } cb(fake) })
    })
    await p.addInitScript(() => { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', damageNumbers: false })) })
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
    await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
    await p.evaluate(() => window.__bastions.openBending(false)) // the older kit's buttons (the player's own are Trial 2's now: every-mode.cjs)
    await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), `${el}`, { timeout: 180000, polling: 200 })
    await p.click('.ebq-start', { timeout: 180000 })
    await p.evaluate(() => window.__bastions.skipIntro())
    await p.addStyleTag({ content: '#hud, .ebc-feed, .ebm-radar, #eb-fps, #touch, #ebf-count, #btn-pause { visibility: hidden !important }' })
    const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
    await frames(10)
    const yaw = 0.9
    await p.evaluate((yaw) => { const B = window.__bastions; B.warpFoe(24, 12); B.warp(24 - Math.sin(yaw) * 9, 12 - Math.cos(yaw) * 9); B.hold({ yaw }); B.stillFoes(20) }, yaw)
    const sx = 24 - Math.sin(yaw) * 9, sz = 12 - Math.cos(yaw) * 9
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw)
    // a three-quarter view from the front right
    // RUN=1: casting on the move (the player runs forward from 0.5 s before the press), seen from the side
    const run = !!process.env.RUN
    if (run) await p.evaluate((a) => window.__bastions.pinCamera(a[0], a[1]), [[sx + fx * 3 + rx * 6, 1.6, sz + fz * 3 + rz * 6], [sx + fx * 3, 1.0, sz + fz * 3]])
    else await p.evaluate((a) => window.__bastions.pinCamera(a[0], a[1]), [[sx + fx * 3.4 + rx * 2.6, 1.7, sz + fz * 3.4 + rz * 2.6], [sx, 1.0, sz]])
    await frames(6)
    for (let i = 0; i < swaps; i++) { await p.evaluate((k) => window.__bastions.act(k ? 'swapSkill' : 'swap'), !!kit); await frames(1) }
    if (run) { await p.evaluate((yaw) => window.__bastions.hold({ yaw, forward: true }), yaw); await frames(30) }
    // the combo: tap attack (one frame down, then up) every 12 frames, so each hit queues the next
    if (combo) await p.evaluate((a) => { let n = 0; const tap = () => { const B = window.__bastions; if (!window.__still) { B.hold({ yaw: a[0], forward: a[1] ? 1 : 0, attack: n % 12 === 0 }); n++ } requestAnimationFrame(tap) }; tap() }, [yaw, run])
    else await p.evaluate((k) => window.__bastions.act(k ? 'skill' : 'art'), !!kit)
    const T = (process.env.T || '0.15,0.3,0.45,0.6').split(',').map(Number)
    let at = 0
    for (let i = 0; i < T.length; i++) {
      await frames(Math.max(1, Math.round((T[i] - at) * 60)))
      at = T[i]
      await p.evaluate(() => { window.__still = true })
      // the combo lunges forward: keep the same three-quarter view on wherever the captain is now
      if (combo) {
        await p.evaluate((a) => { const B = window.__bastions; const q = B.punchInfo(); const [fx, fz, rx, rz] = a; B.pinCamera([q.x + fx * 3.4 + rx * 2.6, 1.7, q.z + fz * 3.4 + rz * 2.6], [q.x, 1.0, q.z]) }, [fx, fz, rx, rz])
        await p.evaluate(() => { window.__still = false }); await frames(1); await p.evaluate(() => { window.__still = true })
      }
      const a = await p.evaluate(() => window.__bastions.sigInfo().action)
      await p.evaluate(() => { window.__still = true })
      await p.screenshot({ path: `shots/pose-${mv}${run ? '-run' : ''}-${i}.png` })
      await p.evaluate(() => { window.__still = false })
      process.stdout.write(`${mv} ${i} ${a}\n`)
    }
    await p.close()
  }
  await b.close()
})()
