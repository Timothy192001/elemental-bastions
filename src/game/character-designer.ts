// The character designer: a fighter to turn round and look at closely, and what each element's fighter wears. Opened
// from the menu, the pause menu and the settings. It draws with a renderer of its own, made when it opens and given
// back when it closes, so the match behind it is not touched. The choices are character-design.ts, the looks gear.ts.

import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { makeCaptainState, type Captain, type CaptainState } from './captain.ts'
import { ACCESSORIES, DESIGN_ELS, GAUNTLETS, OUTFITS, armsOf, getDesign, isPlain, plainDesign, setDesign, toggleExtra, type Accessory, type CharacterDesign, type Gauntlets, type OutfitTier } from './character-design.ts'
import { ELEMENTS, type ElementId } from './elements.ts'
import { itemsOf } from './forge-gear.ts'
import { gearInfo, wearGear } from './gear.ts'
import type { MotionStage } from './motion-stage.ts'
import type { RoleId } from './motion-roles.ts'
import { progression } from '../progression/index.ts'
import { mountRewards } from '../progression/rewards-panel.ts'

/** what "Strike a move" shows, one after the other */
const MOVES: Record<ElementId, readonly RoleId[]> = {
  earth: ['earth.gauntlets.hook', 'earth.wall', 'earth.boulder', 'earth.splitstone'],
  water: ['water.whip.1', 'water.jet.sweep', 'water.ring', 'water.finisher'],
  fire: ['fire.jab.l', 'fire.kick', 'fire.arc.l', 'fire.finisher'],
  air: ['air.push', 'air.cyclone', 'air.blade', 'air.slam'],
}
const ID = 'ebcd-overlay'
/** the camera: how near and how far, and where it looks at each end (the face; the whole figure) */
const VIEW = { near: 0.95, far: 5.2, start: 4.3, headY: 1.62, bodyY: 0.94, fov: 27, turn: 0.45 }

function ensureStyles(): void {
  if (document.getElementById('ebcd-css')) return
  const style = document.createElement('style')
  style.id = 'ebcd-css'
  style.textContent = `
.ebcd-card{display:flex;align-items:center;gap:10px;width:100%;margin:0 0 10px;padding:8px 12px;border:1px solid rgba(226,184,74,.5);border-radius:10px;background:rgba(226,184,74,.1);color:#f3e6c8;font:inherit;text-align:left;cursor:pointer;touch-action:manipulation;min-height:44px}
.ebcd-card:hover,.ebcd-card:focus-visible{border-color:#e2b84a;background:rgba(226,184,74,.2)}
.ebcd-card svg{flex:none;width:28px;height:28px;color:#e2b84a}
.ebcd-card b{display:block;font-size:15px}.ebcd-card small{color:#cbbd9f;font-size:11px;letter-spacing:.04em}
.ebcd-overlay{position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:max(8px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));background:rgba(8,7,6,.86);color:#f3e6c8;font-family:system-ui,sans-serif;--c:#e2b84a}
.ebcd-modal{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,44%);width:min(1120px,100%);height:min(720px,100%);min-height:0;overflow:hidden;border:1px solid var(--c);border-radius:14px;background:rgba(20,17,14,.98);box-shadow:0 16px 50px rgba(0,0,0,.5)}
.ebcd-stage{position:relative;min-width:0;min-height:0;overflow:hidden;background:radial-gradient(circle at 50% 42%,color-mix(in srgb,var(--c) 34%,#3a342c),#14110e 78%);touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}
.ebcd-stage:active{cursor:grabbing}
.ebcd-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.ebcd-wait{position:absolute;inset:0;display:grid;place-items:center;padding:16px;color:#e7d7b4;font-size:14px;text-align:center;pointer-events:none}
.ebcd-wait[hidden]{display:none}
.ebcd-tools{position:absolute;left:10px;right:10px;bottom:10px;display:flex;gap:8px;align-items:center;pointer-events:none}
.ebcd-tools button{pointer-events:auto}
.ebcd-hint{position:absolute;left:12px;top:10px;margin:0;color:rgba(243,230,200,.72);font-size:12px;pointer-events:none}
.ebcd-side{display:flex;flex-direction:column;min-width:0;min-height:0}
.ebcd-head{display:flex;align-items:center;gap:10px;padding:10px 14px 6px}
.ebcd-head h2{flex:1;margin:0;color:var(--c);font-size:19px}
.ebcd-els{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;padding:0 14px 8px}
.ebcd-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:0 14px 10px;-webkit-overflow-scrolling:touch}
.ebcd-label{margin:8px 0 5px;color:#cbbd9f;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.ebcd-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.ebcd-overlay button{min-height:44px;min-width:44px;padding:6px 8px;border:1px solid rgba(243,230,200,.25);border-radius:9px;background:rgba(255,244,220,.05);color:#f3e6c8;font:600 13px/1.15 system-ui,sans-serif;cursor:pointer;touch-action:manipulation}
.ebcd-overlay button:hover,.ebcd-overlay button:focus-visible{border-color:var(--c)}
.ebcd-overlay button[aria-checked="true"],.ebcd-overlay button[aria-pressed="true"]{border-color:var(--c);background:color-mix(in srgb,var(--c) 30%,transparent);color:#fff}
.ebcd-tools button{background:rgba(20,17,14,.72)}
.ebcd-tools .ebcd-zoom{font-size:20px;line-height:1}
.ebcd-tools span{flex:1}
.ebcd-note{margin:6px 0 0;color:#b7aa8e;font-size:12px;line-height:1.35;min-height:1.35em}
.ebcd-foot{display:flex;gap:8px;justify-content:space-between;padding:8px 14px 10px;border-top:1px solid rgba(243,230,200,.15)}
.ebcd-foot button{min-width:96px}
.ebcd-foot .main{border-color:var(--c);background:color-mix(in srgb,var(--c) 26%,transparent)}
@media (max-height:430px){.ebcd-head{padding:6px 12px 4px}.ebcd-head h2{font-size:16px}.ebcd-els,.ebcd-body{padding-left:12px;padding-right:12px}.ebcd-els{padding-bottom:4px}.ebcd-label{margin:5px 0 4px}.ebcd-foot{padding:6px 12px 7px}.ebcd-hint{top:7px}.ebcd-card{margin-bottom:6px;padding:5px 10px}}
@media (max-width:640px) and (min-height:500px){.ebcd-modal{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(200px,44%) minmax(0,1fr)}}
`
  document.head.append(style)
}

/** The menu's button to the designer, under the account card. */
export function makeDesignerCard(open: (back: () => void) => void): HTMLElement {
  ensureStyles()
  const b = document.createElement('button')
  b.type = 'button'
  b.id = 'ebcd-card'
  b.className = 'ebcd-card'
  b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5c-3.6 0-6 2.4-6 5.6v3l2 1.6h8l2-1.6v-3c0-3.2-2.4-5.6-6-5.6Z"/><path d="M8.5 9.5h7M12 9.5v3.2M4 21.5c.4-4 3.2-6.2 8-6.2s7.600 2.200 8 6.200M3 7.500 6 9M21 7.500 18 9"/></svg><span><b>Character designer</b><small>Outfits, gauntlets and accessories</small></span>`
  b.addEventListener('click', () => open(() => b.focus({ preventScroll: true })))
  return b
}

export const designerOpen = (): boolean => !!document.getElementById(ID)

/** What the open designer shows, for the test hooks. */
export interface DesignerInfo {
  el: ElementId
  design: CharacterDesign
  ready: boolean
  gear: ReturnType<typeof gearInfo>
  yaw: number
  zoom: number
  clip: string | null
  drawn: number
}
let info: (() => DesignerInfo) | null = null
export const designerInfo = (): DesignerInfo | null => info?.() ?? null

export function openDesigner(o: { stage: MotionStage; el: ElementId; worn?: string | null; onClose?: () => void }): void {
  if (designerOpen()) return
  ensureStyles()
  let el = o.el
  let shut = false
  const overlay = document.createElement('div')
  overlay.id = ID
  overlay.className = 'ebcd-overlay'
  overlay.innerHTML = `
    <section class="ebcd-modal" role="dialog" aria-modal="true" aria-labelledby="ebcd-title">
      <div class="ebcd-stage"><canvas aria-label="Your fighter. Drag to turn, pinch or scroll to zoom."></canvas>
        <p class="ebcd-hint">Drag to turn · pinch or scroll to zoom</p>
        <p class="ebcd-wait">Your fighter is getting dressed…</p>
        <div class="ebcd-tools"><button type="button" data-do="move">Strike a move</button><span></span><button type="button" class="ebcd-zoom" data-do="out" aria-label="Zoom out">−</button><button type="button" class="ebcd-zoom" data-do="in" aria-label="Zoom in">+</button></div>
      </div>
      <div class="ebcd-side">
        <header class="ebcd-head"><h2 id="ebcd-title">Character designer</h2></header>
        <div class="ebcd-els" role="radiogroup" aria-label="Element"></div>
        <div class="ebcd-body">
          <p class="ebcd-label">Outfit</p><div class="ebcd-row" data-row="outfit" role="radiogroup" aria-label="Outfit"></div><p class="ebcd-note" data-note></p>
          <p class="ebcd-label">Arm gauntlets</p><div class="ebcd-row" data-row="gauntlets" role="radiogroup" aria-label="Arm gauntlets"></div>
          <p class="ebcd-label">Accessories · wear as many as you like</p><div class="ebcd-row" data-row="extras" role="group" aria-label="Accessories"></div>
        </div>
        <footer class="ebcd-foot"><button type="button" data-do="reset">Reset</button><button type="button" class="main" data-do="done">Done</button></footer>
      </div>
    </section>`
  const q = <T extends HTMLElement>(sel: string): T => overlay.querySelector<T>(sel)!
  const wait = q('.ebcd-wait')
  const button = (row: HTMLElement, key: string, id: string, name: string, role: string): HTMLButtonElement => {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset[key] = id
    b.textContent = name
    if (role) b.setAttribute('role', role)
    row.append(b)
    return b
  }
  for (const e of DESIGN_ELS) button(q('.ebcd-els'), 'el', e, ELEMENTS[e].name, 'radio')
  for (const x of OUTFITS) button(q('[data-row="outfit"]'), 'outfit', x.id, x.name, 'radio')
  for (const x of GAUNTLETS) button(q('[data-row="gauntlets"]'), 'gauntlets', x.id, x.name, 'radio')
  button(q('[data-row="extras"]'), 'extra', 'none', 'None', '')
  for (const x of ACCESSORIES) button(q('[data-row="extras"]'), 'extra', x.id, x.name, '')

  // ---- the picture
  const stage = q('.ebcd-stage')
  const canvas = q<HTMLCanvasElement>('canvas')
  let renderer: THREE.WebGLRenderer | null = null
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  } catch {
    /* no second drawing context: the choices still work */
  }
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(VIEW.fov, 1, 0.05, 30)
  const coarse = matchMedia('(pointer: coarse)').matches
  if (renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.shadowMap.enabled = !coarse
    renderer.setPixelRatio(Math.min(coarse ? 1.75 : 2, devicePixelRatio || 1))
    const pm = new THREE.PMREMGenerator(renderer)
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environmentIntensity = 0.5
    pm.dispose()
  }
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.5)
  sun.position.set(1.8, 3.6, 3.2)
  sun.castShadow = !coarse
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = 0.02
  Object.assign(sun.shadow.camera, { left: -1.7, right: 1.7, top: 2.2, bottom: -1.2, near: 0.5, far: 9 })
  const back = new THREE.DirectionalLight(0xbcd4ff, 1.3)
  back.position.set(-2.5, 3, -3)
  scene.add(sun, back, new THREE.HemisphereLight(0xdfe8ff, 0x6a5a40, 0.75))
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.02, 0.08, 56).translate(0, -0.041, 0), new THREE.MeshStandardMaterial({ color: 0x4a4238, roughness: 0.9 }))
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.955, 0.012, 8, 72).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0.35 }))
  plinth.receiveShadow = true
  const table = new THREE.Group()
  table.add(plinth, rim)
  scene.add(table)

  // the rewards of the progression: their row in the panel, and how they look on the fighter
  const rewards = mountRewards(overlay, table, () => el, progression.designer())

  // ---- the fighter: one body per element and outfit file, kept while the designer is open
  interface Doll {
    cap: Captain
    outfit: boolean
    state: CaptainState
  }
  /** the body the match behind it wears: never let go of */
  const worn = o.worn ?? null
  const dolls = new Map<string, Promise<Doll | null>>()
  let doll: Doll | null = null
  let turn = 0
  const fileFor = (d: CharacterDesign): string => (o.stage.outfit(el, d.outfit, 'trial') ? d.outfit : 'robes')
  async function show(): Promise<void> {
    const mine = ++turn
    const d = getDesign(el)
    const key = `${el}|${fileFor(d)}`
    let p = dolls.get(key)
    if (!p) {
      p = o.stage.model(el, d.outfit).then((m) => m && { ...m, state: makeCaptainState() }).catch(() => null)
      dolls.set(key, p)
      wait.textContent = 'Your fighter is getting dressed…'
      wait.hidden = false
    }
    const got = await p
    if (got) await gearFor(got)
    if (shut || mine !== turn) return
    if (doll && doll !== got) table.remove(doll.cap.root)
    doll = got
    if (!doll) {
      dolls.delete(key)
      wait.textContent = 'This fighter could not be loaded. Is there a connection? Your choices are kept all the same.'
      wait.hidden = false
      return
    }
    dress()
    table.add(doll.cap.root)
    doll.cap.lod.set(coarse ? 1 : 0)
    // (its file did not come: robes under built plates for now, and it is asked for again next time)
    if (!doll.outfit && fileFor(d) !== 'robes') dolls.delete(key)
    wait.hidden = true
    // (a phone has no room for every outfit it has looked at)
    if (coarse) {
      for (const k of dolls.keys()) if (k !== key) dolls.delete(k)
      o.stage.tidy([worn, o.stage.whose(doll.cap)])
    }
  }
  /** character-forge's gauntlets and accessories for this body, when it is to wear any */
  async function gearFor(of: Doll): Promise<void> {
    if (o.stage.gearNow(of.cap) || !itemsOf(getDesign(el)).length) return
    wait.textContent = 'Your fighter is getting dressed…'
    wait.hidden = false
    await o.stage.gear(o.stage.whose(of.cap), getDesign(el))
  }
  function dress(): void {
    if (doll) wearGear(doll.cap, getDesign(el), el, { plates: !doll.outfit, kit: o.stage.gearNow(doll.cap) })
  }

  // ---- the choices
  function paint(): void {
    const d = getDesign(el)
    const c = `#${new THREE.Color(ELEMENTS[el].accent).lerp(new THREE.Color(0xffffff), 0.12).getHexString()}`
    overlay.style.setProperty('--c', c)
    ;(rim.material as THREE.MeshStandardMaterial).color.set(ELEMENTS[el].accent)
    ;(rim.material as THREE.MeshStandardMaterial).emissive.set(ELEMENTS[el].accent)
    for (const b of overlay.querySelectorAll<HTMLButtonElement>('[data-el]')) b.setAttribute('aria-checked', String(b.dataset.el === el))
    for (const b of overlay.querySelectorAll<HTMLButtonElement>('[data-outfit]')) b.setAttribute('aria-checked', String(b.dataset.outfit === d.outfit))
    for (const b of overlay.querySelectorAll<HTMLButtonElement>('[data-gauntlets]')) b.setAttribute('aria-checked', String(b.dataset.gauntlets === d.gauntlets))
    for (const b of overlay.querySelectorAll<HTMLButtonElement>('[data-extra]')) b.setAttribute('aria-pressed', String(b.dataset.extra === 'none' ? !d.extras.length : d.extras.includes(b.dataset.extra as Accessory)))
    const arms = d.gauntlets === 'own' && armsOf(d) !== 'own' ? ` Comes with ${armsOf(d) === 'kote' ? 'samurai kote' : 'forged bracers'}.` : ''
    q('[data-note]').textContent = OUTFITS.find((x) => x.id === d.outfit)!.note + arms
    q<HTMLButtonElement>('[data-do="reset"]').disabled = isPlain(d)
    rewards.paint()
  }
  function choose(d: CharacterDesign): void {
    const was = getDesign(el)
    setDesign(el, d)
    paint()
    if (doll && fileFor(was) === fileFor(d) && (o.stage.gearNow(doll.cap) || !itemsOf(d).length)) dress()
    else void show()
  }

  // ---- turning and zooming
  let yaw = VIEW.turn, zoom = VIEW.start, drawn = 0, spin = 0
  const held = new Map<number, { x: number; y: number }>()
  const apart = (): number => {
    const [a, b] = [...held.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }
  const near = (k: number): void => {
    zoom = Math.min(VIEW.far, Math.max(VIEW.near, zoom * k))
  }
  stage.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return
    held.set(e.pointerId, { x: e.clientX, y: e.clientY })
    try {
      stage.setPointerCapture(e.pointerId)
    } catch {
      /* a scripted press */
    }
    spin = 0
    e.preventDefault()
  })
  stage.addEventListener('pointermove', (e) => {
    const p = held.get(e.pointerId)
    if (!p) return
    const was = apart()
    const dx = e.clientX - p.x
    p.x = e.clientX
    p.y = e.clientY
    if (held.size > 1) near(was / Math.max(1, apart()))
    else yaw += spin = dx * 0.0105
  })
  const letGo = (e: PointerEvent): void => void held.delete(e.pointerId)
  stage.addEventListener('pointerup', letGo)
  stage.addEventListener('pointercancel', letGo)
  stage.addEventListener('wheel', (e) => {
    e.preventDefault()
    near(Math.exp(Math.sign(e.deltaY) * Math.min(120, Math.abs(e.deltaY)) * 0.0016))
  }, { passive: false })

  // ---- every frame
  let last = performance.now(), w = 0, h = 0, slow = 0
  let nextMove = 0
  function frame(now: number): void {
    if (shut) return
    requestAnimationFrame(frame)
    const took = (now - last) / 1000
    const dt = Math.min(0.05, Math.max(0.001, took))
    last = now
    if (!renderer) return
    // (a device that cannot keep up gets a coarser picture, not a jerky one)
    slow = took > 0.045 && doll ? slow + 1 : 0
    if (slow > 5 && renderer.getPixelRatio() > 0.6) {
      renderer.setPixelRatio(Math.max(0.6, renderer.getPixelRatio() * 0.75))
      slow = 0
    }
    if (!held.size && Math.abs(spin) > 1e-4) yaw += spin *= Math.exp(-6 * dt)
    if (stage.clientWidth !== w || stage.clientHeight !== h) {
      w = stage.clientWidth
      h = stage.clientHeight
      renderer.setSize(w, h, false)
      camera.aspect = w / Math.max(1, h)
      camera.updateProjectionMatrix()
    }
    if (doll) {
      doll.cap.animator.update(dt, doll.state)
      doll.cap.lod.set(coarse ? 1 : 0)
    }
    rewards.frame(dt, doll?.cap.root ?? null)
    table.rotation.y = yaw
    // near: the face; far: head to foot (further off where the picture is narrow)
    const k = Math.min(1, Math.max(0, (zoom - VIEW.near) / (VIEW.start - VIEW.near)))
    const size = doll ? doll.cap.root.scale.y : 1
    const y = (VIEW.headY + (VIEW.bodyY - VIEW.headY) * k ** 0.8) * size
    camera.position.set(0, y + 0.1 + 0.28 * k, zoom * Math.max(1, 0.62 / Math.max(0.3, camera.aspect)))
    camera.lookAt(0, y, 0)
    renderer.render(scene, camera)
    drawn++
  }

  // ---- buttons, keys, closing
  overlay.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!b) return
    const d = getDesign(el)
    if (b.dataset.el && b.dataset.el !== el) {
      el = b.dataset.el as ElementId
      nextMove = 0
      paint()
      void show()
    } else if (b.dataset.outfit) choose({ ...d, outfit: b.dataset.outfit as OutfitTier })
    else if (b.dataset.gauntlets) choose({ ...d, gauntlets: b.dataset.gauntlets as Gauntlets })
    else if (b.dataset.extra === 'none') choose({ ...d, extras: [] })
    else if (b.dataset.extra) choose(toggleExtra(d, b.dataset.extra as Accessory))
    else if (b.dataset.do === 'reset') choose(plainDesign())
    else if (b.dataset.do === 'in') near(0.8)
    else if (b.dataset.do === 'out') near(1.25)
    else if (b.dataset.do === 'move') {
      const list = MOVES[el]
      doll?.cap.animator.motion?.body.event({ kind: 'play', role: list[nextMove++ % list.length] })
    } else if (b.dataset.do === 'done') close()
  })
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu'] as const) overlay.addEventListener(t, (e) => e.stopPropagation(), { passive: true })
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (overlay.contains(document.activeElement) && document.activeElement?.tagName === 'BUTTON' && !(document.activeElement as HTMLElement).dataset.do) return e.stopImmediatePropagation()
      yaw += e.key === 'ArrowLeft' ? -0.2 : 0.2
    } else if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') {
      if (e.key === 'Tab') {
        // (the focus stays in here)
        const all = [...overlay.querySelectorAll<HTMLButtonElement>('button:not([disabled])')]
        const i = all.indexOf(document.activeElement as HTMLButtonElement)
        all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus()
        e.preventDefault()
      }
    }
    e.stopImmediatePropagation() // (the game does not hear keys meanwhile)
  }
  function close(): void {
    if (shut) return
    shut = true
    info = null
    document.removeEventListener('keydown', onKey, true)
    overlay.remove()
    // the bodies go back empty-handed; what they share with the game stays
    for (const p of dolls.values()) void p.then((x) => {
      if (!x) return
      wearGear(x.cap, plainDesign(), el)
      x.cap.root.removeFromParent()
    })
    rewards.dispose()
    plinth.geometry.dispose()
    rim.geometry.dispose()
    scene.environment?.dispose()
    renderer?.dispose()
    renderer?.forceContextLoss()
    o.onClose?.()
  }
  document.addEventListener('keydown', onKey, true)
  if (document.pointerLockElement) document.exitPointerLock()
  document.body.append(overlay)
  info = () => ({ el, design: getDesign(el), ready: !!doll && wait.hidden, gear: gearInfo(doll?.cap), yaw: +yaw.toFixed(3), zoom: +zoom.toFixed(3), clip: doll?.cap.animator.motion?.shown.clip?.clip.name ?? null, drawn })
  paint()
  q<HTMLButtonElement>(`[data-el="${el}"]`).focus({ preventScroll: true })
  void show()
  requestAnimationFrame(frame)
}
