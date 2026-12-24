// usage: node spawn-pick.cjs [outDir] -- the Fortress Siege spawn picker (Tim, 13 Dec): the player falls, the card
// lists the held bases, a pick by the hook and one by a real click, the respawn at the picked base, the fallback to
// the furthest. SHOTS=1 takes the card at 844x390 (touch). PORT (default 47322).
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const touch = !!process.env.SHOTS
  const p = await b.newPage(touch ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript(() => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1'); localStorage.setItem('elemental-bases-save-v1', '{"faction":"stone"}')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
    } catch {}
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  const H = (fn, ...a) => p.evaluate(([f, a]) => window.__bastions[f](...a), [fn, a])
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) process.exitCode = 1 }
  await H('fortressPreview', 'fire')
  await H('skipIntro')
  await H('advanceSim', 1)
  let i = await H('assaultInfo')
  ok(i.spawns.join() === 'camp', `at the start only the camp: ${i.spawns}`)
  // take the first line, so a forward spawn opens
  const first = i.zones.filter((z) => z.line === i.line && z.id !== 'throne')
  for (const z of first) {
    await H('warp', z.x, z.z)
    await H('advanceSim', 0.2)
    await H('clearFoes')
    await H('advanceSim', 18)
  }
  i = await H('assaultInfo')
  console.log('spawns', i.spawns, 'line', i.line)
  ok(i.spawns.length >= 2, 'a forward spawn opened')
  await H('hurtPlayer', 99999, 0)
  await H('advanceSim', 0.3)
  i = await H('assaultInfo')
  ok(i.picker, 'the card shows while down')
  const n = await p.locator('#eby-pick button').count()
  ok(n === i.spawns.length + 1, `buttons: Furthest + ${i.spawns.length} (${n})`)
  await H('advanceSim', 0.3)
  i = await H('assaultInfo')
  const det = i.spawnDetail || []
  console.log('detail', JSON.stringify(det))
  ok(det.length === i.spawns.length && det.every((d) => d.toFront >= 0 && ['quiet', 'held', 'contested', 'attack'].includes(d.tone)), 'detail per base')
  const subs = await p.locator('#eby-pick .eby-sub').allTextContents()
  ok(subs.length === n && subs.every((t) => / m|at the fight/.test(t)), `each button says how far: ${subs.join(' | ')}`)
  ok((await p.locator('#eby-pick .eby-dot').count()) === i.spawns.length, 'a dot per base on the strip')
  ok((await p.locator('#eby-pick .eby-best:not([hidden])').count()) === 1, 'one base marked Best')
  if (touch) await p.screenshot({ path: `${out}/spawn-pick.png` })
  // a real click on "The camp" (the second button)
  await p.locator('#eby-pick button').nth(1).click({ force: true })
  i = await H('assaultInfo')
  ok(i.spawnChoice === 'camp', `clicked the camp: ${i.spawnChoice}`)
  await H('advanceSim', 5)
  i = await H('assaultInfo')
  const pos = i.me
  const spot = await p.evaluate(() => window.__bastions.fortFeatures().filter((f) => f.k === 'spawn' && f.side === 'band').map((f) => ({ id: f.id, x: f.x, z: f.z })))
  const near = (id) => { const s = spot.find((q) => q.id === id); return s && pos ? Math.hypot(pos.x - s.x, pos.z - s.z) : 1e9 }
  ok(!i.picker, 'card hidden after the respawn')
  ok(near('camp') < 8, `back at the camp (${near('camp').toFixed(1)} m)`)
  // the pick holds for the next death; then Furthest by key 1
  await H('hurtPlayer', 99999, 0)
  await H('advanceSim', 0.3)
  await p.keyboard.press('Digit1')
  i = await H('assaultInfo')
  ok(i.spawnChoice === null, 'key 1 = Furthest')
  await H('advanceSim', 5)
  const pos2 = (await H('assaultInfo')).me
  const far = i.spawns[i.spawns.length - 1]
  const s2 = spot.find((q) => q.id === far)
  ok(s2 && Math.hypot(pos2.x - s2.x, pos2.z - s2.z) < 8, `back at the furthest, ${far}`)
  ok(!(await H('spawnPick', 'no-such')), 'an unknown base is refused')
  console.log(errors.length ? errors.join('\n') : 'no page errors')
  await b.close()
})()
