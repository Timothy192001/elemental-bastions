// Combat depth Step 39: soak runs for the phone and performance pass. Built game in dist/.
// usage: node soak.cjs conquest|stand   env: PORT (47440), MINUTES (conquest, default 10), WAVES (stand, default 10)
// conquest: Bastions, 4 teams of bots plus the player (health kept full, standing at home), MINUTES of game time.
// stand: Last Stand on the Ruined Plain from wave 1 to WAVES (each wave cleared by the hook when it drags on).
// Both print, per minute, the longest any fighter was held stunned in one go (must stay under 3 s), the fighters
// alive, the frame cost of 30 drawn frames, and the page errors at the end.
const { startMatch } = require('./combat-common.cjs')
const what = process.argv[2] || 'conquest'
;(async () => {
  const stand = what === 'stand'
  const run = await startMatch({ element: 'earth', port: Number(process.env.PORT) || 47440, quality: 'medium', ...(stand ? { map: 'ruined-plain', mode: 'stand' } : { map: 'bastions', mode: 'conquest' }) })
  const { B } = run
  let worst = 0
  const rows = []
  if (!stand) {
    const minutes = Number(process.env.MINUTES || 10)
    for (let m = 0; m < minutes; m++) {
      const r = await B(() => {
        const h = window.__bastions
        const s = h.soak(60)
        const c = h.frameCost(30, true)
        return { ...s, ms: +(c.sim + c.visuals + c.render).toFixed(1) }
      })
      worst = Math.max(worst, r.max)
      rows.push(r)
      console.log('min', m + 1, JSON.stringify(r))
      if (r.phase !== 'play') break
    }
  } else {
    const waves = Number(process.env.WAVES || 10)
    for (let n = 1; n <= waves; n++) {
      const r = await B((n) => {
        const h = window.__bastions
        let s = { max: 0 }
        for (let k = 0; k < 6; k++) {
          const one = h.soak(20)
          if (one.max > s.max) s = one
          const info = h.standInfo()
          if (info.wave > n || one.phase !== 'play') break
          if (k === 4) h.clearFoes()
        }
        const c = h.frameCost(30, true)
        const info = h.standInfo()
        return { ...s, wave: info.wave, foes: info.foes, ms: +(c.sim + c.visuals + c.render).toFixed(1) }
      }, n)
      worst = Math.max(worst, r.max)
      rows.push(r)
      console.log('wave', n, JSON.stringify(r))
      if (r.phase !== 'play') break
    }
  }
  console.log(JSON.stringify({ what, worstHeld: worst, underThree: worst < 3, errors: run.errors }))
  await run.close()
})()
