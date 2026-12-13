// Combat depth Step 2: the combat lab. Starts a Siege match on the Bastions map (built game in dist/, run
// `npm run build` first), clears the field (`labQuiet`), stands a practice dummy in front of the player and plays
// scripted sequences, printing `combatInfo()` after each. Later steps add their own sequences here.
// usage: node tools/shots/combat-lab.cjs [sequence ...]   (default: all)
// env: PORT (default 47430), PHONE=1 (844x390 touch phone), ELEMENT (player, default earth), FOE (dummy, default fire)
const { startMatch } = require('./combat-common.cjs')

const ELEMENT = process.env.ELEMENT || 'earth'
const FOE = process.env.FOE || 'fire'
const want = process.argv.slice(2)

const brief = (i) => ({
  t: i.t,
  player: i.player && { y: i.player.y, awakened: i.player.awakened, lastBreath: i.player.lastBreath, hp: i.player.hp, balance: i.player.balance, surge: i.player.surge, stunT: i.player.stunT, airborne: i.player.airborne, blocking: i.player.blocking },
  target: i.target && { id: i.target.id, grey: i.target.grey, hp: i.target.hp, balance: i.target.balance, aura: i.target.aura, stunT: i.target.stunT, blocking: i.target.blocking, airborne: i.target.airborne },
  lastParry: i.lastParry,
  comboHits: i.comboHits,
})

// each sequence: a name and a function (h = window.__bastions inside the page) returning what to print
const SEQUENCES = {
  // Step 3: the combat runner picks the dummy in front as the target, and drops it when the camera turns away
  'target': async (B) => {
    const d = await B((foe) => window.__bastions.spawnDummy(foe, 'stand'), FOE)
    await B(() => window.__bastions.advanceSim(0.2))
    const ahead = await B(() => window.__bastions.fightInfo().target)
    await B(() => { window.__bastions.hold({ yaw: Math.PI }); window.__bastions.advanceSim(0.2) })
    const away = await B(() => window.__bastions.fightInfo().target)
    await B(() => { window.__bastions.hold({ yaw: 0 }); window.__bastions.advanceSim(0.2) })
    return { info: await B(() => window.__bastions.combatInfo()), dummy: d.id, targetAhead: ahead, targetLookingAway: away, pass: ahead === d.id && away === -1 }
  },
  // lights into a dummy that holds block the whole time
  'lights-on-block': async (B) => {
    await B((foe) => window.__bastions.spawnDummy(foe, 'block'), FOE)
    await B(() => { for (let i = 0; i < 9; i++) window.__bastions.press('light', 0.1 + i * 0.7) })
    await B(() => window.__bastions.advanceSim(7))
    return B(() => {
      const h = window.__bastions
      const info = h.combatInfo()
      const log = h.combatLog(true)
      return { info, blocked: log.filter((e) => e.kind === 'blocked').length, hits: log.filter((e) => e.kind === 'hit').length }
    })
  },
  // a dummy that swings every 2 s (first at 1 s; the blow lands 0.18 s into the swing): block pressed 0.05 s and
  // 0.12 s before the blow (parries), not at all (a hit), and 0.3 s early and held (a block)
  'parry-timing': async (B) => {
    await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'attack2s', 2.2) }, FOE)
    await B(() => {
      const h = window.__bastions
      const land = (n) => 1 + n * 2 + 0.18
      h.press('block', land(0) - 0.05, 0.3)
      h.press('block', land(1) - 0.12, 0.3)
      h.press('block', land(3) - 0.3, 0.6)
    })
    await B(() => window.__bastions.advanceSim(8))
    return B(() => {
      const h = window.__bastions
      const info = h.combatInfo()
      const log = h.combatLog(true).filter((e) => e.kind !== 'swing')
      return { info, events: log.map((e) => `${e.t}s ${e.kind}${e.note ? ' ' + e.note : ''}${e.pressAgo !== undefined ? ' press ' + e.pressAgo + 's before' : ''}${e.dmg !== undefined ? ' dmg ' + e.dmg : ''}`) }
    })
  },
  // Step 5: Earth lights on a blocking captain dummy until its balance breaks; how many, and how long broken
  // Step 5: Earth lights (a press every 0.3 s: the 4-hit combo over and over) on a captain dummy until its Balance breaks,
  // standing (clean hits) and blocking (60% each); how many lights, and the broken time
  'balance-break': async (B) => {
    const out = {}
    for (const how of ['stand', 'block']) {
      const d = await B((a) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(a.foe, a.how, 2.2, 2000) }, { foe: FOE, how })
      out[how] = await B((id) => {
        const h = window.__bastions
        let brokeAt = -1
        let brokenLen = 0
        for (let k = 0; k < 300 && brokeAt < 0; k++) {
          h.hold({ yaw: 0 })
          if (k % 3 === 0) h.press('light', 0.02)
          h.advanceSim(0.1)
          const b = h.fightInfo().bal[id]
          if (b && b.broken > 0) {
            brokeAt = h.combatInfo().t
            brokenLen = b.broken
          }
        }
        h.hold({ yaw: 0 })
        const log = h.combatLog(false)
        let len = 0
        for (let k = 0; k < 40; k++) {
          h.advanceSim(0.1)
          const b = h.fightInfo().bal[id]
          if (!b || b.broken <= 0) break
          len += 0.1
        }
        const after = h.fightInfo().bal[id]
        h.combatLog(true)
        return { lights: log.filter((e) => (e.kind === 'blocked' || e.kind === 'hit') && e.on === id).length, broke: brokeAt >= 0, brokenLen, brokenSeen: +len.toFixed(1), barAfter: after && after.v }
      }, d.id)
    }
    return { info: await B(() => window.__bastions.combatInfo()), ...out }
  },
  // Step 7: a dodge 0.08 s before the dummy's blow is perfect (COUNTER READY), 0.3 s before is not
  'perfect-dodge': async (B) => {
    await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'attack2s', 2.2) }, FOE)
    await B(() => { window.__bastions.press('dodge', 1.18 - 0.08); window.__bastions.press('dodge', 3.18 - 0.3) })
    await B(() => window.__bastions.advanceSim(4))
    return B(() => {
      const h = window.__bastions
      const info = h.combatInfo()
      const log = h.combatLog(true).filter((e) => e.kind !== 'swing')
      return { info, events: log.map((e) => `${e.t}s ${e.kind}${e.note ? ' ' + e.note : ''}`), fight: h.fightInfo().last }
    })
  },
  // Step 8: hit by the dummy, then dodge 0.1 s later: Shed Step (a husk, blink behind it, a pip spent)
  'shed': async (B) => {
    const d = await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'attack2s', 2.2) }, FOE)
    await B(() => window.__bastions.press('dodge', 1.18 + 0.1))
    await B(() => window.__bastions.advanceSim(1.32))
    return B((d) => {
      const h = window.__bastions
      const info = h.combatInfo()
      const log = h.combatLog(true).filter((e) => e.kind !== 'swing')
      const p = info.player
      const t = info.target
      // the player should now be on the far side of the dummy from where it started (it spawned at z + 2.2)
      return { info, events: log.map((e) => `${e.t}s ${e.kind}`), playerZ: p.z, dummyZ: t && t.z, behind: !!t && p.z > t.z, spawnedZ: d.z }
    }, d)
  },
  // Step 11: an Earth heavy tapped just before the dummy's blow: its armour takes the blow, the heavy still lands
  'heavy-armour': async (B) => {
    await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'attack2s', 2.2, 2000) }, FOE)
    await B(() => window.__bastions.press('heavy', 0.9, 0.05))
    await B(() => window.__bastions.advanceSim(2))
    return B(() => {
      const h = window.__bastions
      const info = h.combatInfo()
      const log = h.combatLog(true).filter((e) => e.kind !== 'swing')
      return { info, events: log.map((e) => `${e.t}s ${e.kind}${e.note ? ' ' + e.note : ''}${e.dmg !== undefined ? ' dmg ' + e.dmg : ''}`) }
    })
  },
  // Step 21: a Fire dummy casts Lightning at the player (6 m); the player jumps into it and presses heavy: the bolt
  // is caught and goes back into the dummy. Then the same on the ground with no heavy: the player is hit.
  'redirect': async (B) => {
    const d = await B(() => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy('fire', 'stand', 6, 3000, 'samurai') })
    return B((id) => {
      const h = window.__bastions
      const pick = () => h.combatLog(true).filter((e) => ['hit', 'redirect', 'blocked'].includes(e.kind)).map((e) => `${e.t}s ${e.kind} by ${e.by} on ${e.on}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      const p0 = h.snapshot().player.hp
      const cast = h.labCast(id)
      h.press('jump', 0.25, 0.05)
      h.press('heavy', 0.45, 0.05)
      h.advanceSim(1.5)
      const air = pick()
      const p1 = h.snapshot().player.hp
      h.advanceSim(2)
      h.labCast(id)
      h.advanceSim(1.5)
      const ground = pick()
      return { cast, dummy: id, air, hpAfterAir: [p0, p1], ground, hpAfterGround: h.snapshot().player.hp, info: h.combatInfo() }
    }, d.id)
  },
  // Step 19 (ELEMENT=fire for steam, earth for shatter; FOE=water so the dummy is a foe): a Water hit (labStrike
  // stands in for a Water ally) then the player's light = STEAM x1.5 (compare the plain light first); an ice hit
  // on a soaked foe = FREEZE, then the player's heavy = SHATTER
  'reactions': async (B) => {
    const d = await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 2.0, 3000, 'samurai') }, FOE)
    return B((id) => {
      const h = window.__bastions
      const pick = () => h.combatLog(true).filter((e) => ['hit', 'reaction', 'aura', 'heavy-start'].includes(e.kind)).map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      h.press('light', 0.05)
      h.advanceSim(1.6)
      const plain = pick()
      // the player's own aura runs out first (4 s), so each test starts clean
      h.advanceSim(4.5)
      const soak = h.labStrike(id, 'water', false, 1)
      h.advanceSim(1.1)
      h.press('light', 0.05)
      h.advanceSim(1.6)
      const steam = pick()
      h.advanceSim(4.5)
      h.labStrike(id, 'water', false, 1)
      h.advanceSim(1.1)
      const ice = h.labStrike(id, 'water', true, 1)
      h.press('heavy', 0.05, 0.05)
      h.advanceSim(1.5)
      const shatter = pick()
      return { plain, soak, steam, ice, shatter, info: h.combatInfo() }
    }, d.id)
  },
  // Step 18: one light on a dummy, then the target's aura (run once per ELEMENT: fire scorched, water soaked, earth
  // dusted, air none); then the player stands in rain for 1 s (soaked by the world)
  'aura': async (B) => {
    await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 2.0, 3000, 'samurai') }, FOE)
    return B(() => {
      const h = window.__bastions
      h.press('light', 0.05)
      h.advanceSim(0.7)
      const afterHit = h.combatInfo().target?.aura
      const log = h.combatLog(true).filter((e) => e.kind === 'aura' || e.kind === 'hit').map((e) => `${e.t}s ${e.kind}${e.note ? ' ' + e.note : ''}`)
      h.weather('rain')
      h.advanceSim(1)
      const rain = h.combatInfo().target?.aura
      h.weather('clear')
      return { afterHit, log, rain, info: h.combatInfo() }
    })
  },
  // Step 23: the Surge meter: 4 lights on a standing dummy (+4 each), then a tap (1 segment: strike), then the meter
  // set to 300 by more hits is not needed: labSurge(v) sets it; a tap with 3 = ultimate, a hold 0.6 s = awaken
  'surge': async (B) => {
    await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 2.0, 3000, 'samurai') }, FOE)
    return B(() => {
      const h = window.__bastions
      const s0 = h.combatInfo().player.surge
      for (let i = 0; i < 4; i++) h.press('light', 0.05 + i * 0.45, 0.12)
      h.advanceSim(2.4)
      const s1 = h.combatInfo().player.surge
      const pick = () => h.combatLog(true).filter((e) => ['surge', 'surge-strike', 'empower', 'ultimate', 'awaken', 'hit', 'blocked', 'wall-splat', 'crumple'].includes(e.kind)).map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      pick()
      h.press('surge', 0.3, 0.1)
      h.advanceSim(1.6)
      const tap1 = pick()
      const s2 = h.combatInfo().player.surge
      h.labSurge(300)
      h.press('surge', 0.3, 0.7)
      h.advanceSim(1.2)
      const hold3 = pick()
      return { s0, s1, s2, tap1, hold3, info: h.combatInfo() }
    })
  },
  // Step 24: Surge Strike into a wall (a tree / rock / wall collider behind the dummy): wall splat, then 3 lights
  // juggle it; a Surge Strike on a blocking dummy (blocked: safe, the striker slides back); an Empowered technique
  // (Surge held as the move starts: free, x1.4) against the same technique plain
  'surge-strike': async (B) => {
    const d = await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 2.0, 3000, 'samurai') }, FOE)
    const wall = await B((id) => window.__bastions.labNearWall(id), d.id)
    return B(([id, w]) => {
      const h = window.__bastions
      if (w) h.hold({ yaw: w.yaw })
      const pick = () => h.combatLog(true).filter((e) => ['surge-strike', 'surge-blocked', 'empower', 'wall-splat', 'crumple', 'hit', 'blocked', 'juggle', 'launch'].includes(e.kind)).map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      h.labSurge(100)
      h.press('surge', 0.05, 0.1)
      for (let i = 0; i < 3; i++) h.press('light', 0.55 + i * 0.28, 0.1)
      h.advanceSim(2.6)
      const splat = pick()
      const u = h.unit(id)
      return { wall: w, splat, foe: u && { hp: u.hp, y: u.y }, surge: h.combatInfo().player.surge, info: h.combatInfo() }
    }, [d.id, wall])
  },
  'surge-block': async (B) => {
    await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'block', 2.0, 3000, 'samurai') }, FOE)
    return B(() => {
      const h = window.__bastions
      const pick = () => h.combatLog(true).filter((e) => ['surge-strike', 'surge-blocked', 'hit', 'blocked', 'broken'].includes(e.kind)).map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      const before = h.combatInfo()
      h.labSurge(100)
      h.press('surge', 0.05, 0.1)
      h.advanceSim(1.2)
      const after = h.combatInfo()
      return { log: pick(), foeBalance: [before.target && before.target.balance, after.target && after.target.balance], playerZ: [before.player.z, after.player.z], info: after }
    })
  },
  'empower': async (B) => {
    await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 6, 3000, 'samurai') }, FOE)
    return B(() => {
      const h = window.__bastions
      const pick = () => h.combatLog(true).filter((e) => ['empower', 'hit', 'surge'].includes(e.kind)).map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      h.labSurge(100)
      const e0 = h.kitInfo ? h.kitInfo().energy : null
      h.labMove('attack', 'tech1')
      h.advanceSim(2.5)
      const plain = pick()
      h.advanceSim(3)
      h.press('surge', 0.05, 0.5)
      h.advanceSim(0.2)
      h.labMove('attack', 'tech1')
      h.advanceSim(2.5)
      const emp = pick()
      return { plain, emp, surge: h.combatInfo().player.surge, e0, info: h.combatInfo() }
    })
  },
  // Step 25: the player's Ultimate (meter set to 300, tap Surge) on a captain dummy 3 m ahead: the flash, the cinematic
  // and the blow (30% of its health); run once per ELEMENT. Then the same with the dummy dodging in the flash: a miss.
  'ultimate': async (B) => {
    const d = await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 3, 3000, 'samurai') }, FOE)
    return B((id) => {
      const h = window.__bastions
      const pick = () => h.combatLog(true).filter((e) => ['ultimate', 'ultimate-miss', 'ultimate-end', 'hit'].includes(e.kind)).map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      h.labSurge(300)
      const hp0 = h.unit(id).hp
      h.press('surge', 0.05, 0.1)
      const ys = []
      for (let i = 0; i < 30; i++) {
        h.advanceSim(0.1)
        ys.push(+(h.combatInfo().player.y ?? 0).toFixed(1))
      }
      const log = pick()
      const hp1 = h.unit(id) ? h.unit(id).hp : 0
      return { log, foeHp: [hp0, hp1], surge: h.combatInfo().player.surge, playerY: ys.join(' '), info: h.combatInfo() }
    }, d.id)
  },
  // Step 26: hold Surge with 3 segments = Awakening; three lights on a blocking Fire dummy leave grey health on it;
  // then the dummy's Lightning hits the player: the dummy gets its grey health back
  'awaken': async (B) => {
    const d = await B(() => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy('fire', 'block', 2.0, 3000, 'samurai') })
    return B((id) => {
      const h = window.__bastions
      const pick = () => h.combatLog(true).filter((e) => ['awaken', 'awaken-end', 'blocked', 'hit', 'grey', 'grey-back'].includes(e.kind)).map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      h.labSurge(300)
      h.press('surge', 0.05, 0.7)
      h.advanceSim(0.9)
      for (let i = 0; i < 3; i++) h.press('light', 0.05 + i * 0.45, 0.12)
      h.advanceSim(1.8)
      const a = h.combatInfo()
      const greyAfterBlocks = { foeHp: a.target && a.target.hp, grey: h.unit(id) ? null : null }
      const log1 = pick()
      h.labCast(id)
      h.advanceSim(1.5)
      const b = h.combatInfo()
      return { log1, log2: pick(), awakened: a.player.awakened, greyBefore: a.target && a.target.grey, hpBefore: a.target && a.target.hp, greyAfter: b.target && b.target.grey, hpAfter: b.target && b.target.hp, info: b }
    }, d.id)
  },
  // Step 27: Last Breath: at 25% health with an empty meter, hold Surge: 25% of the dummy's health; holding again does
  // nothing (once a match). On a blocking dummy it is blocked and comes back after 12 s.
  'last-breath': async (B) => {
    const d = await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 2.0, 3000, 'samurai') }, FOE)
    const r1 = await B((id) => {
      const h = window.__bastions
      const pick = () => h.combatLog(true).filter((e) => ['ultimate', 'ultimate-end', 'ultimate-miss', 'hit', 'blocked'].includes(e.kind)).map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      h.labSurge(0)
      h.setHealth(0.25)
      h.advanceSim(0.2)
      const ready = h.combatInfo().player.lastBreath
      h.press('surge', 0.05, 0.7)
      h.advanceSim(2.4)
      const landed = pick()
      h.setHealth(0.25)
      h.press('surge', 0.05, 0.7)
      h.advanceSim(2)
      return { ready, landed, again: pick(), readyAfter: h.combatInfo().player.lastBreath }
    }, d.id)
    return { ...r1, info: await B(() => window.__bastions.combatInfo()) }
  },
  // Step 28: Ending Strikes: break a captain dummy, tap light: 35% of its health, +30 Surge, a Shed pip back, the
  // break ends; then a soldier: knocked down, heavy within 2 m = Grounded Finish (it dies)
  'ending': async (B) => {
    const d = await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 2.2, 3000, 'samurai') }, FOE)
    const cap = await B((id) => {
      const h = window.__bastions
      const pick = () => h.combatLog(true).filter((e) => ['ending', 'hit'].includes(e.kind)).map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      h.labSurge(100)
      h.hold({ yaw: 0 })
      const broke = h.labBreak(id)
      h.advanceSim(0.1)
      const before = h.fightInfo().bal[id]
      const hp0 = h.unit(id).hp
      h.press('light', 0.02, 0.1)
      h.advanceSim(1.6)
      const after = h.fightInfo().bal[id]
      return { broke, brokenBefore: before && before.broken, brokenAfter: after && after.broken, hp: [hp0, h.unit(id).hp], surge: h.combatInfo().player.surge, log: pick() }
    }, d.id)
    const sol = await B((foe) => {
      const h = window.__bastions
      const f = h.labSoldier(foe, 1.5)
      if (!f) return { none: true }
      h.labDown(f.id)
      h.hold({ yaw: 0 })
      h.press('heavy', 0.02, 0.1)
      h.advanceSim(1)
      const u = h.unit(f.id)
      return { id: f.id, kind: f.kind, alive: u ? u.alive : false, log: h.combatLog(true).filter((e) => e.kind === 'ending' || e.kind === 'hit').map((e) => `${e.t}s ${e.kind} ${e.note || ''}`) }
    }, FOE)
    return { cap, sol, info: await B(() => window.__bastions.combatInfo()) }
  },
  // Step 31: perils: each kind from a peril dummy, answered wrong (block) and right (jump / sidestep / Read Counter)
  'peril': async (B) => {
    const out = {}
    const cases = [
      ['thrust', 'block'], ['thrust', 'sidestep'], ['thrust', 'forward'],
      ['sweep', 'block'], ['sweep', 'jump'], ['sweep', 'stomp'],
      ['grab', 'block'], ['grab', 'sidestep'],
      ['storm', 'none'], ['storm', 'jump'],
    ]
    for (const [kind, answer] of cases) {
      out[`${kind}/${answer}`] = await B(({ kind, answer, foe }) => {
        const h = window.__bastions
        h.combatLog(true)
        h.labPeril(kind)
        h.setHealth(1)
        const d = h.spawnDummy(foe, 'peril5s', kind === 'thrust' ? 6 : kind === 'storm' ? 5 : 2.2, 3000, 'samurai')
        h.hold({ yaw: 0 })
        // the dummy's peril starts at 1 s and lands 0.6 s later; answer 0.15 s before it lands
        const at = 1.45
        if (answer === 'block') h.press('block', 0.9, 1.0)
        if (answer === 'jump' || answer === 'stomp') h.press('jump', at - 0.05)
        if (answer === 'stomp') { h.hold({ yaw: 0, forward: 1 }); h.press('jump', at + 0.25) }
        if (answer === 'sidestep') { h.hold({ yaw: 0, strafe: 1 }); h.press('dodge', at) }
        if (answer === 'forward') { h.hold({ yaw: 0, forward: 1 }); h.press('dodge', at) }
        const hp0 = h.combatInfo().player.hp
        h.advanceSim(2.4)
        h.hold({ yaw: 0 })
        const log = h.combatLog(true).filter((e) => e.kind.startsWith('peril') || e.kind === 'head-stomp').map((e) => `${e.t}s ${e.kind} ${e.note || ''}`)
        return { hpLost: +(hp0 - h.combatInfo().player.hp).toFixed(1), log, dummy: d.id }
      }, { kind, answer, foe: FOE })
      await B(() => { window.__bastions.advanceSim(1.5) })
    }
    await B(() => window.__bastions.labPeril(null))
    return { ...out, tokens: await B(() => window.__bastions.tokenInfo()), info: await B(() => window.__bastions.combatInfo()) }
  },
  // Step 32: call the rival, take its first pip (it rises again), then its second (beaten)
  'rival': async (B) => {
    return B(() => {
      const h = window.__bastions
      h.combatLog(true)
      const r = h.labRival()
      if (!r) return { none: true }
      h.advanceSim(0.5)
      const first = h.rivalInfo()
      h.labStrike(r.id, 'earth', false, r.maxHp * 3)
      h.advanceSim(1)
      const second = h.rivalInfo()
      h.labStrike(r.id, 'earth', false, r.maxHp * 0.6)
      h.advanceSim(0.2)
      const phase = h.rivalInfo()
      h.labStrike(r.id, 'earth', false, r.maxHp * 3)
      h.advanceSim(0.5)
      const log = h.combatLog(true).filter((e) => e.kind.startsWith('rival')).map((e) => `${e.t}s ${e.kind} ${e.note || ''}`)
      return { called: r, first: first.rival, afterPip: second.rival, phase: phase.rival, end: h.rivalInfo(), log, info: h.combatInfo() }
    })
  },
  // Step 34: standoff win (let go just after the foot slides) and loss (let go early)
  'standoff': async (B) => {
    const out = {}
    for (const how of ['win', 'early', 'late']) {
      out[how] = await B(({ how, foe }) => {
        const h = window.__bastions
        h.combatLog(true)
        h.setHealth(1)
        const d = h.spawnDummy(foe, 'stand', 8, 3000, 'samurai')
        h.hold({ yaw: 0 })
        const plan = h.labStandoff(d.id, how === 'win' ? 11 : 12)
        if (!plan) return { none: true }
        const hold = how === 'win' ? plan.slideAt + 0.08 : how === 'early' ? 0.6 : plan.slideAt + plan.window + 0.4
        h.press('light', 0.01, hold)
        const hp0 = h.combatInfo().player.hp
        h.advanceSim(hold + 0.4)
        const log = h.combatLog(true).filter((e) => e.kind.startsWith('standoff')).map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''} ${e.note || ''}`)
        const u = h.unit(d.id)
        return { plan, log, info: h.standoffInfo().log.slice(-1)[0], dummyHp: u && u.hp, playerLost: +(hp0 - h.combatInfo().player.hp).toFixed(1), broken: (h.fightInfo().bal[d.id] || {}).broken }
      }, { how, foe: FOE })
      await B(() => window.__bastions.advanceSim(2))
    }
    return { ...out, info: await B(() => window.__bastions.combatInfo()) }
  },
  // Step 16: Combo assist on: four light taps at a vanguard: lights 1-3 blocked, the 4th becomes the Breaker
  // (assist) and opens the shield
  'assist': async (B) => {
    await B((foe) => { window.__bastions.labAssist(true); window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 2.2, 3000, 'vanguard') }, FOE)
    return B(() => {
      const h = window.__bastions
      for (let i = 0; i < 8; i++) h.press('light', 0.05 + i * 0.35, 0.12)
      h.advanceSim(4)
      h.labAssist(null)
      const log = h.combatLog(true).filter((e) => e.kind !== 'swing').map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      return { log, info: h.combatInfo() }
    })
  },
  // Step 14: light, heavy = Rising launches the dummy; jump, then heavy within 0.6 s near it: the ELEMENT DROP
  // (grab, spin, slam) and a knockdown
  'drop': async (B) => {
    const d = await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 1.6, 3000, 'samurai') }, FOE)
    return B((id) => {
      const h = window.__bastions
      h.press('light', 0.05)
      h.press('heavy', 0.42, 0.05)
      h.press('jump', 1.02, 0.05)
      h.press('heavy', 1.25, 0.05)
      for (let i = 0; i < 50; i++) h.advanceSim(1 / 20)
      const log = h.combatLog(true).filter((e) => e.kind !== 'swing').map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      const u = h.unit(id)
      return { log, foe: u && { y: u.y, hp: u.hp }, info: h.combatInfo() }
    }, d.id)
  },
  // Step 13: (run with ELEMENT=air) light, heavy = Rising launches the dummy; 4 more lights juggle it (6 hits in all),
  // each scaled by the table while it is in the air; then it flips out
  'juggle': async (B) => {
    const d = await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 1.5, 3000, 'samurai') }, FOE)
    return B((id) => {
      const h = window.__bastions
      h.press('light', 0.05)
      h.press('heavy', 0.3, 0.05)
      for (let i = 0; i < 6; i++) h.press('light', 0.72 + i * 0.28, 0.1)
      let top = 0
      for (let i = 0; i < 60; i++) {
        h.advanceSim(1 / 20)
        const u = h.unit(id)
        if (u && u.y > top) top = u.y
      }
      const log = h.combatLog(true).filter((e) => e.kind !== 'swing').map((e) => `${e.t}s ${e.kind}${e.dmg !== undefined ? ' ' + e.dmg : ''}${e.note ? ' ' + e.note : ''}`)
      return { top: +top.toFixed(2), log, info: h.combatInfo() }
    }, d.id)
  },
  // Step 12: lights on a vanguard are blocked by its front block; light, light, heavy = Breaker opens it, then lights
  // land. Light then heavy on a shinobi = Rising, which pops it 3.0 m (the dummy's highest point is measured)
  'enders': async (B) => {
    const out = {}
    await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 2.2, 3000, 'vanguard') }, FOE)
    out.vanguard = await B(() => {
      const h = window.__bastions
      h.press('light', 0.05)
      h.advanceSim(1)
      // light, light (pressed after the first lands, so it queues), then heavy after the 2nd lands: Breaker
      h.press('light', 0.05)
      h.press('light', 0.4, 0.15)
      h.press('heavy', 1.15, 0.05)
      h.advanceSim(2.4)
      h.press('light', 0.05)
      h.advanceSim(0.8)
      return h.combatLog(true).filter((e) => e.kind !== 'swing').map((e) => `${e.t}s ${e.kind}${e.note ? ' ' + e.note : ''}`)
    })
    for (let tries = 0; tries < 4; tries++) {
      await B(() => { window.__bastions.setHealth(1); window.__bastions.warp(0, -34); window.__bastions.hold({ yaw: 0 }); window.__bastions.advanceSim(0.6) })
      const d = await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'stand', 2.2, 3000, 'shinobi') }, FOE)
      const r = await B((id) => {
        const h = window.__bastions
        h.press('light', 0.05)
        h.press('heavy', 0.42, 0.05)
        let top = 0
        for (let i = 0; i < 40; i++) {
          h.advanceSim(1 / 15)
          const u = h.unit(id)
          if (u && u.y > top) top = u.y
        }
        const log = h.combatLog(true).filter((e) => e.kind !== 'swing').map((e) => `${e.t}s ${e.kind}${e.note ? ' ' + e.note : ''}`)
        return { top: +top.toFixed(2), log }
      }, d.id)
      out.shinobi = r
      if (r.log.some((l) => l.includes('launch'))) break
    }
    return { info: await B(() => window.__bastions.combatInfo()), ...out }
  },
  // a dodge just before the dummy's blow
  'dodge': async (B) => {
    await B((foe) => { window.__bastions.combatLog(true); return window.__bastions.spawnDummy(foe, 'attack2s', 2.2) }, FOE)
    await B(() => window.__bastions.press('dodge', 1.18 - 0.08))
    await B(() => window.__bastions.advanceSim(2))
    return B(() => {
      const h = window.__bastions
      const info = h.combatInfo()
      const log = h.combatLog(true).filter((e) => e.kind !== 'swing')
      return { info, events: log.map((e) => `${e.t}s ${e.kind}`) }
    })
  },
}

;(async () => {
  const run = await startMatch({ element: ELEMENT })
  const { B } = run
  const setup = await B(() => {
    const h = window.__bastions
    const left = h.labQuiet()
    h.warp(0, -34)
    h.hold({ yaw: 0 })
    h.advanceSim(0.5)
    return { left }
  })
  console.log('setup', JSON.stringify(setup))
  let ok = true
  for (const [name, seq] of Object.entries(SEQUENCES)) {
    if (want.length && !want.includes(name)) continue
    await B(() => { window.__bastions.setHealth(1); window.__bastions.warp(0, -34); window.__bastions.hold({ yaw: 0 }); window.__bastions.advanceSim(0.5) })
    try {
      const r = await seq(B)
      const out = { ...r, info: brief(r.info) }
      console.log(name, JSON.stringify(out))
    } catch (e) {
      ok = false
      console.log(name, 'FAILED', e.message)
    }
  }
  console.log('errors', JSON.stringify(run.errors))
  await run.close()
  process.exit(ok && run.errors.length === 0 ? 0 : 1)
})()
