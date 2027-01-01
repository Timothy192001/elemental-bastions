// The boots' rings in the built game (`npm run build` first), one phone screen a run. Starts a Trial on the Drowned
// Field with the foe held still, walks the player through the deepest pool inside the rope, and reads, frame by frame
// as the game draws them, the crater water's rings and the player's boot joints: PASS / FAIL for the water being found
// and its shader taking the lines, every ring starting under a boot that is in the water, the two boots in turn, dry
// steps ringing nothing, no ring while standing, the water settling within a ring's life, no draw call more, and no
// shader error. OUT=<folder> keeps pictures (not in the repo): the game's own camera wading, and a low look across the
// pool with rings on it, the very same frame with the rings taken out of the uniforms (A/B), and once it is still again.
// (In the Trial the stick steers towards the locked-on foe: the foe, held still, is put where the walk should go.)
// env: PORT (47447), PORTRAIT=1 (390x844 instead of 844x390), QUALITY (low), FORWARD (0.55: how hard the stick is pushed)
const path = require('path')
const fs = require('fs')
const env = process.env
if (!env.VIEW) env.VIEW = env.PORTRAIT ? '390x844' : '844x390'
if (!env.PHONE) env.PHONE = '1'
const { startMatch } = require(path.join(__dirname, '../../../../tools/shots/combat-common.cjs'))
let bad = 0
const say = (what, ok, more = '') => {
  if (!ok) bad++
  console.log(ok ? 'PASS' : 'FAIL', what, more)
}

;(async () => {
  const run = await startMatch({ map: 'drowned-field', mode: 'trial', element: 'water', quality: env.QUALITY || 'low', port: Number(env.PORT || 47447), duel: { foe: 'fire', rounds: 3, standoff: false, dojo: null } })
  const { B, page } = run
  const tag = env.PORTRAIT ? 'upright' : 'sideways'
  /** draws the frame as it stands (no time passes) and keeps it */
  const shot = async (n) => {
    const calls = await B(() => window.__bastions.frameCost(1, false, window.__bastions.filmClock()).calls)
    if (!env.OUT) return calls
    fs.mkdirSync(env.OUT, { recursive: true })
    await page.screenshot({ path: path.join(env.OUT, `${tag}-${n}.png`) })
    return calls
  }
  // (a helper in the page: the water, its uniforms as the renderer has them, the player's boot joints)
  await B(() => {
    const H = window.__bastions
    window.cfr = {
      water() {
        const { scene, renderer } = H.debug()
        const mesh = scene.getObjectByName('trial-water')
        if (!mesh) return null
        const props = renderer.properties.get(mesh.material)
        return { mesh, mat: mesh.material, u: props.uniforms || null, program: !!props.currentProgram }
      },
      boots() {
        const { scene } = H.debug()
        const p = H.snapshot().player
        const out = []
        for (const n of ['foot_l', 'foot_r']) {
          let best = null
          let d = 2
          scene.traverse((o) => {
            if (o.name !== n) return
            const e = o.matrixWorld.elements
            const q = Math.hypot(e[12] - p.x, e[14] - p.z)
            if (q < d) {
              d = q
              best = o
            }
          })
          const ball = best && best.parent && best.getObjectByName(n.replace('foot', 'ball'))
          const a = best ? best.matrixWorld.elements : null
          const b = ball ? ball.matrixWorld.elements : a
          out.push(a ? { x: (a[12] + b[12]) / 2, y: Math.min(a[13], b[13]), z: (a[14] + b[14]) / 2, ax: a[12], az: a[14], bx: b[12], bz: b[14] } : null)
        }
        return out
      },
      /** `seconds` of the game stepped as it plays (`playOut`: the sim, the camera and every body posed, 1/30 s a step,
       *  nothing drawn): every new ring, with how far it is from each boot then */
      watch(seconds) {
        const w = this.water()
        const seen = new Map()
        const rings = []
        let frames = 0
        let most = 0
        const A0 = w.u.uCfrA.value
        for (let i = 0; i < A0.length; i++) seen.set(i, A0[i].z)
        for (let t = 0; t < seconds - 1e-6; t += 1 / 30) {
          H.playOut(1 / 30, 1 / 30)
          frames++
          const A = w.u.uCfrA.value
          const now = w.u.uCfrNow.value
          let live = 0
          for (let i = 0; i < A.length; i++) {
            const v = A[i]
            if (v.w > 0 && now - v.z < 2.6) live++
            if (v.w > 0 && v.z !== seen.get(i)) {
              seen.set(i, v.z)
              const bt = this.boots()
              const d = bt.map((b) => (b ? Math.hypot(b.x - v.x, b.z - v.y) : 99))
              rings.push({ x: +v.x.toFixed(2), z: +v.y.toFixed(2), s: +v.w.toFixed(3), boot: d[0] < d[1] ? 'l' : 'r', near: +Math.min(d[0], d[1]).toFixed(3), other: +Math.max(d[0], d[1]).toFixed(3) })
            }
          }
          most = Math.max(most, live)
        }
        const A = w.u.uCfrA.value
        const now = w.u.uCfrNow.value
        const live = A.filter((v) => v.w > 0 && now - v.z < 2.6).length
        return { frames, rings, live, most, now }
      },
    }
  })

  const first = await B(() => {
    const w = window.cfr.water()
    if (!w) return null
    return { define: w.mat.defines && w.mat.defines.CFR_N, key: w.mat.customProgramCacheKey(), program: w.program, uniforms: !!(w.u && w.u.uCfrA), slots: w.u && w.u.uCfrA ? w.u.uCfrA.value.length : 0, order: w.mesh.renderOrder, visible: w.mesh.visible }
  })
  say('the crater water is in the scene, with its rings compiled in', !!first && first.define > 0 && first.uniforms && first.program && first.visible, JSON.stringify(first))

  // the pools inside the rope, nearest the middle first; the deepest of them
  const pool = { x: 4.67, z: -12.23, r: 3.11 }
  // ---- dry steps first: a walk on open ground well away from every pool
  await B(() => {
    const H = window.__bastions
    H.stillFoes(3600)
    // (the page's own frames neither step nor draw the game now: this script does, a known step at a time)
    H.filmLook(true)
    H.warp(10, 8)
    H.warpFoe(19, 8)
    H.hold({ forward: 0, yaw: Math.PI / 2 })
  })
  await B(() => window.cfr.watch(0.6))
  await B((f) => window.__bastions.hold({ forward: f, yaw: Math.PI / 2 }), Number(env.FORWARD || 0.55))
  const dry = await B(() => window.cfr.watch(2.5))
  const dryAt = await B(() => window.__bastions.snapshot().player)
  say('dry steps on open ground ring nothing', dry.rings.length === 0 && dryAt.x > 11.5 && Math.abs(dryAt.z - 8) < 1, JSON.stringify({ rings: dry.rings.length, frames: dry.frames, at: [dryAt.x.toFixed(1), dryAt.z.toFixed(1)] }))

  // ---- the crossing: from the pool's west bank, east through its middle
  await B((p) => {
    const H = window.__bastions
    H.hold({ forward: 0, yaw: Math.PI / 2 })
    H.warp(p.x - p.r * 1.15, p.z)
    H.warpFoe(p.x + p.r * 3, p.z)
  }, pool)
  await B(() => window.cfr.watch(0.8))
  await B((f) => window.__bastions.hold({ forward: f, yaw: Math.PI / 2 }), Number(env.FORWARD || 0.55))
  const part = await B(() => window.cfr.watch(1.6))
  await shot('wading-game-camera')
  const rest = await B(() => window.cfr.watch(1.4))
  const cross = { rings: [...part.rings, ...rest.rings], most: Math.max(part.most, rest.most), frames: part.frames + rest.frames }
  const at = await B(() => window.__bastions.snapshot().player)
  console.log('rings while crossing', JSON.stringify(cross.rings), 'player', at.x.toFixed(2), at.z.toFixed(2), 'frames', cross.frames)
  say('the walk went through the pool', at.x > pool.x + pool.r * 0.5 && Math.abs(at.z - pool.z) < 1, `at ${at.x.toFixed(2)}, ${at.z.toFixed(2)}`)
  say('a crossing rings, every ring under a boot', cross.rings.length >= 2 && cross.rings.every((r) => r.near < 0.3), `${cross.rings.length} rings, most at once ${cross.most}`)
  const turns = cross.rings.slice(1).filter((r, i) => r.boot !== cross.rings[i].boot).length
  say('the two boots in turn', cross.rings.length < 2 || turns >= Math.floor((cross.rings.length - 1) * 0.7), cross.rings.map((r) => r.boot).join(''))

  // ---- stop in the water: no new ring, and the water settles
  await B((p) => {
    const H = window.__bastions
    H.hold({ forward: 0, yaw: Math.PI / 2 })
    H.warp(p.x - p.r * 0.2, p.z)
  }, pool)
  await B(() => window.cfr.watch(0.4))
  // step a few times on the spot for rings to look at, then a low look across the pool
  await B((f) => window.__bastions.hold({ forward: f, yaw: Math.PI / 2 }), Number(env.FORWARD || 0.55))
  await B(() => window.cfr.watch(0.9))
  await B(() => window.__bastions.hold({ forward: 0, yaw: Math.PI / 2 }))
  const me = await B(() => window.__bastions.snapshot().player)
  await B((m) => window.__bastions.pinCamera([m.x - 1.2, 1.7, m.z - 4.2], [m.x + 0.6, -0.25, m.z]), me)
  await page.addStyleTag({ content: '#hud, #touch, .ebm-radar, button { visibility: hidden !important }' })
  await B(() => window.cfr.watch(0.25))
  await shot('rings-low-look')
  // (draw calls over a few frames: the shadow map is not drawn every frame)
  const callsRings = await B(() => window.__bastions.frameCost(4, false, window.__bastions.filmClock()).calls)
  // the very same frame without the rings: taken out of the uniforms, drawn, and put back
  const callsAB = await B(() => {
    const u = window.cfr.water().u
    const keep = u.uCfrA.value.map((v) => v.w)
    for (const v of u.uCfrA.value) v.w = 0
    const calls = window.__bastions.frameCost(4, false, window.__bastions.filmClock()).calls
    window.__bastions.frameCost(1, false, window.__bastions.filmClock())
    window.cfrKeep = keep
    return calls
  })
  if (env.OUT) await page.screenshot({ path: path.join(env.OUT, `${tag}-rings-low-look-without.png`) })
  await B(() => {
    const u = window.cfr.water().u
    u.uCfrA.value.forEach((v, i) => (v.w = window.cfrKeep[i]))
  })
  say('no draw call more with rings on the water', callsRings === callsAB, `${callsRings} with rings, ${callsAB} without`)
  const still = await B(() => window.cfr.watch(3.2))
  say('standing in the water rings nothing; the water is still within a ring’s life', still.rings.length === 0 && still.live === 0, JSON.stringify({ rings: still.rings.length, live: still.live }))
  await shot('settled-low-look')
  await B(() => window.__bastions.pinCamera(null))

  const errors = run.errors.filter((e) => /WebGL|shader|Shader|crater-foot/.test(e))
  say('no shader error, the plugin still on', errors.length === 0, JSON.stringify(errors.slice(0, 3)))
  console.log(bad ? `${bad} FAILED` : 'ALL PASS', 'errors', JSON.stringify(run.errors.slice(0, 4)))
  await run.close()
  process.exit(bad ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
