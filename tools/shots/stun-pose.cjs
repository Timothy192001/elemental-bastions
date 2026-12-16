// Tim 16 Dec ("both players fall to the ground"): stun the Trial foe (hook stillFoes) and list the clip its captain
// plays frame by frame; a stun must never play Hit_Knockback (a full fall). env ROOT (dist), PORT
const { startMatch } = require('./combat-common.cjs')
;(async () => {
  const run = await startMatch({ map: 'drowned-field', mode: 'trial', element: 'earth', quality: 'low', port: Number(process.env.PORT || 47491), duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } })
  const r = await run.B(() => {
    const H = window.__bastions
    H.filmLook(true)
    H.duelSetup({ standoff: false })
    H.advanceSim(2.6) // past Hajime
    const id = H.duelInfo().foe.id
    H.stillFoes(0.9)
    const seen = {}
    for (let i = 0; i < 30; i++) {
      H.frameCost(1, false, 50 + i / 30)
      H.advanceSim(1 / 30)
      const u = H.unit(id)
      const k = u.clip || '(none)'
      seen[k] = (seen[k] || 0) + 1
    }
    return { phase: H.duelInfo().phase, seen }
  })
  console.log(JSON.stringify(r), JSON.stringify(run.errors.slice(0, 3)))
  await run.close()
})()
