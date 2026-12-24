/**
 * The 100-clip motion library in the running game: one shelf of clips for everybody, character-forge's characters and packs
 * on top of it (motion-loader.ts), who wears which character, and the effect cues their clips set off. game.ts says who is
 * on the field; nothing here decides a fight.
 */
import * as THREE from 'three'
import { bodyPart, loadBendPack } from './bending-body.ts'
import type { BendPart } from './bending-look.ts'
import { planBook, type PlanBook } from './bending.ts'
import { itemsOf, type GearKit } from './forge-gear.ts'
import type { CharacterDesign } from './character-design.ts'
import { lodsReady, setCaptainMaker, type Captain } from './captain.ts'
import type { ElementId } from './elements.ts'
import { gameShelf, wearMotion, type LibraryShelf, type Wardrobe } from './motion-body.ts'
import { pickCharacter, pickOutfit, type Wearer } from './motion-cast.ts'
import { showCue, type CueKit } from './motion-cues.ts'
import type { MotionDrive } from './motion-drive.ts'
import { MarkWatch, cueOf, ownCue, type Cue, type CueSpot } from './motion-hooks.ts'
import { isRole, type ExtraId, type RoleId } from './motion-roles.ts'
import type { FullLibrary } from './motion-library.ts'
import { forgeBody, forgeBook, forgeGear, forgeGearNow, forgeManifest, forgeReady, forgeRest, forgeSources, forgeStatus, forgeTidy, forgeWorn, loadForge, onForge } from './motion-loader.ts'
import { standInClip, timeFollows } from './motion-plans.ts'

/** What the game does for a cue that is not made of particles. */
export interface StageHost {
  kit: CueKit
  /** running water under this fighter's feet; false where nothing draws it (then particles have to do) */
  column(cap: Captain): boolean
  ground(x: number, z: number): number
  /** a footfall (`size` 0..1), the rush of a limb through the air, the camera, the held breath of a hard blow */
  step(cap: Captain, x: number, z: number, size: number): void
  /** dust a body raises by running, landing or falling, not by a move of its element */
  dust(cap: Captain, role: string, x: number, z: number, size: number): void
  swish(cap: Captain, x: number, y: number, z: number, size: number): void
  shake(x: number, z: number, size: number): void
  stop(cap: Captain, size: number): void
}

const PARTS: Record<CueSpot, readonly BendPart[]> = { feet: ['footL', 'footR'], handL: ['handL'], handR: ['handR'], hands: ['handL', 'handR'], body: ['chest'] }
/** the strongest blow of each element: what its Art looks like when an export has the clip */
const FINISHER: Record<ElementId, RoleId> = { earth: 'earth.finisher', water: 'water.finisher', fire: 'fire.finisher', air: 'air.slam' }
const AT = new THREE.Vector3()
const PART = new THREE.Vector3()

export class MotionStage {
  /** this match's captains move on the library */
  on = false
  private shelf: LibraryShelf | null = null
  private stand: Promise<LibraryShelf | null> | null = null
  /** the captains' own timing of the bending moves (the stand-in clips) */
  private own: PlanBook | null = null
  private readonly who = new WeakMap<THREE.Object3D, string>()
  private readonly without = new WeakSet<THREE.Object3D>()
  private readonly watch = new WeakMap<MotionDrive, MarkWatch>()
  private readonly waiting = new WeakMap<MotionDrive, { role: RoleId | ExtraId; or: RoleId | null; t: number }>()
  private books: { from: PlanBook; lib: FullLibrary; version: number; book: PlanBook }[] = []

  constructor(private readonly host: StageHost) {
    // packs come in behind the scenes: into the libraries that are there
    onForge(() => this.shelf?.refill((id) => this.wardrobe(id)))
    // every captain of the game, in every mode, is character-forge's fighter of that element
    setCaptainMaker({
      make: async (el) => {
        const id = await this.wear(el)
        return id === null ? null : this.body(id, el)
      },
      preload: async (el) => {
        const id = await this.wear(el)
        const one = id === null ? null : forgeBody(id, el)
        if (one) await lodsReady(one.root)
        return !!one
      },
    })
  }

  /** The exported character that stands for this element's captains, its body made; null when there is none to wear. */
  private async wear(el: ElementId): Promise<string | null> {
    await loadForge(false)
    // (one that cannot be worn is marked so, and the next one is asked)
    for (let id = this.character(el, 'trial'); id !== null; ) {
      if (await forgeWorn(id)) return id
      const next = this.character(el, 'trial', id)
      if (next === id) return null
      id = next
    }
    return null
  }

  /** Fetch the game's own clips and whatever was exported (once; asked again it looks for what is new); `body`: and the
   *  character that will be worn. Never rejects. */
  async load(body = true): Promise<void> {
    const [book] = await Promise.all([loadBendPack().catch(() => null), loadForge(body)])
    if (book) this.own = book
    this.shelf ??= await (this.stand ??= gameShelf().catch(() => null))
    if (!this.shelf) this.stand = null // (its file would not come: look again next time)
  }

  /** Which exported character a fighter wears, or null for the game's own captain. */
  character(el: ElementId, who: Wearer, taken: string | null = null): string | null {
    return pickCharacter(forgeStatus().characters, el, who, taken)
  }

  /** The exported character of this element in an outfit of the character designer's, or null when there is no such file. */
  outfit(el: ElementId, tier: string, who: Wearer): string | null {
    return tier === 'robes' ? null : pickOutfit(forgeStatus().characters, el, tier, who)
  }

  /** The character this element's captains wear, in this outfit if there is a file for it: a body to be looked at. */
  async model(el: ElementId, tier: string): Promise<{ cap: Captain; outfit: boolean } | null> {
    await loadForge(false)
    for (const id of [this.outfit(el, tier, 'trial'), this.character(el, 'trial')]) {
      const cap = id !== null && (await forgeWorn(id)) ? this.body(id, el) : null
      if (!cap) continue
      await this.posed(cap)
      return { cap, outfit: id === this.outfit(el, tier, 'trial') }
    }
    return null
  }

  /** Which exported character this body is (null: the game's own captain). */
  whose(cap: Captain): string | null {
    return this.who.get(cap.root) ?? null
  }

  /** character-forge's gauntlets and accessories for this body: what is here now ... */
  gearNow(cap: Captain): GearKit | null {
    const id = this.whose(cap)
    return id === null ? null : forgeGearNow(id)
  }

  /** ... and fetched, when the design has any (`id`: the character that will wear it). Never rejects. */
  async gear(id: string | null, d: CharacterDesign): Promise<GearKit | null> {
    return id === null || !itemsOf(d).length ? null : forgeGear(id).catch(() => null)
  }

  /** Outfits and gear that nobody of these wears are let go of. */
  tidy(keep: readonly (string | null)[]): void {
    forgeTidy(new Set(keep.filter((id): id is string => id !== null)))
  }

  /** Start fetching and making these characters, for the match that is probably next. */
  ahead(ids: readonly (string | null)[]): void {
    for (const id of new Set(ids)) if (id !== null) void forgeReady(id).catch(() => false)
  }

  /** Everything a match needs is in: these characters (null = the game's captains) and their clips, worked out ahead.
   *  Never rejects: a clip that cannot be worked out must not keep a match from starting. */
  async ready(ids: readonly (string | null)[], breath: () => Promise<void>, budget = 24): Promise<void> {
    try {
      const all = [...new Set(ids)]
      // (every body is asked for at once, not after the packs: a clip that comes late flows into a running match, a body does not)
      const come = await Promise.all(all.map((id) => forgeReady(id)))
      all.forEach((id, i) => come[i] && this.library(id))
      while (this.shelf && !this.shelf.warm(budget)) await breath()
    } catch (e) {
      console.warn('The motion library is not ready:', e)
    }
  }

  /** A fresh body of an exported character, for a fighter of this element. */
  body(id: string | null, el: ElementId): Captain | null {
    const cap = id === null ? null : forgeBody(id, el)
    if (cap) this.who.set(cap.root, id!)
    return cap
  }

  /** The drive that moves this captain, put on the first time it is asked for; null while the captain moves as ever. */
  drive(cap: Captain): MotionDrive | null {
    const had = cap.animator.motion
    if (had || !this.on || !this.shelf || this.without.has(cap.root)) return had
    const drive = wearMotion(cap, this.shelf, this.wardrobe(this.who.get(cap.root) ?? null))
    if (!drive) this.without.add(cap.root)
    return drive
  }

  /** The same for a body that is only shown (the character designer), whether a match moves on the library or not. */
  async posed(cap: Captain): Promise<MotionDrive | null> {
    await this.load(false)
    return cap.animator.motion ?? (this.shelf ? wearMotion(cap, this.shelf, this.wardrobe(this.who.get(cap.root) ?? null)) : null)
  }

  /** When what happens in each bending move, on the clips this character plays (null = the game's captains). */
  book(id: string | null): PlanBook {
    const from = forgeBook(id) ?? this.own ?? planBook()
    const lib = this.library(id)
    if (!lib) return from
    const had = this.books.find((b) => b.from === from && b.lib === lib && b.version === lib.version)
    if (had) return had.book
    const book = timeFollows(from, (role) => standInClip(lib.get(role), role))
    this.books = [...this.books.slice(-5), { from, lib, version: lib.version, book }]
    return book
  }

  /** Have a body do something by itself, `after` seconds from now (the bow before a round); a move or a hit cuts it.
   *  `or`: what it does where the export has no such clip. */
  play(cap: Captain | null | undefined, role: RoleId | ExtraId, after = 0, or: RoleId | null = null): void {
    const m = cap?.animator.motion
    if (m) this.waiting.set(m, { role, or, t: after })
  }

  /** An export's clip for this element's strongest blow, or null. */
  finisher(cap: Captain | null | undefined, el: ElementId): RoleId | null {
    return cap?.animator.motion?.body.lib.real(FINISHER[el]) ? FINISHER[el] : null
  }

  /** Once a frame for every body that was posed: what it was told to do, and the effects its clip marks now. */
  tick(cap: Captain, dt: number, yaw: number): void {
    const m = cap.animator.motion
    if (!m) return
    const next = this.waiting.get(m)
    if (next && (next.t -= dt) <= 0) {
      this.waiting.delete(m)
      const role = isRole(next.role) || m.body.lib.extra(next.role) ? next.role : next.or
      if (role) m.body.event({ kind: 'play', role })
    }
    let w = this.watch.get(m)
    if (!w) this.watch.set(m, (w = new MarkWatch()))
    const { clip, t } = m.shown
    w.step(clip, t, (mark, of) => {
      // (a stand-in's marks are only the library's own timing: the game shows its moves' effects itself)
      const cue = of.from === 'made' ? null : cueOf(mark.name)
      if (cue) this.show(cap, cue, yaw, m.element, of.role ?? '')
    })
  }

  private show(cap: Captain, cue: Cue, yaw: number, el: ElementId, role: string): void {
    AT.set(0, 0, 0)
    let n = 0
    for (const p of PARTS[cue.spot]) {
      if (!bodyPart(cap, p, PART)) continue
      AT.add(PART)
      n++
    }
    if (!n) return
    const { x, y, z } = AT.divideScalar(n)
    const h = this.host
    if (cue.kind === 'step') h.step(cap, x, z, cue.size)
    else if (cue.kind === 'dust' && !/^(earth|water|fire|air)\./.test(role)) h.dust(cap, role, x, z, cue.size)
    else if (cue.kind === 'swish') h.swish(cap, x, y, z, cue.size)
    else if (cue.kind === 'shake') h.shake(x, z, cue.size)
    else if (cue.kind === 'stop') h.stop(cap, cue.size)
    else if (cue.kind !== 'column' || !h.column(cap)) showCue(h.kit, ownCue(cue.kind, el), x, y, z, h.ground(x, z), yaw, cue.size)
  }

  private wardrobe(id: string | null): Wardrobe {
    return { id, sources: forgeSources(id), manifest: forgeManifest(id) }
  }

  private library(id: string | null): FullLibrary | null {
    const rest = id === null ? this.shelf?.rest : forgeRest(id)
    return rest ? (this.shelf?.for(rest, this.wardrobe(id)) ?? null) : null
  }

  /** For the test hooks: how many of the 100 roles an export fills, and what these bodies do now. */
  info(bodies: readonly { name: string; cap: Captain | null }[]): Record<string, unknown> {
    const s = forgeStatus()
    return {
      on: this.on, shelf: !!this.shelf, forge: { state: s.state, note: s.note, body: s.body, clips: s.clips, real: s.real, standIns: s.standIns, characters: s.characters, packs: s.packs, notes: s.notes },
      bodies: bodies.map(({ name, cap }) => {
        const m = cap?.animator.motion
        if (!cap || !m) return { name, motion: false }
        const { clip, t } = m.shown
        return { name, motion: true, character: this.who.get(cap.root) ?? null, state: m.body.graph.state, clip: clip?.clip.name ?? null, from: clip?.from ?? null, t: +t.toFixed(2), lift: +m.body.graph.lift.toFixed(3), hand: m.hand }
      }),
    }
  }
}
