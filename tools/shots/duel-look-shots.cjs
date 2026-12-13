// Tim 13 Dec: pictures of the Duel's exaggerated fighting (duel-look.ts): the player's combo with its kicks and
// blasts, and the Element Shot, against the Duel's foe, from a fixed side camera. Built game in dist/.
// env: ELEMENT (fire), FOE (water), PORT (47432), QUALITY (high), FRAMES (frames between pictures, 4), N (12),
//      MOVE attack | ability (the held button), LABEL. Output shots/duellook-<label>-<n>.png
const { startMatch } = require('./combat-common.cjs')
;(async () => {
  const el = process.env.ELEMENT || 'fire'
  const run = await startMatch({ element: el, map: 'ruined-plain', mode: 'duel', quality: process.env.QUALITY || 'high', port: 47432, duel: { foe: process.env.FOE || 'water', rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  await page.addStyleTag({ content: '#hud, .ebc-feed, .ebm-radar, #eb-fps, #touch, #ebf-count, #btn-pause, .ebd-hud, [class^="ebd-"] { visibility: hidden !important }' })
  await B(() => window.__bastions.duelSetup({ standoff: false }))
  await B(() => window.__bastions.advanceSim(4))
  const d = await B(() => window.__bastions.duelInfo())
  // bring them face to face, 2.2 m apart, and look from the side
  const yaw = Math.atan2(d.foe.x - d.player.x, d.foe.z - d.player.z)
  const fx = Math.sin(yaw), fz = Math.cos(yaw)
  const px = d.foe.x - fx * 2.2, pz = d.foe.z - fz * 2.2
  await B((a) => { const H = window.__bastions; H.warp(a.px, a.pz); H.stillFoes(60) }, { px, pz })
  const mx = (px + d.foe.x) / 2, mz = (pz + d.foe.z) / 2
  // the ground's height under the camera spot: pin the camera 50 m up, read how far above the ground it is
  const cx = mx - fz * 7, cz = mz + fx * 7
  const g = await B((a) => { const H = window.__bastions; H.pinCamera([a.cx, 50, a.cz], [a.mx, 0, a.mz]); H.frameCost(1); return 50 - H.snapshot().camera.aboveGround }, { cx, cz, mx, mz })
  const label = process.env.LABEL || el
  const move = process.env.MOVE || 'attack'
  await B((a) => { const H = window.__bastions; H.hold({ yaw: a.yaw, [a.move]: true }) }, { yaw, move })
  const N = Number(process.env.N || 12), F = Number(process.env.FRAMES || 4)
  for (let i = 0; i < N; i++) {
    await B((a) => { const H = window.__bastions; H.pinCamera([a.cx, a.g + 2.6, a.cz], [a.mx, a.g + 1.3, a.mz]); return H.frameCost(a.F) }, { mx, mz, cx, cz, g, F })
    await page.screenshot({ path: `shots/duellook-${label}-${i}.png` })
  }
  console.log(JSON.stringify({ errors: run.errors.slice(0, 5), duel: await B(() => window.__bastions.duelInfo()) }))
  await run.close()
})()
