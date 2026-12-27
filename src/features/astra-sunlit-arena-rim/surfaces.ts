import { Color, Mesh, MeshBasicMaterial, MeshStandardMaterial, ShaderMaterial, Vector3, type Object3D } from 'three'
import { currentMap } from '../../game/maps.ts'

// Keep the court program and its key intact. The masks already distinguish
// slabs, pools, earth and grass. Borrow their inputs only for a daylight draw.
export class Surfaces {
  private readonly colours = new Map<MeshStandardMaterial, { original: Color; tint: Color }>()
  private props?: MeshBasicMaterial
  private readonly contact = { value: 0 }
  private readonly off = new Map<MeshStandardMaterial | ShaderMaterial, () => void>()
  private readonly stone = new Color(1.26, 1.18, 1.08)
  private readonly green = new Color(0.81, 1.11, 0.83)
  private readonly pavers = new Set<Color>()
  private opacity = 0
  private daylight = 0

  readonly inspect = (o: Object3D): void => {
    if (o.name === 'ground') {
      const first = o.children[0]
      if (first instanceof Mesh && first.material instanceof MeshStandardMaterial)
        this.floor(first.material, currentMap().court?.stone !== 'cracked')
    }
    if (!(o instanceof Mesh)) return
    const m = o.material
    if (m instanceof MeshStandardMaterial) {
      if (m.name === 'courtyard-earth') return this.floor(m, false)
      if (this.colours.has(m)) return
      const grass = m.name === 'vibrant-turf' || (o.userData.onTerrain && m.alphaTest === 0.35 && m.map)
      if (!grass && m.name !== 'cd-cobble' && m.name !== 'cd-dressed' && !m.name.endsWith('-paver')) return
      this.colours.set(m, { original: m.color.clone(), tint: grass ? this.green : this.stone })
      if (!grass) this.pavers.add(m.color)
      m.addEventListener('dispose', this.forget)
    } else if (m instanceof MeshBasicMaterial && o.name === 'courtyard-contact') this.props = m
    else if (m instanceof ShaderMaterial && (o.name === 'contact-shadows' || o.name === 'hero-boot-contact')) this.boots(m)
  }

  private floor(m: MeshStandardMaterial, stone: boolean): void {
    if (this.off.has(m)) return
    const prior = m.onBeforeCompile
    let live = true
    const compile: typeof prior = (shader, renderer) => {
      prior.call(m, shader, renderer)
      if (!live) return
      const u = shader.uniforms
      const state = this
      const court = u.uCourtTint
      const lush = u.uLush
      const slab = u.ocSlabTint
      if (stone && court?.value instanceof Vector3) {
        const tint = new Vector3(1.24, 1.17, 1.09)
        const lit = new Vector3()
        u.uCourtTint = { get value() { return state.daylight ? lit.copy(court.value).multiply(tint).lerp(court.value, 1 - state.daylight) : court.value } }
      }
      if (lush) u.uLush = { get value() { return lush.value + state.daylight * Math.max(0, 0.95 - lush.value) } }
      if (slab?.value instanceof Color) {
        // This colour can also belong to a visible paver. Give the shader
        // its own copy so the pavement never receives the tint twice.
        const lit = new Color()
        u.ocSlabTint = { get value() { return state.daylight && !state.pavers.has(slab.value)
          ? lit.copy(slab.value).multiply(state.stone).lerp(slab.value, 1 - state.daylight) : slab.value } }
      }
      // The shadow governor sets the field's strength after the scene hook.
      // Read its final value at upload, without writing to the shared uniform.
      const ao = u.uAoK
      if (ao) {
        const contact = this.contact
        u.uAoK = { get value() { return ao.value + (1 - ao.value) * contact.value } }
      }
    }
    const remove = () => {
      live = false
      if (m.onBeforeCompile === compile) m.onBeforeCompile = prior
      m.removeEventListener('dispose', remove)
      this.off.delete(m)
    }
    m.onBeforeCompile = compile
    m.addEventListener('dispose', remove)
    this.off.set(m, remove)
  }

  // The existing instanced capsule fades heel and toe independently. Lift
  // the soft shoulder of its opacity curve, keeping air at zero and the
  // centre below one. Install once before warm-up, including on Low.
  private boots(m: ShaderMaterial): void {
    if (this.off.has(m)) return
    const original = m.fragmentShader
    const output = 'if (a < 0.004) discard;'
    if (!original.includes(output)) return
    const fragment = 'uniform float uSoleShade;\n' + original.replace(output,
      'a += uSoleShade * a * (1.0 - a);\n  ' + output)
    m.uniforms.uSoleShade = this.contact
    m.fragmentShader = fragment
    const remove = () => {
      if (m.fragmentShader === fragment) {
        m.fragmentShader = original
        delete m.uniforms.uSoleShade
        m.needsUpdate = true
      }
      m.removeEventListener('dispose', remove)
      this.off.delete(m)
    }
    m.addEventListener('dispose', remove)
    this.off.set(m, remove)
  }

  private readonly forget = (event: { target: MeshStandardMaterial }): void => {
    const m = event.target
    m.removeEventListener('dispose', this.forget)
    this.pavers.delete(m.color)
    this.colours.delete(m)
  }

  private readonly paint = (entry: { original: Color; tint: Color }, m: MeshStandardMaterial): void => {
    if (this.daylight) {
      entry.original.copy(m.color)
      m.color.multiply(entry.tint).lerp(entry.original, 1 - this.daylight)
    } else m.color.copy(entry.original)
  }

  apply(daylight: number, shade: number): void {
    this.daylight = daylight
    this.contact.value = shade
    if (this.props) {
      this.opacity = this.props.opacity
      this.props.opacity += (1 - this.opacity) * shade * 0.55
    }
    this.colours.forEach(this.paint)
  }

  restore(): void {
    if (!this.daylight) return
    this.daylight = 0
    this.contact.value = 0
    if (this.props) this.props.opacity = this.opacity
    this.colours.forEach(this.paint)
  }

  dispose(): void {
    this.restore()
    for (const off of this.off.values()) off()
    for (const m of this.colours.keys()) m.removeEventListener('dispose', this.forget)
    this.colours.clear()
    this.pavers.clear()
  }
}
