// usage: node siege-climb.cjs [outDir] -- Fortress Siege 10.9 siege tools by the test hook: a ladder raised by the
// curtain wall is climbed (the player ends inside), an ice bridge crosses the moat, an Earth ramp and an Air updraft
// are made, then the war band left at the wall makes its own tools, climbs, and pushes the ram to the gate.
// Prints assaultInfo().tools / climbing / ram as it goes; pictures when SHOTS=1. QUALITY (default low), PORT
// (default 47322), SECONDS (default 90) of war band time.
const { chromium } = require('playwright')
const out = process.argv[2] || '/tmp'
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text()) })
  await p.addInitScript((q) => {
    try {
      localStorage.setItem('eb_tutorial_seen', '1')
      localStorage.setItem('eb_settings', JSON.stringify({ quality: q, damageNumbers: false }))
    } catch {}
  }, process.env.QUALITY || 'low')
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  const H = (fn, ...a) => p.evaluate(([f, a]) => window.__bastions[f](...a), [fn, a])
  const shot = async (name) => {
    if (!process.env.SHOTS) return
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await p.screenshot({ path: `${out}/10.9-${name}.jpg`, quality: 85 })
  }
  const info = () => H('assaultInfo')
  const me = async () => (await H('snapshot')).player
  console.log('map', await H('fortressPreview', 'water'))
  await H('skipIntro')
  await H('advanceSim', 1)
  const i0 = await info()
  const gate = i0.breaches.find((q) => q.id === 'gate')
  const yard = i0.zones.find((z) => z.id === 'gate-yard')
  await H('assaultLineTo', yard.line)
  const checks = []
  const check = (ok, what) => {
    checks.push(ok)
    console.log(ok ? 'ok  ' : 'FAIL', what)
  }
  // keep the war band out of it for now
  await H('warpBand', gate.x - 60, gate.z - 200)

  // 1. a ladder 26 m east of the gate: raised in 6 s, then climbed by walking into its foot
  await H('warp', gate.x + 26, gate.z - 6)
  await H('advanceSim', 0.3)
  const lad = await H('siegeTool', 'ladder')
  check(!!lad, `ladder made (${lad})`)
  let t = (await info()).tools.find((q) => q.id === lad)
  check(t && !t.ready, 'not ready at once')
  await H('advanceSim', 3)
  await shot('ladder-rising')
  await H('advanceSim', 3.2)
  t = (await info()).tools.find((q) => q.id === lad)
  check(t && t.ready, 'ready after 6 s')
  if (process.env.SHOTS) await H('pinCamera', [t.foot[0] + 12, 10, t.foot[1] - 16], [t.foot[0], 9, gate.z])
  await H('warp', t.foot[0], t.foot[1] - 0.5)
  await H('advanceSim', 0.3)
  await H('hold', { forward: 1, yaw: 0 })
  await H('advanceSim', 2)
  const c1 = (await info()).climbing.find((c) => c.who === 'player')
  check(!!c1, `climbing (${c1 ? `y ${c1.y}` : 'no'})`)
  await shot('ladder-climb')
  await H('advanceSim', 6)
  await H('hold', {})
  await H('advanceSim', 2)
  const in1 = await me()
  check(in1.z > gate.z + 2, `over the wall: z ${in1.z.toFixed(1)} (wall ${gate.z})`)
  await H('pinCamera', null)

  // 2. an ice bridge over the moat (Water), crossed at a walk
  const mz = gate.z - 12
  await H('warp', gate.x + 60, mz - 9)
  await H('advanceSim', 0.3)
  const br = await H('siegeTool', 'bridge')
  check(!!br, `bridge made (${br})`)
  await H('advanceSim', 1.5)
  t = (await info()).tools.find((q) => q.id === br)
  if (process.env.SHOTS) await H('pinCamera', [t.foot[0] + 10, 6, t.foot[1] - 8], [t.foot[0], 1, mz])
  await shot('ice-bridge')
  await H('warp', t.foot[0], t.foot[1] - 0.5)
  await H('advanceSim', 0.3)
  await H('hold', { forward: 1, yaw: 0 })
  await H('advanceSim', 1)
  const c2 = (await info()).climbing.find((c) => c.who === 'player')
  check(!!c2, `on the bridge (${c2 ? `y ${c2.y}` : 'no'})`)
  await H('advanceSim', 3)
  await H('hold', {})
  const in2 = await me()
  check(in2.z > mz + 5, `across the moat: z ${in2.z.toFixed(1)} (moat ${mz})`)
  await H('pinCamera', null)

  // 3. an Earth ramp and an Air updraft further along
  await H('warp', gate.x - 60, gate.z - 14)
  await H('advanceSim', 0.3)
  const rp = await H('siegeTool', 'ramp')
  check(!!rp, `ramp made (${rp})`)
  await H('advanceSim', 2)
  t = (await info()).tools.find((q) => q.id === rp)
  if (process.env.SHOTS) await H('pinCamera', [t.foot[0] + 18, 12, t.foot[1] - 10], [t.foot[0], 6, gate.z])
  await shot('earth-ramp')
  await H('pinCamera', null)
  await H('warp', t.foot[0], t.foot[1] - 0.5)
  await H('advanceSim', 0.3)
  await H('hold', { forward: 1, yaw: 0 })
  await H('advanceSim', 9)
  await H('hold', {})
  const in3 = await me()
  check(in3.z > gate.z + 2, `up the ramp and over: z ${in3.z.toFixed(1)}`)
  await H('warp', gate.x + 100, gate.z - 5)
  await H('advanceSim', 0.3)
  const up = await H('siegeTool', 'updraft')
  check(!!up, `updraft made (${up})`)
  t = (await info()).tools.find((q) => q.id === up)
  await H('warp', t.foot[0], t.foot[1] - 0.5)
  await H('advanceSim', 0.1)
  await H('hold', { forward: 1, yaw: 0 })
  await H('advanceSim', 0.6)
  if (process.env.SHOTS) await H('pinCamera', [t.foot[0] + 14, 10, t.foot[1] - 14], [t.foot[0], 9, gate.z])
  await shot('updraft')
  await H('pinCamera', null)
  await H('advanceSim', 2)
  await H('hold', {})
  const in4 = await me()
  check(in4.z > gate.z + 2, `thrown over by the updraft: z ${in4.z.toFixed(1)}`)

  // 4. the war band at the wall: its own tools, its climbs, the ram
  await H('warp', gate.x + 30, gate.z - 70)
  await H('warpBand', gate.x, gate.z - 40)
  const secs = Number(process.env.SECONDS || 90)
  let over = 0
  let made = 0
  let ramMoved = false
  let r0 = null
  for (let s = 0; s < secs; s += 10) {
    await H('advanceSim', 10)
    const i = await info()
    const g = i.breaches.find((q) => q.id === 'gate')
    const bots = i.bots.filter((q) => q.z > gate.z + 2).length
    made = i.tools.filter((q) => q.by !== 'player' && q.by !== null).length + made
    if (i.ram && !r0) r0 = i.ram
    if (i.ram && r0 && Math.hypot(i.ram.x - r0.x, i.ram.z - r0.z) > 5) ramMoved = true
    over = Math.max(over, bots)
    console.log(`+${s + 10}s gate ${g.hp}/${g.max} | tools ${i.tools.map((q) => `${q.id}${q.ready ? '' : '…'}@${q.foot}`).join(' ')} | climbing ${i.climbing.length} | inside ${bots}/${i.bots.length} | ram ${i.ram ? `${i.ram.x},${i.ram.z} p${i.ram.pushers}` : '-'}`)
  }
  // the first tool comes once soldiers have stood at a part a while: only checked on a run of 50 s or more
  if (secs >= 50) check(made > 0, 'the war band made tools')
  check(over > 0, `war band soldiers over the wall (${over})`)
  check(ramMoved || !(await info()).breaches.find((q) => q.id === 'gate').alive, 'the ram rolled (or the gate is down)')
  console.log('looks', JSON.stringify((await info()).looks))
  console.log(checks.every(Boolean) ? 'ALL OK' : 'CHECK FAILED')
  console.log(errors.length ? errors.slice(0, 10).join('\n') : '0 errors')
  await b.close()
})()
