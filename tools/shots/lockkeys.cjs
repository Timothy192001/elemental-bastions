// Look plan Step 40 check: the lock-on keys in a real page. Two foes stand in front of the player; Tab locks the one
// nearest the view's centre, B / X (right / left on screen; Z opens the move wheel) switch to the other and back, Tab lets go. Prints lockInfo after each press and
// PASS / FAIL per check.
// usage: node lockkeys.cjs      env: PORT (default 47321), LOADWAIT (s to wait for play, default 600)
const { chromium } = require('playwright')

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  p.setDefaultTimeout(600000)
  const errors = []
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  await p.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', fightStance: 'manual' }))
    localStorage.setItem('eb_match', JSON.stringify({ map: 'bastions', mode: 'siege' }))
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
  await p.waitForFunction(() => window.__bastions)
  // the mode-first menu (merged from main): pick the side through the hook
  await p.waitForFunction((e) => !!window.__bastions && window.__bastions.menuSide(e), 'earth', { timeout: 600000, polling: 200 })
  await p.click('.ebq-start')
  await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: +(process.env.LOADWAIT || 600) * 1000, polling: 500 })
  const B = (f, a) => p.evaluate(f, a)
  await B(() => window.__bastions.skipIntro())
  // the player at a quiet spot facing +z; two foes 6 m ahead, 3 m either side
  await B(() => {
    const b = window.__bastions
    b.warp(-60, -30)
    b.hold({ yaw: 0 })
    b.placeBots('fire', [[-63, -24, Math.PI], [-57, -24, Math.PI]])
    b.stillFoes(3600, true)
  })
  await B(() => window.__bastions.advanceSim(0.5))
  console.log(JSON.stringify(await B(() => {
    const b = window.__bastions
    return { flow: b.flow(), foe: b.nearestFoe(), player: b.snapshot().player && { x: b.snapshot().player.x, z: b.snapshot().player.z } }
  })))
  const info = () => B(() => window.__bastions.lockInfo())
  const press = async (key) => {
    await p.keyboard.press(key)
    // real frames, so the key goes through the input like in play
    await p.evaluate(() => new Promise((res) => { let i = 0; const f = () => { if (++i >= 10) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }))
    const i = await info()
    console.log(key, JSON.stringify({ stance: i.stance, held: i.held, target: i.target, x: i.x && +i.x.toFixed(1), z: i.z && +i.z.toFixed(1) }))
    return i
  }
  const checks = []
  const check = (name, ok) => { checks.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name) }
  const a = await press('Tab')
  check('Tab locks a foe', a.held && a.target >= 0)
  // B switches right, X left (on screen): from the first target one of them reaches the other foe, the other comes back
  const x1 = await press('b')
  const [toOther, back] = x1.target !== a.target ? ['b', 'x'] : ['x', 'b']
  const b = x1.target !== a.target ? x1 : await press(toOther)
  check(`${toOther.toUpperCase()} switches to the foe on that side`, b.target >= 0 && b.target !== a.target)
  const c = await press(back)
  check(`${back.toUpperCase()} switches back`, c.target === a.target)
  const d = await press('Tab')
  check('Tab lets go', !d.held && d.target < 0)
  console.log(JSON.stringify({ errors }))
  await browser.close()
  process.exit(checks.every(Boolean) && errors.length === 0 ? 0 : 1)
})()
