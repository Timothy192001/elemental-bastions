// usage: node kit.cjs <label> [elements]   -- MASTER_PLAN 8.9: the move kit in a real match, one page per
// element. For each move: the foe's health before / after, its stun and height just after, what the kit
// made, Energy spent, and a picture shots/kit-<label>-<element>-<move>.png. Also the ground pound.
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const els = (process.argv[3] || 'fire,water,earth,air').split(',')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  for (const el of els) {
    const p = await b.newPage({ viewport: { width: 960, height: 600 } })
    p.on('pageerror', (e) => errors.push(el + ' pageerror ' + e.message))
    p.on('console', (m) => { if (m.type() === 'error') errors.push(el + ' console ' + m.text()) })
    await p.addInitScript(() => { try { localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('eb_settings', JSON.stringify({ quality: 'medium', damageNumbers: false })) } catch {} })
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
    await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
    await p.waitForFunction(() => document.querySelector('.ebo-mode'), null, { timeout: 600000 }); await p.evaluate(() => { if (document.getElementById('menu')?.dataset.ebo !== 'mode') return; let m = ''; try { m = JSON.parse(localStorage.getItem('eb_match') || '{}').mode || '' } catch {} const c = document.querySelector(`.ebo-mode[data-mode="${m}"]`) || document.querySelector('.ebo-mode.last') || document.querySelector('.ebo-mode'); c.click() }) // mode-first menu (12 Dec)
    await p.click(`#choices .choice[data-faction="${el}"]`, { timeout: 180000 })
    await p.click('.ebq-start', { timeout: 180000 })
    await p.evaluate(() => window.__bastions.skipIntro())
    const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
    await frames(10)
    await p.evaluate(() => window.__bastions.freezeSim(true))
    await p.addStyleTag({ content: '.ebc-feed, .ebm-radar, #eb-fps { visibility: hidden !important }' })
    const B = (fn, a) => p.evaluate(fn, a)
    const sim = (t) => B((t) => window.__bastions.advanceSim(t), t)
    const yaw = 0.9
    const fx = Math.sin(yaw), fz = Math.cos(yaw)
    // place the foe `dist` m ahead, refill Energy, frame the camera from the side
    let foeId = -1
    const setup = async (dist) => {
      // a fresh foe each move (others keep fighting it between moves), tracked by id
      const foe = await B(() => window.__bastions.warpFoe(24, 12, true))
      foeId = foe.id
      const s = { x: foe.x - fx * dist, z: foe.z - fz * dist }
      await B((s) => { window.__bastions.warp(s.x, s.z); window.__bastions.hold({ yaw: 0.9 }) }, s)
      await B(() => window.__bastions.stillFoes(8))
      await B(() => window.__bastions.stillFoes(20))
      await sim(7)
      // the foe may have been beaten by the player's allies in the meantime: take the nearest again, fresh
      foeId = (await B((a) => window.__bastions.warpFoe(a[0], a[1], true), [foe.x, foe.z])).id
      await B(() => window.__bastions.stillFoes(20))
      await B((a) => window.__bastions.pinCamera(a[0], a[1]), [[s.x - fz * 7 - fx * 3, 3.2, s.z + fx * 7 - fz * 3], [s.x + fx * dist * 0.5, 1.2, s.z + fz * dist * 0.5]])
      return s
    }
    const report = async (name, before, snapAt, after) => {
      const k = await B(() => window.__bastions.kitInfo())
      console.log(el, name.padEnd(10), 'button', JSON.stringify(k.buttons), 'foe hp', before.hp.toFixed(0), '->', after ? after.hp.toFixed(0) : 'down',
        'foe y', snapAt ? snapAt.y.toFixed(2) : '-', 'hits', k.hits, 'energy', k.energy.toFixed(0), 'yaw', k.player.yaw.toFixed(2), 'speedK', k.speedK, 'takenK', k.takenK, 'made', JSON.stringify(k.made))
    }
    const shot = async (name) => { await frames(2); await p.screenshot({ path: `shots/kit-${label}-${el}-${name}.png` }) }
    // the attack button: Blast (tap), Blast (charged), Jab
    for (const [name, held, swaps] of [['shot-tap', 0, 0], ['shot-full', 1.2, 0], ['jab', 0, 1]]) {
      await setup(9)
      for (let i = 0; i < swaps; i++) await B(() => { window.__bastions.act('swap'); window.__bastions.advanceSim(1 / 30) })
      const before = await B((id) => window.__bastions.unit(id), foeId)
      if (!before) { console.log(el, 'no foe left'); continue }
      await B(() => { window.__bastions.hold({ yaw: 0.9, ability: true }); window.__bastions.act('art'); window.__bastions.advanceSim(1 / 30) })
      if (held) await sim(held)
      await B(() => { window.__bastions.hold({ yaw: 0.9 }); window.__bastions.advanceSim(1 / 30) })
      await sim(0.12)
      await shot(name)
      await sim(0.2)
      const mid = await B((id) => window.__bastions.unit(id), before.id)
      await sim(1)
      const after = await B((id) => window.__bastions.unit(id), before.id)
      await report(name, before, mid, after)
      for (let i = 0; i < 5 - swaps; i++) if (swaps) await B(() => { window.__bastions.act('swap'); window.__bastions.advanceSim(1 / 30) })
    }
    // the skill button: Wall, control, utility
    for (const [name, swaps, dist] of [['wall', 0, 6], ['control', 1, 8], ['utility', 2, 8]]) {
      await setup(dist)
      for (let i = 0; i < swaps; i++) await B(() => { window.__bastions.act('swapSkill'); window.__bastions.advanceSim(1 / 30) })
      const before = await B((id) => window.__bastions.unit(id), foeId)
      if (!before) { console.log(el, 'no foe left'); continue }
      let hp0 = (await B(() => window.__bastions.kitInfo())).player.hp
      if (name === 'utility' && el === 'water') { await B(() => window.__bastions.setHealth(0.4)); hp0 = (await B(() => window.__bastions.kitInfo())).player.hp }
      await B(() => { window.__bastions.act('skill'); window.__bastions.advanceSim(1 / 30) })
      await sim(el === 'fire' && name === 'control' ? 0.6 : 0.3)
      await shot(name)
      const mid = await B((id) => window.__bastions.unit(id), before.id)
      const k = await B(() => window.__bastions.kitInfo())
      await sim(1.2)
      const after = await B((id) => window.__bastions.unit(id), before.id)
      await report(name, before, mid, after)
      if (name === 'utility') console.log(el, '  utility: hp', hp0.toFixed(0), '->', (await B(() => window.__bastions.kitInfo())).player.hp.toFixed(0), 'speedK at cast', k.speedK, 'takenK at cast', k.takenK)
      for (let i = 0; i < 4 - swaps; i++) if (swaps) await B(() => { window.__bastions.act('swapSkill'); window.__bastions.advanceSim(1 / 30) })
    }
    // the ground pound: jump, double jump, punch, next to the foe
    {
      await setup(2.5)
      const before = await B((id) => window.__bastions.unit(id), foeId)
      if (!before) { console.log(el, 'no foe left'); continue }
      await B(() => { window.__bastions.act('jump'); window.__bastions.advanceSim(1 / 30) })
      await sim(0.3)
      await B(() => { window.__bastions.act('jump'); window.__bastions.advanceSim(1 / 30) })
      await sim(0.2)
      const k0 = await B(() => window.__bastions.kitInfo())
      await B(() => { window.__bastions.hold({ yaw: 0.9, attack: true }); window.__bastions.advanceSim(1 / 30) })
      await B(() => { window.__bastions.hold({ yaw: 0.9 }); window.__bastions.advanceSim(1 / 30) })
      const k1 = await B(() => window.__bastions.kitInfo())
      let t = 0
      while ((await B(() => window.__bastions.kitInfo())).pounding && t < 2) { await sim(0.05); t += 0.05 }
      await sim(0.08)
      await shot('pound')
      const mid = await B((id) => window.__bastions.unit(id), before.id)
      await sim(1)
      const after = await B((id) => window.__bastions.unit(id), before.id)
      console.log(el, '  pound: height at punch', k0.player.y.toFixed(2), 'doubleJumped', k0.player.doubleJumped, 'pounding', k1.pounding, 'fell in', t.toFixed(2), 's')
      await report('pound', before, mid, after)
    }
    await p.close()
  }
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
