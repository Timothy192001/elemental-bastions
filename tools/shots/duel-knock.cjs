// Tim 16 Dec ("both players fall to the ground"): a scripted Duel / Trial (player walks in and punches, blocks every
// fourth second), stepped in sim time; counts each fighter's knockdowns, staggers and the knock of each blow.
// env: MODE trial | duel, EL, FOE, SECS (120)
const { startMatch } = require('./combat-common.cjs')
const mode = process.env.MODE || 'trial'
;(async () => {
  const run = await startMatch({ map: mode === 'trial' ? 'drowned-field' : 'ruined-plain', mode, element: process.env.EL || 'earth', quality: 'low', port: Number(process.env.PORT) || 47461, duel: { foe: process.env.FOE || 'fire', rounds: 3, standoff: false, dojo: null } })
  const { B } = run
  const out = await B(([secs, draw]) => {
    const h = window.__bastions
    if (draw) h.filmLook(true)
    const tally = { me: { downs: 0, stunned: 0, falls: [] }, foe: { downs: 0, stunned: 0, falls: [] } }
    const last = { me: -1, foe: -1 }
    const rounds = []
    let t = 0
    for (let i = 0; i < secs * 10; i++) {
      const d = h.duelInfo()
      if (!d.active) break
      const me = h.unit(d.player.id), foe = h.unit(d.foe.id)
      if (!me || !foe) break
      const yaw = Math.atan2(foe.x - me.x, foe.z - me.z)
      const dist = Math.hypot(foe.x - me.x, foe.z - me.z)
      const guard = Math.floor(t) % 4 === 3
      h.hold({ yaw, forward: dist > 2.2 && !guard ? 1 : 0, attack: !guard, block: guard })
      if (draw) h.frameCost(3, true); else h.advanceSim(0.1)
      t += 0.1
      for (const [k, u] of [['me', me], ['foe', foe]]) {
        const v = h.unit(u.id)
        if (!v) continue
        if (v.downT >= 0 && last[k] < 0) { tally[k].downs++; tally[k].falls.push(+t.toFixed(1)) }
        if (/Death|Knock/.test(v.act || '')) { tally[k].stunned++; if (tally[k].falls.length < 40) tally[k].falls.push(`${t.toFixed(1)}:${v.act}:${d.phase}:alive${v.alive}:hp${Math.round(v.hp)}`) }
        last[k] = v.downT
      }
      const key = `${d.phase} r${d.round} ${d.wins.join('-')}`
      if (rounds[rounds.length - 1]?.k !== key) rounds.push({ k: key, t: +t.toFixed(1), me: me.alive, foe: foe.alive })
    }
    return { t, tally, rounds, react: h.reactInfo ? h.reactInfo() : null }
  }, [Number(process.env.SECS || 120), !!process.env.DRAW])
  console.log(JSON.stringify(out, null, 1))
  console.log('errors', JSON.stringify(run.errors))
  await run.close()
})()
