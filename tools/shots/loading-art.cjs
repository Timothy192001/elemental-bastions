// The loading screen's art (Tim 16 Dec, load-plan.ts): stills of two Trial captains fighting, from the game itself.
// usage: npm run build && PHONE=1 VIEW=1280x720 OUT=<dir> EL=earth FOE=fire [SIDE=-1] [N=14] node tools/shots/loading-art.cjs
// (PHONE=1 hides the bars over the fighters); pick four, then make public/loading/fight-1..4.jpg from them.
const { startMatch } = require('./combat-common.cjs')
;(async () => {
  const el = process.env.EL || 'earth', foe = process.env.FOE || 'fire', mode = process.env.MODE || 'trial'
  const run = await startMatch({ element: el, map: mode === 'trial' ? 'drowned-field' : 'bastions', mode, quality: 'high', port: Number(process.env.PORT || 47470), duel: { foe, rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  await page.addStyleTag({ content: 'button, #touch, #hud, #vitals, .ebx-brief, #help, .hint, #ebz-btn, #pad-hud { visibility: hidden !important }' })
  await B(() => window.__bastions.duelSetup({ standoff: false }))
  await B(() => { document.querySelectorAll('#hud, .ebx-brief, #help, .hint, #touch').forEach((e) => (e.style.visibility = 'hidden')) })
  await B(() => window.__bastions.advanceSim(2.5))
  const side = Number(process.env.SIDE || 1)
  for (let i = 0; i < Number(process.env.N || 10); i++) {
    const d = await B((a) => {
      const H = window.__bastions
      const d0 = H.duelInfo()
      const yaw = Math.atan2(d0.foe.x - d0.player.x, d0.foe.z - d0.player.z)
      H.hold({ attack: a.i % 3 !== 2, block: a.i % 3 === 2, forward: Math.hypot(d0.foe.x - d0.player.x, d0.foe.z - d0.player.z) > 2.2 ? 0.6 : 0, yaw })
      if (a.i % 4 === 1) H.act('art')
      H.advanceSim(0.35 + (a.i % 2) * 0.2)
      H.setHealth(1)
      return H.duelInfo()
    }, { i })
    const P = d.player, F = d.foe
    if (Math.hypot(F.x - P.x, F.z - P.z) > 3.2) { console.log('skip', i); continue }
    const mx = (P.x + F.x) / 2, mz = (P.z + F.z) / 2
    const L = Math.hypot(F.x - P.x, F.z - P.z) || 1
    const nx = (-(F.z - P.z) / L) * side, nz = ((F.x - P.x) / L) * side
    const back = (F.x - P.x) / L, backz = (F.z - P.z) / L
    const dist = Math.max(3.3, L * 1.25)
    const from = [mx + nx * dist - back * 0.8, 1.65, mz + nz * dist - backz * 0.8]
    const to = [mx, 1.1, mz]
    await B((a) => { const H = window.__bastions; H.pinCamera(a.from, a.to); H.freezeSim(true); return H.frameCost(4) }, { from, to })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${process.env.OUT}/${mode}-${el}-${foe}-${i}.jpg`, quality: 88, type: 'jpeg', timeout: 240000 })
    await B(() => { window.__bastions.freezeSim(false) })
    console.log('shot', i, L.toFixed(2))
  }
  console.log(JSON.stringify({ errors: run.errors.slice(0, 5) }))
  await run.close()
})().catch((e) => { console.error(e); process.exit(1) })
