// usage: [T=0.15,0.3,0.45,0.6] node poses.cjs <moves>   -- MASTER_PLAN 8.5: the caster's karate clip for each
// technique, pictured at fixed times after the press (shots/pose-<move>-<n>.png). A fixed page clock makes every
// real frame exactly 1/60 s of game and animation time and stops while a picture is taken, so the poses land
// at the asked times however slow headless Chrome is (the normal loop runs the animation on wall time).
// Skill moves (8.9) as <element>-<wall|control|utility>, e.g. fire-wall,water-control (the skill button).
const { chromium } = require('playwright')
// swaps from the Element Shot on the attack button's list (8.9: shot, jab, signature, technique 1, technique 2)
const moves = { wheel: ['fire', 3], boulder: ['earth', 3], quake: ['earth', 4], blade: ['air', 3], cannon: ['air', 4], daggers: ['water', 3], geyser: ['water', 4], volley: ['fire', 4] }
const want = (process.argv[2] || 'wheel,boulder').split(',')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const mv of want) {
    const kit = mv.includes('-') ? mv.split('-') : null
    const [el, swaps] = kit ? [kit[0], { wall: 0, control: 1, utility: 2 }[kit[1]]] : moves[mv]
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
    await p.goto('http://127.0.0.1:47321/', { timeout: 180000 })
    await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click(`#choices .choice[data-faction="${el}"]`, { timeout: 180000 })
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
    await p.evaluate((k) => window.__bastions.act(k ? 'skill' : 'art'), !!kit)
    const T = (process.env.T || '0.15,0.3,0.45,0.6').split(',').map(Number)
    let at = 0
    for (let i = 0; i < T.length; i++) {
      await frames(Math.max(1, Math.round((T[i] - at) * 60)))
      at = T[i]
      await p.evaluate(() => { window.__still = true })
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
