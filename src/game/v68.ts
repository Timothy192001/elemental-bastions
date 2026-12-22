import * as T from 'three'
import { CastClock, keys, moves, escapeMove } from './v68-moves.ts'
import { loadAvatar, type Avatar } from './v68-avatar.ts'

type Body = {
  x: number
  z: number
  yaw: number
  radius: number
  alive: boolean
  stunT: number
  frostT: number
  slowT: number
  mv: { y: number; grounded: boolean; vx: number; vz: number }
  figure: { root: T.Object3D }
}
type Host = {
  scene: T.Scene
  ground: (x: number, z: number) => number
  ready: () => boolean
  shake: (amount: number) => void
  hit: (damage: number, knock: number, ice: boolean) => void
  cover: (x: number, z: number, r: number, y: number) => boolean
  travel: (x: number, z: number) => void
  cleanse: () => void
}
const shapes = {
  rock: new T.DodecahedronGeometry(0.56),
  slab: new T.BoxGeometry(),
  shard: new T.ConeGeometry(0.55, 1, 5),
  water: new T.IcosahedronGeometry(0.5, 2),
  ring: new T.TorusGeometry(0.5, 0.022, 5, 32),
}
const stone = new T.MeshStandardMaterial({ color: 0x896346, flatShading: true })
const basalt = new T.MeshStandardMaterial({ color: 0x504339, flatShading: true })
const ice = new T.MeshStandardMaterial({
  color: 0x96edff,
  emissive: 0x2478a0,
  flatShading: true,
  transparent: true,
  opacity: 0.84,
})
const sea = new T.MeshStandardMaterial({
  color: 0x139ee8,
  emissive: 0x064d86,
  roughness: 0.14,
  transparent: true,
  opacity: 0.8,
})
const foam = new T.MeshBasicMaterial({ color: 0xe0ffff })
type Part = { mesh: T.Mesh; age: number; life: number; step: (u: number, dt: number) => void; tag: string }
const unit = (n: number) => Math.max(0, Math.min(1, n))
export class Bending {
  clock = new CastClock()
  private parts: Part[] = []
  private panel = document.createElement('div')
  private label = 'Loading robe'
  private avatar?: Avatar
  private disposed = false
  private yaw = 0
  lift = 0
  private spin = 0
  private host: Host
  private p: Body
  private foe: Body
  constructor(host: Host, p: Body, foe: Body, load = loadAvatar) {
    this.host = host
    this.p = p
    this.foe = foe
    this.panel.className = 'v68'
    this.panel.append(document.createElement('strong'))
    moves.forEach((m, i) => {
      const button = document.createElement('button')
      button.title = m.name + ' · ' + m.cost + ' stamina'
      button.onpointerdown = (e) => {
        e.stopPropagation()
        e.preventDefault()
        this.cast(i)
      }
      this.panel.append(button)
    })
    document.body.append(this.panel)
    window.addEventListener('keydown', this.key, true)
    this.hud()
    load()
      .then(({ avatar, label }) => {
        if (this.disposed) return
        this.avatar = avatar
        this.label = label
        this.hud()
        host.scene.add(avatar.root)
        this.draw()
      })
      .catch(() => {
        this.label = 'Trial fallback'
      })
  }
  private key = (e: KeyboardEvent) => {
    const i = keys.indexOf(e.key)
    if (i < 0 || e.ctrlKey || e.metaKey || e.altKey || !this.host.ready()) return
    e.stopImmediatePropagation()
    if (!e.repeat) this.cast(i)
  }
  private cast(i: number) {
    const p = this.p
    const trapped = p.frostT > 0 || p.stunT > 0
    if (
      !this.host.ready() ||
      !p.alive ||
      !this.foe.alive ||
      (!trapped && !p.mv.grounded) ||
      (p.stunT > 0 && i !== 11) ||
      !this.clock.start(i, trapped)
    )
      return
    this.yaw = p.yaw = Math.atan2(this.foe.x - p.x, this.foe.z - p.z)
  }
  private hud() {
    const c = this.clock
    const title = this.label + ' · ' + Math.floor(c.stamina) + ' / 100 · ' + (c.active?.name ?? 'Ready')
    if (this.panel.firstChild!.textContent !== title) this.panel.firstChild!.textContent = title
    moves.forEach((m, i) => {
      const b = this.panel.children[i + 1] as HTMLButtonElement
      const free = i === 11 && (this.p.frostT > 0 || this.p.stunT > 0)
      const s =
        keys[i] + '  ' + (free ? 'Break-Free' : m.name) + (c.cds[i] > 0 ? ' ' + Math.ceil(c.cds[i]) : '')
      if (b.textContent !== s) b.textContent = s
      b.disabled = !!c.active || c.cds[i] > 0 || (!free && c.stamina < m.cost)
    })
  }
  private at(side: number, forward: number, y: number) {
    const x = this.p.x + Math.sin(this.yaw) * forward + Math.cos(this.yaw) * side
    const z = this.p.z + Math.cos(this.yaw) * forward - Math.sin(this.yaw) * side
    return new T.Vector3(x, this.host.ground(x, z) + y, z)
  }
  private part(
    tag: string,
    shape: keyof typeof shapes,
    mat: T.Material,
    pos: T.Vector3,
    w: number,
    h: number,
    d: number,
    life: number,
  ) {
    const mesh = new T.Mesh(shapes[shape], mat)
    mesh.scale.set(w, h, d)
    mesh.position.copy(pos)
    mesh.rotation.y = this.yaw
    this.host.scene.add(mesh)
    const part: Part = { tag, mesh, age: 0, life, step: () => {} }
    this.parts.push(part)
    return part
  }
  private remove(tag: string) {
    for (const part of this.parts) if (part.tag === tag) part.life = 0
  }
  private spray(pos: T.Vector3, mat: T.Material) {
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4,
        r = 0.5 + (i % 4) * 0.32
      const bit = this.part('dust', 'rock', mat, pos, 0.11, 0.19, 0.09, 0.38)
      bit.step = (u) => {
        bit.mesh.position.set(
          pos.x + Math.cos(a) * u * r,
          pos.y + u * (3 + (i % 3) - 5 * u),
          pos.z + Math.sin(a) * u * r,
        )
        bit.mesh.scale.setScalar(0.13 * (1 - u))
      }
    }
  }
  private contact(pos: T.Vector3, r: number, damage: number, knock: number, frozen = false) {
    if (this.host.cover(pos.x, pos.z, r, pos.y)) return true
    const f = this.foe
    if (
      !f.alive ||
      Math.hypot(f.x - pos.x, f.z - pos.z) > r + f.radius ||
      Math.abs(this.host.ground(f.x, f.z) + f.mv.y + 1 - pos.y) > 1 + r
    )
      return false
    this.host.hit(damage, knock, frozen)
    this.spray(pos.clone(), frozen ? ice : stone)
    return true
  }
  private shot(
    kind: 'slab' | 'split' | 'jet' | 'ice' | 'rush',
    side: number,
    speed: number,
    r: number,
    damage: number,
  ) {
    const rock = kind === 'slab' || kind === 'split',
      wave = kind === 'rush',
      dart = kind === 'ice'
    const start = this.at(side, kind === 'split' ? 1.55 : kind === 'slab' ? 1.15 : 0.75, wave ? 0.85 : 1.15)
    const bone = this.avatar?.root.getObjectByName(dart && side > 0 ? 'hand_r' : 'hand_l')
    if ((dart || kind === 'jet') && bone) bone.getWorldPosition(start)
    const yaw = this.yaw + (kind === 'split' ? side * 0.85 : 0)
    const b = this.part(
      'shot',
      rock ? 'rock' : dart ? 'shard' : 'water',
      rock ? stone : dart ? ice : sea,
      start,
      2 * r,
      wave ? 1.8 : dart ? 1.05 : r * 1.6,
      rock ? 0.48 : dart ? 0.32 : wave ? 1.5 : 1.6,
      wave ? 13 / 30 : 20 / speed,
    )
    b.mesh.rotation.y = yaw
    if (dart) b.mesh.rotateX(Math.PI / 2)
    if (wave) {
      for (let i = -3; i <= 3; i++) {
        const crest = new T.Mesh(shapes.water, i % 2 ? foam : ice)
        crest.position.set(i * 0.13, 0.33 - 0.015 * i * i, 0.16)
        crest.scale.set(0.19, 0.24, 0.28)
        b.mesh.add(crest)
      }
    }
    b.step = () => {
      const pos = b.mesh.position
      pos.x = start.x + Math.sin(yaw) * speed * b.age
      pos.z = start.z + Math.cos(yaw) * speed * b.age
      if (rock) b.mesh.rotation.x = b.age * 4
      if (wave) pos.y = this.host.ground(pos.x, pos.z) + 0.85
      if (this.contact(pos, r, damage, wave ? 8 : 3, dart)) b.life = 0
    }
  }
  // Same oriented volumes for incoming shots and the visible cover.
  blocks(x: number, y: number, z: number, r: number) {
    return this.parts.some(({ tag, mesh, life }) => {
      if (tag !== 'cover' || life <= 0) return false
      const dx = x - mesh.position.x,
        dz = z - mesh.position.z,
        a = mesh.rotation.y
      return (
        Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) <= mesh.scale.x / 2 + r &&
        Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) <= mesh.scale.z / 2 + r &&
        Math.abs(y - mesh.position.y) <= mesh.scale.y / 2 + r
      )
    })
  }
  private wall(kind: string) {
    const wedge = kind === 'wedge',
      block = kind === 'block',
      wet = kind === 'waterWall'
    const n = wedge ? 2 : block ? 1 : 7,
      w = wedge ? 0.86 : block ? 0.95 : wet ? 0.26 : 0.25
    const depth = wedge ? 1.55 : block ? 0.95 : wet ? 1.3 : 1.25
    for (let i = 0; i < n; i++) {
      const side = i - (n - 1) / 2,
        base = this.at(side * w, depth, 0)
      const h = wedge ? 1.45 : block ? 1.25 : (wet ? 1.45 : 1.35) - Math.abs(side) * 0.045
      const b = this.part(
        'cover',
        'slab',
        wet ? sea : i % 2 ? stone : basalt,
        base,
        w,
        0.01,
        wet ? 0.16 : 0.3,
        (wedge ? 4 : block ? 24 : wet ? 19 : 16) / 30,
      )
      if (wedge) b.mesh.rotation.y += side * 0.95
      b.step = (u) => {
        const k = unit((b.age * 30) / (wedge ? 2 : wet ? 5 : 8))
        b.mesh.scale.y = h * k
        b.mesh.position.y = base.y + (h * k) / 2
        if (block && u > 0.75) b.mesh.position.copy(this.at(0, depth + (u - 0.75) * 2.4, h / 2))
      }
    }
    this.spray(this.at(0, depth, 0.1), wet ? foam : stone)
  }
  private emit = (event: string) => {
    const shake = (k: number) => this.host.shake(k * 0.32)
    switch (event) {
      case 'stomp':
        this.spray(this.at(0.2, 0.15, 0.08), stone)
        break
      case 'wedge':
      case 'wall':
      case 'waterWall':
      case 'block':
        this.remove('charge')
        this.wall(event)
        shake(event === 'wedge' ? 0.5 : 0.4)
        break
      case 'split':
        this.remove('cover')
        for (const side of [-0.38, 0.38]) this.shot('split', side, 9, 0.52, 16)
        break
      case 'freeze':
        for (const b of this.parts) if (b.tag === 'cover') b.mesh.material = ice
        shake(0.2)
        break
      case 'slab': {
        const b = this.part('charge', 'rock', stone, this.at(0, 1.15, 0), 1.24, 1, 0.48, 14 / 30)
        b.step = (u) => b.mesh.position.copy(this.at(0, 1.15, 1.15 * Math.sin((u * Math.PI) / 2)))
        break
      }
      case 'launch':
        this.remove('charge')
        this.shot('slab', 0, 13, 0.62, 32)
        shake(0.5)
        break
      case 'gloves':
        for (const s of [-1, 1]) {
          const b = this.part('glove', 'rock', basalt, this.at(0.4 * s, 0.5, 1.3), 0.44, 0.5, 0.45, 36 / 30)
          b.step = () => {
            const bone = this.avatar?.root.getObjectByName(s < 0 ? 'hand_l' : 'hand_r')
            if (bone) bone.getWorldPosition(b.mesh.position)
          }
        }
        break
      case 'uppercut':
      case 'hammer':
      case 'push': {
        const slam = event === 'hammer'
        this.contact(this.at(0, 1.15, 1), 1.05, slam ? 30 : 18, slam ? 7 : event === 'push' ? 6 : 0)
        this.spray(this.at(0, 1.2, slam ? 0.1 : 1), basalt)
        shake(slam ? 0.5 : 0.7)
        break
      }
      case 'impact':
        shake(0.8)
        break
      case 'spikes':
      case 'wave2': {
        const first = event === 'spikes'
        let hit = false
        for (let i = 0; i < (first ? 3 : 2); i++) {
          const pos = this.at((i - (first ? 1 : 0.5)) * 0.84, first ? 1.6 : 2.6, 0)
          const b = this.part(
            'spike',
            'shard',
            i % 2 ? stone : basalt,
            pos,
            0.95,
            0.01,
            0.95,
            (first ? 22 : 11) / 30,
          )
          b.mesh.rotateX(0.21)
          b.step = () => {
            const h = 1.95 * unit((b.age * 30) / 4)
            b.mesh.scale.y = h
            b.mesh.position.y = pos.y + h / 2
            if (!hit && h > 0.6) hit = this.contact(b.mesh.position, 0.52, 22, 2)
          }
        }
        shake(0.9)
        break
      }
      case 'ride': {
        const b = this.part('platform', 'rock', basalt, this.at(0, 0, 0), 1.4, 0.42, 1.85, 52 / 30)
        b.step = (u) => {
          b.mesh.position.copy(this.at(0, 0, this.lift - 0.14))
          b.mesh.rotation.z = Math.sin(u * 6) * 0.13
        }
        break
      }
      case 'land':
        this.spray(this.at(0, 0, 0.12), stone)
        shake(0.3)
        break
      case 'slip': {
        const b = this.part('slip', 'ring', foam, this.at(0, 0, 0.8), 1.6, 1.6, 1.6, 17 / 30)
        b.mesh.rotateX(1.2)
        b.step = (u) => b.mesh.scale.setScalar(1 + u * 2)
        break
      }
      case 'sphere':
      case 'gather': {
        const big = event === 'sphere'
        const b = this.part('charge', 'water', sea, this.at(0, 0.38, 1.3), 0.2, 0.2, 0.2, big ? 19 / 30 : 0.5)
        b.step = (u) => {
          b.mesh.scale.setScalar(0.16 + (big ? 1.5 : 0.38) * u)
          if (big) b.mesh.position.copy(this.at(0, 0.18, 1.6 + 1.26 * u))
          else this.avatar?.root.getObjectByName('hand_r')?.getWorldPosition(b.mesh.position)
        }
        break
      }
      case 'jet':
        this.remove('charge')
        this.shot('jet', 0, 14, 0.2, 10)
        break
      case 'right':
      case 'left':
        this.remove('charge')
        this.shot('ice', event === 'right' ? 0.24 : -0.24, 16, 0.22, 13)
        break
      case 'rush':
        this.remove('charge')
        this.shot('rush', 0, 7, 1.2, 45)
        shake(0.6)
        break
      case 'shell':
        this.part('shell', 'rock', ice, this.at(0, 0, 1), 1.35, 2.25, 1.35, 25 / 30)
        break
      case 'crack':
        this.spray(this.at(0, 0.4, 1.3), foam)
        break
      case 'burst':
        this.remove('shell')
        this.host.cleanse()
        this.spray(this.at(0, 0, 1.1), ice)
        this.contact(this.at(0, 0, 1), 2, 12, 7, true)
        shake(0.9)
        break
      case 'off':
      case 'release':
        for (const tag of ['cover', 'glove', 'spike', 'charge']) this.remove(tag)
    }
  }
  step(dt: number) {
    const c = this.clock,
      p = this.p
    if (!p.alive || !this.foe.alive) {
      this.reset()
      return
    }
    // Track the target through the windup, then commit to one lane.
    const release = [20, 14, 20, 25, 12, 18, 11, 4, 21, 18, 16, 27]
    if (c.active && c.frame < release[moves.indexOf(c.active)])
      this.yaw = Math.atan2(this.foe.x - p.x, this.foe.z - p.z)
    if (p.stunT > 0 && c.active && !c.immune && c.active !== escapeMove) {
      c.active = null
      for (const b of this.parts) if (b.tag !== 'shot') b.life = 0
    }
    const before = c.frame,
      previousTime = c.time
    c.step(dt, this.emit)
    this.lift = this.spin = 0
    if (c.active) {
      p.yaw = this.yaw
      if (c.active === moves[8] && before < 29) {
        for (const f of [23, 25, 27]) if (before < f && c.frame >= f) this.shot('jet', 0, 14, 0.2, 10)
      }
      const ride = c.active === moves[6],
        dodge = c.active === moves[7],
        rush = c.active === moves[11]
      if (ride || dodge || rush) {
        const u = unit((c.time * 30 - (ride ? 10 : dodge ? 3 : 26)) / (ride ? 52 : dodge ? 17 : 13))
        if (ride) this.lift = Math.sin(Math.PI * u) * 1.35
        if (dodge) this.spin = Math.PI * 2 * u
        const prev = unit((previousTime * 30 - (ride ? 10 : dodge ? 3 : 26)) / (ride ? 52 : dodge ? 17 : 13))
        if (u > prev) {
          const a = this.yaw + (dodge ? Math.PI / 2 : 0),
            d = ((u - prev) * (ride ? 52 * 5 : dodge ? 17 * 6 : 13 * 7)) / 30
          this.host.travel(Math.sin(a) * d, Math.cos(a) * d)
        }
      }
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const b = this.parts[i]
      b.age += dt
      if (b.life > 0) b.step(unit(b.age / b.life), dt)
      if (b.age >= b.life) {
        b.mesh.removeFromParent()
        this.parts.splice(i, 1)
      }
    }
    this.hud()
  }
  draw() {
    const p = this.p,
      a = this.avatar
    if (!a) return
    a.root.visible = p.alive
    if (!p.alive) return
    p.figure.root.visible = false
    a.root.position.copy(this.at(0, 0, p.mv.y + this.lift))
    a.root.rotation.y = (this.clock.active ? this.yaw : p.yaw) + this.spin
    a.sample(this.clock)
    if (!this.clock.active && Math.hypot(p.mv.vx, p.mv.vz) > 0.2) a.stride(p.figure.root)
  }
  reset() {
    for (const b of this.parts) b.mesh.removeFromParent()
    this.parts = []
    this.clock = new CastClock()
    this.spin = this.lift = 0
    this.hud()
  }
  dispose() {
    this.disposed = true
    this.reset()
    this.avatar?.root.removeFromParent()
    this.p.figure.root.visible = true
    this.panel.remove()
    window.removeEventListener('keydown', this.key, true)
  }
}
