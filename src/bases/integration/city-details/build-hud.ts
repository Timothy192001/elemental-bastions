import * as THREE from 'three'
import type { BaseWalker } from '../../walker/index.ts'
import type { CityWorld } from './city.ts'
import { plots, structures, type Structure } from './construction.ts'

/** The numbered buttons and the pins in the world select the same set of plots. */
export class BuildHud {
  private readonly panel = document.createElement('section')
  private readonly pins = document.createElement('div')
  private readonly markers = new THREE.Group()
  private readonly frame = new THREE.RingGeometry(4.85, 5.1, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2).scale(1.08, 1, 0.78)
  private readonly ordinary = new THREE.MeshBasicMaterial({ color: 0xffedbe })
  private readonly selected = new THREE.MeshBasicMaterial({ color: 0xffbc38 })
  private readonly screen = new THREE.Vector3()
  private readonly walker: BaseWalker
  private readonly world: CityWorld
  private readonly root: HTMLElement
  private index = 0
  private kind: Structure = 'tower'

  constructor(root: HTMLElement, world: CityWorld, walker: BaseWalker) {
    this.root = root
    this.world = world
    this.walker = walker
    this.panel.className = 'ebct-builder'
    this.panel.setAttribute('aria-label', 'Build on base')
    this.panel.innerHTML = `
      <div class="ebct-row"><strong>Build on base</strong><button data-do="build">Done</button></div>
      <div class="ebct-plots">${plots.map((_, i) => `<button data-do="plot" data-index="${i}">${i + 1}</button>`).join('')}</div>
      <div class="ebct-row"><span></span><select aria-label="Structure">${Object.entries(structures).map(([k, name]) => `<option value="${k}">${name}</option>`).join('')}</select></div>
      <div class="ebct-row"><button data-do="place"></button><button data-do="remove">Remove</button></div>
      <small role="status"></small>`
    this.panel.querySelector('select')!.onchange = (e) => {
      this.kind = (e.target as HTMLSelectElement).value as Structure
      this.paint()
      root.querySelector('canvas')!.focus({ preventScroll: true })
    }
    this.panel.onwheel = (e) => e.stopPropagation()
    this.panel.onpointerdown = (e) => e.stopPropagation()
    this.pins.className = 'ebct-pins'
    plots.forEach(({ x, z }, i) => {
      const pin = document.createElement('button')
      pin.dataset.do = 'plot'
      pin.dataset.index = String(i)
      pin.tabIndex = -1
      this.pins.append(pin)
      const frame = new THREE.Mesh(this.frame, this.ordinary)
      frame.position.set(x, 0.025, z)
      this.markers.add(frame)
    })
    world.scene.add(this.markers)
    root.append(this.pins, this.panel)
    this.show(false)
  }

  get open() { return !this.panel.hidden }

  show(on: boolean) {
    this.panel.hidden = this.pins.hidden = !on
    this.markers.visible = on
    this.root.classList.toggle('ebct-building', on)
    this.root.querySelector('[data-do="build"]')!.setAttribute('aria-pressed', String(on))
    if (!on) return
    const { x, z } = this.walker.state
    const distance = (i: number) => Math.hypot(x - plots[i].x, z - plots[i].z)
    this.select(plots.reduce((best, _, i) => distance(i) < distance(best) ? i : best, 0))
  }

  private select(i: number) {
    this.index = i
    const { state, orbit } = this.walker
    orbit.leftYaw = orbit.leftPitch = 0
    orbit.pitch = 0.18
    orbit.yaw = Math.atan2(plots[i].x - state.x, plots[i].z - state.z)
    this.paint()
  }

  click(button: HTMLElement) {
    const action = button.dataset.do
    if (action === 'city' || action === 'outpost') {
      this.show(false)
      this.world.switchView(action, this.walker.state)
      for (const b of this.root.querySelectorAll<HTMLElement>('.ebct-views button')) b.setAttribute('aria-pressed', String(b.dataset.do === action))
      this.root.querySelector<HTMLElement>('[data-do="build"]')!.hidden = action === 'city'
    } else if (action === 'build') this.show(!this.open)
    else if (this.open && action === 'plot') this.select(Number(button.dataset.index))
    else if (this.open && (action === 'place' || action === 'remove')) {
      const b = this.world.settlement.buildings[this.index]
      if (action === 'place' && b?.level === 3) return
      const next = action === 'remove' ? null : { kind: b?.kind ?? this.kind, level: (b ? b.level + 1 : 1) as 1 | 2 | 3 }
      this.paint(this.world.place(this.index, next, this.walker.state))
    }
  }

  private paint(status = 'Select a plot by number or tap its marker.') {
    const { buildings } = this.world.settlement
    const b = buildings[this.index]
    const label = (i: number) => {
      const built = buildings[i]
      return 'Plot ' + (i + 1) + (built ? ' · ' + structures[built.kind] + ' · Lv ' + built.level : ' · Open')
    }
    this.panel.querySelector('span')!.textContent = b ? label(this.index) : 'Plot ' + (this.index + 1)
    this.panel.querySelector('select')!.hidden = !!b
    this.panel.querySelector<HTMLElement>('[data-do="remove"]')!.hidden = !b
    const place = this.panel.querySelector<HTMLButtonElement>('[data-do="place"]')!
    place.disabled = b?.level === 3
    place.textContent = b ? (place.disabled ? 'Max level' : 'Upgrade to Lv ' + (b.level + 1)) : 'Place ' + structures[this.kind]
    this.panel.querySelector('small')!.textContent = status
    for (const buttons of [this.panel.querySelector('.ebct-plots')!, this.pins]) {
      Array.from(buttons.children).forEach((el, i) => {
        el.setAttribute('aria-label', label(i))
        el.setAttribute('aria-pressed', String(i === this.index))
        el.classList.toggle('occupied', !!buildings[i])
      })
    }
    this.markers.children.forEach((mesh, i) => {
      ;(mesh as THREE.Mesh).material = i === this.index ? this.selected : this.ordinary
      this.pins.children[i].textContent = (buildings[i] ? '' : '+ ') + (i + 1)
    })
  }

  update(camera: THREE.Camera) {
    if (!this.open) return
    plots.forEach(({ x, z }, i) => {
      const p = this.screen.set(x, 1.8, z).project(camera)
      const el = this.pins.children[i] as HTMLElement
      el.hidden = Math.abs(p.z) > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1
      if (!el.hidden) el.style.transform = `translate(${(1 + p.x) * 50}vw,${(1 - p.y) * 50}vh) translate(-50%,-50%)`
    })
  }

  dispose() {
    this.markers.removeFromParent()
    this.frame.dispose()
    this.ordinary.dispose()
    this.selected.dispose()
    this.pins.remove()
    this.panel.remove()
  }
}
