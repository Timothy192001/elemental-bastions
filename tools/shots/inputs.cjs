// usage: node inputs.cjs -- look plan Step 55.2: each mode once with each input type, to check nothing broke.
// For every map / mode below and each input (keyboard and mouse, a touch phone, the fake controller hook): start the
// match, then run forward, jump and punch with that input while stepping the sim (advanceSim), and report how far the
// player moved, whether it left the ground, whether a combo started, and any page errors. env PORT, MODES.
const { chromium, devices } = require('playwright')
const RUNS = (process.env.MODES || 'bastions:siege,bastions:conquest,ruined-plain:stand,hollow-citadel:assault').split(',').map((s) => s.split(':'))
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
;(async () => {
  const b = await chromium.launch({ args: ARGS })
  const rows = []
  for (const input of ['keys', 'touch', 'pad']) {
    for (const [map, mode] of RUNS) {
      const ctx = input === 'touch' ? await b.newContext({ ...devices['Pixel 7'], viewport: { width: 844, height: 390 } }) : await b.newContext({ viewport: { width: 1280, height: 800 } })
      const p = await ctx.newPage()
      const errs = []
      p.on('pageerror', (e) => errs.push(e.message))
      await p.addInitScript((a) => {
        localStorage.setItem('eb_tutorial_seen', '1')
        localStorage.setItem('eb_controls_hide', '1')
        localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
        localStorage.setItem('eb_match', JSON.stringify({ map: a.map, mode: a.mode }))
      }, { map, mode })
      await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`, { timeout: 180000 })
      await p.waitForFunction(() => window.__bastions, null, { timeout: 300000 })
      // the menu picks the mode first, then the bastion (Tim, 11 Dec)
      await p.waitForFunction(() => !document.getElementById('menu').hidden, null, { timeout: 180000 })
      await p.evaluate((m) => document.querySelector(`#modes .choice[data-mode="${m}"]`).click(), mode)
      await p.evaluate(() => document.querySelector('#choices .choice[data-faction="earth"]').click())
      await p.click('.ebq-start', { timeout: 60000 })
      await p.waitForFunction(() => window.__bastions.snapshot().state === 'play', null, { timeout: 900000, polling: 250 })
      await p.evaluate(() => { window.__bastions.skipIntro(); window.__bastions.stillFoes(60); window.__bastions.advanceSim(4) })
      const at = () => p.evaluate(() => { const s = window.__bastions.snapshot().player; return { x: s.x, z: s.z, y: s.y } })
      const step = (sec) => p.evaluate((t) => window.__bastions.advanceSim(t), sec)
      const pad = (axes, buttons) => p.evaluate((a) => { const btn = Array(17).fill(false); for (const i of a.buttons) btn[i] = true; window.__bastions.pad({ axes: a.axes, buttons: btn }) }, { axes, buttons })
      const a = await at()
      let maxY = 0
      // run forward 1.5 s
      if (input === 'keys') await p.keyboard.down('w')
      if (input === 'pad') await pad([0, -1, 0, 0], [])
      let stick = null
      if (input === 'touch') {
        const box = await p.locator('#stick').boundingBox().catch(() => null)
        if (box) {
          stick = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
          const c = await p.context().newCDPSession(p)
          await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: stick.x, y: stick.y, id: 1 }] })
          await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: stick.x, y: stick.y - 60, id: 1 }] })
          await step(1.5)
          await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        }
      } else await step(1.5)
      if (input === 'keys') await p.keyboard.up('w')
      if (input === 'pad') await pad([0, 0, 0, 0], [])
      const ran = await at()
      // jump
      if (input === 'keys') await p.keyboard.down(' ')
      if (input === 'pad') await pad([0, 0, 0, 0], [0])
      if (input === 'touch') await p.tap('#btn-jump').catch((e) => errs.push('tap jump ' + e.message))
      for (let i = 0; i < 10; i++) { await step(0.05); maxY = Math.max(maxY, (await at()).y) }
      if (input === 'keys') await p.keyboard.up(' ')
      if (input === 'pad') await pad([0, 0, 0, 0], [])
      await step(1)
      // punch
      if (input === 'keys') await p.keyboard.down('j')
      if (input === 'pad') await pad([0, 0, 0, 0], [2])
      // the Punch button counts while a finger is down: hold a real touch across the step (a tap's down and up
      // would both land before the sim reads it, which a phone's frames never do)
      let tc = null
      if (input === 'touch') {
        const bb = await p.locator('#btn-attack').boundingBox().catch(() => null)
        if (bb) {
          tc = await p.context().newCDPSession(p)
          await tc.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bb.x + bb.width / 2, y: bb.y + bb.height / 2, id: 2 }] })
        } else errs.push('no #btn-attack')
      }
      await step(0.1)
      const punch = await p.evaluate(() => window.__bastions.punchInfo().step)
      if (tc) await tc.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      if (input === 'keys') await p.keyboard.up('j')
      if (input === 'pad') await pad([0, 0, 0, 0], [])
      await step(0.5)
      const row = { input, map, mode: await p.evaluate(() => window.__bastions.snapshot().mode), moved: +Math.hypot(ran.x - a.x, ran.z - a.z).toFixed(2), jumped: +maxY.toFixed(2), punch, errors: errs.slice(0, 3) }
      rows.push(row)
      console.log(JSON.stringify(row))
      await ctx.close()
    }
  }
  const bad = rows.filter((r) => r.errors.length || r.moved < 1 || r.jumped < 0.3 || r.punch < 0)
  console.log(JSON.stringify({ runs: rows.length, bad: bad.length }))
  await b.close()
})().catch((e) => { console.error(e); process.exit(1) })
