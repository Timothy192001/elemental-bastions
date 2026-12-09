// Picture driver template (copy to tools/shots/<feature>.cjs and adapt).
// usage: node <feature>.cjs <label> [subjects]   e.g. node sig.cjs after fire,earth
// Needs the dev server running and a test hook on window (HOOK below) with:
//   skipIntro, freezeSim, advanceSim, hold, act, warp, warpFoe, nearestFoe, pinCamera, and <feature>Info.
// Env: PORT (default 47321), YAW (try another angle), HOOK (default __game).
const { chromium } = require('playwright')
const label = process.argv[2] || 'x'
const HOOK = process.env.HOOK || '__game'
// Per subject: where to stage it, camera [side, up, back, ahead] from the player's facing, picture times (s after the action).
const PLAN = {
  example: { pick: 'fire', at: [30, -8], dist: 6, yaw: 0.9, cam: [6, 0.6, -0.5, 2.8], times: [0.25, 0.7, 1.4, 2.4], hold: true },
}
const want = (process.argv[3] || Object.keys(PLAN).join(',')).split(',')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  for (const name of want) {
    const plan = PLAN[name]
    const p = await b.newPage({ viewport: { width: 960, height: 600 } })
    p.on('pageerror', (e) => errors.push(name + ' pageerror ' + e.message))
    p.on('console', (m) => { if (m.type() === 'error') errors.push(name + ' console ' + m.text()) })
    // skip first-run cards, fix the quality so pictures compare
    await p.addInitScript(() => { try { localStorage.setItem('tutorial_seen', '1') } catch {} })
    await p.goto(`http://127.0.0.1:${process.env.PORT || 47321}/`)
    await p.waitForFunction((h) => window[h], HOOK)
    // --- ADAPT: menu clicks to start a match with plan.pick ---
    // await p.click(`#choices .choice[data-faction="${plan.pick}"]`); await p.click('.start')
    const H = (fn, a) => p.evaluate(([h, src, a]) => new Function('B', 'a', 'return (' + src + ')(B, a)')(window[h], a), [HOOK, fn.toString(), a])
    const frames = (n) => p.evaluate((n) => new Promise((res) => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) }), n)
    await H((B) => B.skipIntro())
    await frames(10) // let the intro / countdown actually end before stepping the sim
    await H((B) => B.freezeSim(true))
    await p.addStyleTag({ content: '#touch, .radar, .feed, #fps { visibility: hidden !important }' })
    // stage: foe at the open spot, player dist back along yaw facing it
    const yaw = process.env.YAW ? +process.env.YAW : plan.yaw
    const foe = plan.at ? await H((B, a) => B.warpFoe(a[0], a[1]), plan.at) : await H((B) => B.nearestFoe())
    const s = { x: foe.x - Math.sin(yaw) * plan.dist, z: foe.z - Math.cos(yaw) * plan.dist }
    await H((B, a) => { B.warp(a.x, a.z); B.hold({ yaw: a.yaw }) }, { ...s, yaw })
    const [side, up, back, ahead] = plan.cam
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw)
    await H((B, a) => B.pinCamera(a[0], a[1]), [
      [s.x + rx * side - fx * back, up + 2, s.z + rz * side - fz * back],
      [s.x + fx * ahead, 1.2, s.z + fz * ahead],
    ])
    await H((B) => B.advanceSim(0.2))
    const hp0 = (await H((B) => B.nearestFoe())).hp
    // --- ADAPT: the action. One-shot presses need an advanceSim after them. ---
    await H((B, a) => { B.hold({ yaw: a.yaw, ability: a.hold }); B.act('art'); B.advanceSim(1 / 30) }, { yaw, hold: !!plan.hold })
    let at = 1 / 30
    for (let i = 0; i < plan.times.length; i++) {
      await H((B, t) => B.advanceSim(t), Math.max(0, plan.times[i] - at))
      at = plan.times[i]
      await frames(2)
      console.log(name, i + 1, JSON.stringify(await H((B) => (B.featureInfo ? B.featureInfo() : null))))
      await p.screenshot({ path: `shots/${label}-${name}-${i + 1}.png` })
    }
    console.log(name, 'foe hp', hp0, '->', (await H((B) => B.nearestFoe())).hp)
    await p.close()
  }
  console.log(JSON.stringify({ label, errors }))
  await b.close()
})()
