// Trial mode pictures (Tim 16 Dec): the Drowned Field from a few fixed cameras and the two fighters close up.
// Built game in dist/ (or ROOT). env: ELEMENT (fire), FOE (water), PORT (47436), QUALITY (high), LABEL.
// Output shots/trial-<label>-<view>.png
const { startMatch } = require('./combat-common.cjs')
;(async () => {
  const el = process.env.ELEMENT || 'fire'
  const run = await startMatch({ element: el, map: 'drowned-field', mode: 'trial', quality: process.env.QUALITY || 'high', port: 47436, duel: { foe: process.env.FOE || 'water', rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  const label = process.env.LABEL || el
  await B(() => window.__bastions.duelSetup({ standoff: false }))
  await B(() => window.__bastions.advanceSim(3))
  const d = await B(() => window.__bastions.duelInfo())
  const info = await B(() => ({ map: window.__bastions.mapInfo?.(), mode: window.__bastions.snapshot().mode }))
  const ground = async (x, z) => B((a) => { const H = window.__bastions; H.pinCamera([a.x, 60, a.z], [a.x + 0.01, 0, a.z]); H.frameCost(1); return 60 - H.snapshot().camera.aboveGround }, { x, z })
  const mx = (d.player.x + d.foe.x) / 2, mz = (d.player.z + d.foe.z) / 2
  const g = await ground(mx, mz)
  const views = {
    wide: [[0, g + 14, -34], [0, g, 6]],
    low: [[-14, g + 2.2, -6], [mx, g + 1.2, mz]],
    close: [[mx, g + 1.8, mz - 3.6], [mx, g + 1.4, mz]],
    torii: [[9, g + 3, 18], [0, g + 3, 30]],
  }
  for (const [name, [from, to]] of Object.entries(views)) {
    await B((a) => { const H = window.__bastions; H.pinCamera(a.from, a.to); return H.frameCost(6) }, { from, to })
    await page.waitForTimeout(300)
    await B(() => window.__bastions.frameCost(2))
    await page.screenshot({ path: `shots/trial-${label}-${name}.png`, timeout: 180000 })
  }
  // the fight from the side, a few frames apart
  await B((a) => { const H = window.__bastions; H.hold({ yaw: Math.atan2(a.fx - a.px, a.fz - a.pz), attack: true }) }, { px: d.player.x, pz: d.player.z, fx: d.foe.x, fz: d.foe.z })
  for (let i = 0; i < 3; i++) {
    await B((a) => { const H = window.__bastions; H.pinCamera([a.mx, a.g + 2.4, a.mz - 7], [a.mx, a.g + 1.2, a.mz]); return H.frameCost(20) }, { mx, mz, g })
    await page.screenshot({ path: `shots/trial-${label}-fight${i}.png`, timeout: 180000 })
  }
  console.log(JSON.stringify({ errors: run.errors.slice(0, 8), info, cost: await B(() => window.__bastions.frameCost(10)), duel: await B(() => window.__bastions.duelInfo()) }))
  await run.close()
})()
