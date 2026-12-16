// usage: node solid-probe.cjs -- Fortress Siege (Long Road + citadel): walks (and sprints, and dashes) the player at
// each solid part of the bases (fences, fort walls, village and castle walls, towers, buildings, tents) from outside
// and reports any it gets through; crosses each bridge and prints the feet's height over the ground there.
// PORT (default 47322), ALL=1 prints every target, ONLY=<id part> limits them.
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const errors = []
  const p = await b.newPage({ viewport: { width: 960, height: 540 } })
  p.on('pageerror', (e) => errors.push('pageerror ' + e.message))
  await p.addInitScript(() => {
    localStorage.setItem('eb_tutorial_seen', '1')
    localStorage.setItem('eb_settings', JSON.stringify({ quality: 'low', damageNumbers: false }))
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT || 47322}/`, { timeout: 180000 })
  await p.waitForFunction(() => window.__bastions, null, { timeout: 180000 })
  const H = (fn, ...a) => p.evaluate(([f, a]) => window.__bastions[f](...a), [fn, a])
  await H('fortressPreview', 'fire')
  await H('skipIntro')
  await H('advanceSim', 1)
  await H('clearFoes')
  await H('labQuiet')
  const fs = await H('fortFeatures')
  // targets: a point on a solid part, its outward normal, the thickness past which the player is through
  const T = []
  const seg = (kind, id, ax, az, bx, bz, cx, cz, th) => {
    const mx = (ax + bx) / 2
    const mz = (az + bz) / 2
    const len = Math.hypot(bx - ax, bz - az)
    if (len < 1.5) return
    let nx = -(bz - az) / len
    let nz = (bx - ax) / len
    // outward = away from the centre given
    if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz }
    T.push({ kind, id, x: mx, z: mz, nx, nz, th })
  }
  for (const f of fs) {
    if (f.k === 'palisade') {
      let cx = 0, cz = 0
      for (const q of f.pts) { cx += q.x; cz += q.z }
      cx /= f.pts.length; cz /= f.pts.length
      for (let i = 0; i + 1 < f.pts.length; i++) seg('palisade', `${f.id}#${i}`, f.pts[i].x, f.pts[i].z, f.pts[i + 1].x, f.pts[i + 1].z, cx + 0.01, cz + 0.01, 1.2)
    } else if (f.k === 'fort') {
      const s = f.size / 2
      seg('fort', `${f.id}-n`, f.x - s, f.z + s, f.x + s, f.z + s, f.x, f.z, 1.5)
      seg('fort', `${f.id}-w`, f.x - s, f.z - s, f.x - s, f.z + s, f.x, f.z, 1.5)
      seg('fort', `${f.id}-e`, f.x + s, f.z - s, f.x + s, f.z + s, f.x, f.z, 1.5)
      seg('fort', `${f.id}-sw`, f.x - s, f.z - s, f.x - f.gateW / 2 - 1, f.z - s, f.x, f.z, 1.5)
    } else if (f.k === 'wall') {
      let cx = 0, cz = 0
      for (const q of f.sections) { cx += q.ax; cz += q.az }
      cx /= f.sections.length; cz /= f.sections.length
      for (const q of f.sections) if (q.kind === 'normal' || q.kind === 'weak' || q.kind === 'gate') seg('wall', q.id, q.ax, q.az, q.bx, q.bz, cx, cz - (f.id === 'village' ? 0 : 1000), f.th)
    } else if (f.k === 'tower') {
      for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) T.push({ kind: 'tower', id: f.id, x: f.x + Math.sin(a) * f.r, z: f.z + Math.cos(a) * f.r, nx: Math.sin(a), nz: Math.cos(a), th: f.r })
    } else if (f.k === 'building') {
      const c = Math.cos(f.yaw), s = Math.sin(f.yaw)
      for (const [lx, lz, nx, nz, th] of [[f.w / 2, 0, 1, 0, f.w / 2], [-f.w / 2, 0, -1, 0, f.w / 2], [0, f.d / 2, 0, 1, f.d / 2], [0, -f.d / 2, 0, -1, f.d / 2]]) {
        T.push({ kind: f.kind, id: f.id, x: f.x + lx * c + lz * s, z: f.z - lx * s + lz * c, nx: nx * c + nz * s, nz: -nx * s + nz * c, th })
      }
    } else if (f.k === 'keep') {
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) T.push({ kind: 'keep', id: 'keep', x: f.x + nx * f.w / 2, z: f.z + nz * f.w / 2, nx, nz, th: f.w / 2 })
    } else if (f.k === 'redoubt') {
      for (let i = 1; i + 1 < f.outline.length; i++) seg('redoubt', `redoubt#${i}`, f.outline[i].x, f.outline[i].z, f.outline[(i + 1) % f.outline.length].x, f.outline[(i + 1) % f.outline.length].z, f.x, f.z, 2)
    }
  }
  const only = process.env.ONLY
  const kinds = process.env.KINDS ? process.env.KINDS.split(',') : null
  let list = T.filter((t) => (!only || t.id.includes(only)) && (!kinds || kinds.includes(t.kind)))
  // PART=i/n: every n-th target from the i-th (run several at once)
  if (process.env.PART) {
    const [i, n] = process.env.PART.split('/').map(Number)
    for (let k = list.length - 1; k >= 0; k--) if (k % n !== i) list.splice(k, 1)
  }
  console.log('targets', list.length)
  const moves = (process.env.MOVES || 'sprint,roll').split(',')
  let fails = 0
  for (const t of list) {
    for (const how of moves) {
      // nothing else may move the player: no foes (the garrisons wake as it nears them), no war band, full health
      await H('clearFoes')
      await H('warpBand', t.x - 400, t.z - 400)
      await H('setHealth', 1)
      await H('warp', t.x + t.nx * 6, t.z + t.nz * 6)
      const hp0 = (await H('snapshot')).player.hp
      await H('advanceSim', 0.15)
      // the game's yaw: 0 runs +z, +pi/2 runs -x
      const yaw = Math.atan2(t.nx, -t.nz)
      if (how === 'roll') {
        for (let k = 0; k < 3; k++) {
          await H('hold', { forward: 1, yaw, dodge: true })
          await H('advanceSim', 0.25)
          await H('hold', { forward: 1, yaw })
          await H('advanceSim', 0.6)
        }
      } else {
        await H('hold', { forward: 1, yaw, sprint: how === 'sprint' })
        await H('advanceSim', 2.5)
      }
      await H('hold', {})
      const me = (await H('snapshot')).player
      if (me.hp < hp0 - 0.5 || !me.alive) { console.log('hit    ', t.id); continue }
      const past = -((me.x - t.x) * t.nx + (me.z - t.z) * t.nz)
      const through = past > t.th + 0.3
      if (through) fails++
      if (through || process.env.ALL) console.log(through ? 'THROUGH' : 'ok     ', how.padEnd(6), t.kind.padEnd(9), t.id.padEnd(30), `past ${past.toFixed(1)} (th ${t.th.toFixed(1)})`)
    }
  }
  console.log('through', fails, 'of', list.length * moves.length)
  for (const br of fs.filter((f) => f.k === 'bridge')) {
    await H('warp', br.x, br.z - br.len / 2 - 4)
    await H('advanceSim', 0.2)
    await H('hold', { forward: 1, yaw: 0 })
    const rows = []
    for (let i = 0; i < 14; i++) {
      await H('advanceSim', 0.2)
      const me = (await H('snapshot')).player
      const g = await H('groundHere', me.x, me.z)
      rows.push(`${(me.z - br.z).toFixed(1)}:${g.h.toFixed(2)}`)
    }
    await H('hold', {})
    console.log('bridge at', br.x.toFixed(0), br.z.toFixed(0), 'len', br.len, '(z off : ground)', rows.join(' '))
  }
  console.log('errors', errors.length, errors.slice(0, 3))
  await b.close()
})()
