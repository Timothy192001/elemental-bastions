// Feet through a combo in the hand-lab, with the game's lunge (the root pushed forward like `f.kx`).
// Prints per step: root travel, the hips' place against the root, boot slide while planted (m), steps taken,
// and the hips' worst backward speed (a rubber-band snap). usage: node combo-feet.cjs [element]; env NOLUNGE=1
const { chromium } = require('playwright')
const PORT = process.env.PORT || 47321
const EL = process.argv[2] || 'fire'
const LUNGE = { earth: [0.5, 0.3, 0.6, 0.4], fire: [0.7, 0.7, 1.2, 0.5], air: [0.5, 0.5, 1.0, 0.6], water: [0.5, 0.5, 0.6, 0.4] }
const DUR = { earth: [0.62, 0.64, 0.6, 0.95], fire: [0.42, 0.4, 0.46, 0.7], air: [0.34, 0.34, 0.4, 0.62], water: [0.5, 0.5, 0.54, 0.78] }
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 200, height: 200 } })
  await p.goto(`http://127.0.0.1:${PORT}/tools/hand-lab/`)
  await p.waitForFunction(() => window.lab)
  await p.evaluate((el) => window.lab.load(el), EL)
  await p.waitForFunction(() => window.lab.ready)
  const res = await p.evaluate(([lunge, dur, noL]) => {
    const lab = window.lab
    lab.ground(0)
    lab.dt = 1 / 60
    lab.step(1.5, { speed: 0, alive: true, grounded: true })
    const root = lab.holder.children[0]
    let pelvis
    root.traverse((o) => { if (o.isBone && o.name === 'pelvis') pelvis = o })
    const V = pelvis.position.constructor
    const soles = () => lab.soles() // [{low, ...}] per boot? fall back to foot bones
    const feet = []
    root.traverse((o) => { if (o.isBone && (o.name === 'foot_l' || o.name === 'foot_r')) feet.push(o) })
    const out = []
    const plan = [0, 1, 2, 3].map((i) => [dur[i], { comboStep: i, comboDur: dur[i] }, lunge[i]]).concat([[0.9, { comboStep: -1 }, 0]])
    let prevP = null
    const prevF = feet.map(() => null)
    for (const [secs, patch, l] of plan) {
      if (!noL && l) lab.lunge(l)
      const r0 = root.position.clone()
      let slide = 0, back = 0, lifts = 0
      const up = feet.map(() => false)
      for (let t = 0; t < secs - 1e-6; t += lab.dt) {
        lab.step(lab.dt, patch)
        const pp = pelvis.getWorldPosition(new V())
        const fwd = new V(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y))
        if (prevP) back = Math.min(back, pp.clone().sub(prevP).dot(fwd) / lab.dt - (lab.glide || 0))
        prevP = pp
        feet.forEach((f, i) => {
          const w = f.getWorldPosition(new V())
          const low = w.y < 0.135
          if (low && prevF[i] && !up[i]) slide += Math.hypot(w.x - prevF[i].x, w.z - prevF[i].z)
          if (!low && !up[i]) lifts++
          up[i] = !low
          prevF[i] = w
        })
      }
      const pp = pelvis.getWorldPosition(new V())
      out.push({ step: patch.comboStep, root: +root.position.distanceTo(r0).toFixed(2), hipsAhead: +(pp.clone().sub(root.position).dot(new V(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y)))).toFixed(2), slide: +slide.toFixed(2), lifts, worstBack: +back.toFixed(2) })
    }
    return out
  }, [LUNGE[EL], DUR[EL], !!process.env.NOLUNGE])
  for (const r of res) console.log(JSON.stringify(r))
  await b.close()
})()
