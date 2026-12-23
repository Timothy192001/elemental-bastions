/**
 * The 100 animation roles (100-clip motion library): everything a fighter's body can be asked to do, by a short name
 * that never changes. The game asks for roles; which clip plays a role comes from character-forge's
 * `animation-manifest.json` (motion-manifest.ts), else from the clips the game already has (motion-fallback.ts).
 * How to export for these roles: docs/forge-drop-in.md. Pure, tested in motion-manifest.test.ts.
 */

export type RoleGroup = 'move' | 'defend' | 'earth' | 'water' | 'fire'
export type Bend = 'earth' | 'stone' | 'water' | 'ice' | 'fire' | 'air'

export interface Role {
  id: RoleId
  group: RoleGroup
  /** plain name, for the checker and the lab */
  title: string
  loop: boolean
  /** about how long it lasts (s); a loop: one turn of it */
  seconds: number
  /**
   * How a clip without a `role` of its own is recognised: any of these word lists (split by `|`) that is wholly in its
   * name; the longest one found wins. `!word` must not be there.
   */
  words: string
}

// id, title, seconds, loop, words
type Row = readonly [string, string, number, 0 | 1, string]

const MOVE = [
  ['idle.earth', 'Earth stance', 2, 1, 'idle earth | stance earth | earth combat idle | combat idle | idle combat | idle ready | idle loop | idle !stone !water !ice !fire !air !to !relaxed'],
  ['idle.stone', 'Stone stance', 2, 1, 'idle stone | stance stone | stone combat idle'],
  ['idle.water', 'Water stance', 2, 1, 'idle water | stance water | water combat idle'],
  ['idle.fire', 'Fire stance', 2, 1, 'idle fire | stance fire | fire combat idle'],
  ['idle.air', 'Air stance', 2, 1, 'idle air | stance air | air combat idle'],
  ['walk.f', 'Walk forward', 1.1, 1, 'walk forward | walk fwd | walk f | walk loop | walk !back !backward !bwd !left !right !l !r !b'],
  ['walk.b', 'Walk backward', 1.1, 1, 'walk backward | walk back | walk bwd | walk b'],
  ['walk.l', 'Walk left', 1.1, 1, 'walk left | walk l | walk strafe left | strafe walk l'],
  ['walk.r', 'Walk right', 1.1, 1, 'walk right | walk r | walk strafe right | strafe walk r'],
  ['jog.f', 'Jog forward', 0.8, 1, 'jog forward | jog fwd | jog f | run forward | run fwd | run f | jog loop | jog !back !backward !bwd !left !right !l !r !b | run !back !backward !bwd !left !right !l !r !b !stop !start !sprint'],
  ['jog.b', 'Jog backward', 0.8, 1, 'jog backward | jog back | jog bwd | jog b | run backward | run back | run bwd | run b'],
  ['jog.l', 'Jog left', 0.8, 1, 'jog left | jog l | run left | run l | strafe left | strafe l | jog strafe left'],
  ['jog.r', 'Jog right', 0.8, 1, 'jog right | jog r | run right | run r | strafe right | strafe r | jog strafe right'],
  ['sprint', 'Sprint', 0.65, 1, 'sprint !start !stop !to'],
  ['start', 'Start running', 0.6, 0, 'start | start run | run start | sprint start | jog start | idle to run | idle to sprint'],
  ['stop', 'Hard stop', 0.6, 0, 'stop | hard stop | run stop | sprint stop | run to idle'],
  ['pivot.90', 'Quarter turn', 0.5, 0, 'pivot 90 | turn 90 | pivot quarter | quarter turn'],
  ['pivot.180', 'Half turn', 0.6, 0, 'pivot 180 | turn 180 | pivot half | half turn | about face'],
  ['jump', 'Jump', 0.4, 0, 'jump | jump start | jump takeoff | jump up | takeoff !apex !land !loop !fall !wind'],
  ['apex', 'In the air', 0.8, 1, 'jump apex | apex | jump loop | jump air | fall loop | falling | in air'],
  ['land.soft', 'Soft landing', 0.4, 0, 'land soft | soft land | jump land | landing | land !roll !hard'],
  ['land.roll', 'Rolling landing', 0.9, 0, 'land roll | roll land | landing roll | land hard | hard landing | roll !dodge !evade'],
] as const satisfies readonly Row[]

const DEFEND = [
  ['dodge.spin', 'Spinning dodge', 1, 0, 'dodge spin | spin dodge | evade spin | spin evade | dodge roll | evade roll | dodge | s04 !dash !back !left !right !mirror'],
  ['dash.f', 'Dash forward', 0.45, 0, 'dash forward | dash fwd | dash f | evade forward | evade fwd | evade f | evade dash forward'],
  ['dash.b', 'Dash back', 0.45, 0, 'dash backward | dash back | dash bwd | dash b | evade back | evade backward | evade bwd | evade b !flip !backflip'],
  ['dash.l', 'Dash left', 0.45, 0, 'dash left | dash l | evade left | evade l'],
  ['dash.r', 'Dash right', 0.45, 0, 'dash right | dash r | evade right | evade r'],
  ['duck', 'Duck', 0.6, 0, 'duck | duck under | crouch dodge'],
  ['backflip', 'Backflip', 0.9, 0, 'backflip | back flip | flip back'],
  ['guard.earth', 'Earth guard', 0.8, 1, 'guard earth | block earth guard | earth guard | parry earth | earth parry | guard stone | stone guard'],
  ['guard.water', 'Water guard', 0.8, 1, 'guard water | water guard | parry water | water parry | water block'],
  ['guard.fire', 'Fire guard', 0.8, 1, 'guard fire | fire guard | parry fire | fire parry | fire block'],
  ['guard.air', 'Air guard', 0.8, 1, 'guard air | air guard | parry air | air parry | air block'],
  ['hit.front', 'Hit from the front', 0.45, 0, 'hit front | hit reaction front | hurt front | flinch front | hit f | hit fwd | hit chest | hit head'],
  ['hit.back', 'Hit from behind', 0.45, 0, 'hit back | hit reaction back | hurt back | flinch back | hit b | hit behind'],
  ['hit.left', 'Hit from the left', 0.45, 0, 'hit left | hit reaction left | hurt left | flinch left | hit l'],
  ['hit.right', 'Hit from the right', 0.45, 0, 'hit right | hit reaction right | hurt right | flinch right | hit r'],
  ['knockback', 'Knocked back', 0.8, 0, 'knockback | knock back | stagger back | stagger !down !knockdown'],
  ['knockdown', 'Knocked down', 1.2, 0, 'knockdown | knock down | fall down | death'],
  ['kipup', 'Kip-up', 0.9, 0, 'kipup | kip up | get up | getup | rise up'],
  ['breakfree', 'Break free', 1.8, 0, 'breakfree | break free | r01 | s05'],
  ['recover', 'Catch breath', 2, 0, 'recover | recovery | stamina recovery | stamina recover | catch breath | exhausted'],
] as const satisfies readonly Row[]

const EARTH = [
  ['earth.splitstone', 'Splitstone', 1.5, 0, 'splitstone | split stone | wedge split | e01'],
  ['earth.wall', 'Stone Wall', 1.6, 0, 'stone wall | stonewall | earth wall | e02'],
  ['earth.slab', 'Slab Shot', 1.2, 0, 'slab shot | slabshot | slab shot quick | slab quick | earth slab | e03 !charged'],
  ['earth.slab.charged', 'Slab Shot, charged', 1.6, 0, 'slab shot charged | slab charged | slabshot charged | charged slab | earth slab charged | slab shot charge | slab charge'],
  ['earth.gauntlets', 'Rock Gauntlets on', 0.8, 0, 'gauntlets equip | gauntlet equip | equip gauntlets | rock gauntlets | gauntlets | e04 !uppercut !hook !hammer'],
  ['earth.gauntlets.uppercut', 'Gauntlet uppercut', 0.7, 0, 'gauntlets uppercut | gauntlet uppercut | uppercut'],
  ['earth.gauntlets.hook', 'Gauntlet hook', 0.7, 0, 'gauntlets hook | gauntlet hook | hook'],
  ['earth.gauntlets.hammer', 'Double hammer', 0.9, 0, 'gauntlets hammer | gauntlet hammer | gauntlets double hammer | double hammer | hammer'],
  ['stone.block', 'Earth Block', 1.4, 0, 'earth block | earthblock | stone block | s01'],
  ['stone.spikes', 'Mountain Spikes', 1.6, 0, 'mountain spikes | mountainspikes | mountain spikes twin fist | mountain spikes twin | stone spikes | spikes twin fist | spikes twin | s02 !line !ice'],
  ['stone.spikes.line', 'Mountain Spikes, line', 1.6, 0, 'mountain spikes line | mountainspikes line | stone spikes line | spikes line'],
  ['stone.ride.mount', 'Stone Ride, up', 0.7, 0, 'stone ride mount | stoneride mount | ride mount | stone ride | stoneride | s03 !surf !lean !dismount !off'],
  ['stone.ride.surf', 'Stone Ride, surfing', 1, 1, 'stone ride surf | stoneride surf | ride surf | stone surf'],
  ['stone.ride.leanL', 'Stone Ride, lean left', 1, 1, 'stone ride lean l | stone ride lean left | stoneride lean l | stoneride lean left | ride lean l | ride lean left'],
  ['stone.ride.leanR', 'Stone Ride, lean right', 1, 1, 'stone ride lean r | stone ride lean right | stoneride lean r | stoneride lean right | ride lean r | ride lean right'],
  ['stone.ride.dismount', 'Stone Ride, off', 0.9, 0, 'stone ride dismount | stoneride dismount | stone ride aerial dismount | ride dismount | aerial dismount | stone ride off'],
  ['earth.stomp', 'Seismic Stomp', 1, 0, 'seismic stomp | seismicstomp | earth stomp | stomp'],
  ['earth.boulder', 'Boulder Hurl', 1.4, 0, 'boulder hurl | boulderhurl | boulder throw | boulder'],
  ['earth.fissure', 'Ground Fissure', 1.3, 0, 'ground fissure | groundfissure | fissure'],
  ['earth.pillar', 'Pillar Launch', 1.2, 0, 'pillar launch | pillarlaunch | earth pillar | pillar'],
  ['earth.shield', 'Rock Shield Push', 1.3, 0, 'rock shield push | rockshield push | rock shield | rockshield | shield push | earth shield'],
  ['earth.finisher', 'Earth finisher', 2, 0, 'earth finisher | stone finisher | finisher earth'],
] as const satisfies readonly Row[]

const WATER = [
  ['water.jet', 'Water Jet', 1.4, 0, 'water jet | waterjet | water jet burst | w01 !sweep'],
  ['water.jet.sweep', 'Water Jet, sweep', 1.6, 0, 'water jet sweep | waterjet sweep | jet sweep'],
  ['ice.wall', 'Ice Wall', 1.6, 0, 'ice wall | icewall | w02'],
  ['ice.spikes', 'Ice Spikes', 1.5, 0, 'ice spikes | icespikes | ice spikes thrust | w03 !barrage'],
  ['ice.spikes.barrage', 'Ice Spikes, barrage', 1.7, 0, 'ice spikes barrage | icespikes barrage | ice barrage'],
  ['water.tide.sphere', 'Tidal Rush, the sphere', 1, 0, 'tidal rush sphere | tidalrush sphere | tidal rush overhead sphere | tidal rush gather | tide sphere | tidal rush | tidalrush | w04 !surge !forward'],
  ['water.tide.surge', 'Tidal Rush, the surge', 1.1, 0, 'tidal rush surge | tidalrush surge | tidal rush forward surge | tide surge'],
  ['water.whip.1', 'Water Whip 1', 0.6, 0, 'water whip 1 | water whip 01 | waterwhip 1 | whip 1 | whip 01 | water whip a'],
  ['water.whip.2', 'Water Whip 2', 0.6, 0, 'water whip 2 | water whip 02 | waterwhip 2 | whip 2 | whip 02 | water whip b'],
  ['water.whip.3', 'Water Whip 3', 0.6, 0, 'water whip 3 | water whip 03 | waterwhip 3 | whip 3 | whip 03 | water whip c'],
  ['water.whip.4', 'Water Whip 4', 0.8, 0, 'water whip 4 | water whip 04 | waterwhip 4 | whip 4 | whip 04 | water whip d'],
  ['ice.nova', 'Frost Nova', 1.2, 0, 'frost nova | frostnova | ice nova | nova'],
  ['water.surf', 'Wave Surf', 1.2, 1, 'wave surf | wavesurf | water surf'],
  ['water.ring', 'Water Ring Shield', 1.2, 0, 'water ring shield | water ring | waterring | ring shield'],
  ['water.heal', 'Healing Stance', 2, 0, 'healing stance | healingstance | water heal | healing | heal'],
  ['water.mist', 'Mist Step', 0.7, 0, 'mist step | miststep | mist'],
  ['ice.prison', 'Ice Prison', 1.2, 0, 'ice prison | iceprison | prison'],
  ['water.finisher', 'Tsunami finisher', 2.2, 0, 'tsunami finisher | tsunami | water finisher | finisher water'],
] as const satisfies readonly Row[]

const FIRE = [
  ['fire.jab.l', 'Flame jab, left', 0.45, 0, 'fire jab left | fire jab l | flame jab left | flame jab l | jab left | jab l | fire jab 1 | jab 1'],
  ['fire.jab.r', 'Flame jab, right', 0.45, 0, 'fire jab right | fire jab r | flame jab right | flame jab r | jab right | jab r | fire jab 2 | jab 2'],
  ['fire.kick', 'Spinning flame kick', 0.9, 0, 'spin flame kick | flame kick | fire kick | fire spin kick | spin kick'],
  ['fire.arc.l', 'Flame arc, left', 0.7, 0, 'fire arc left | fire arc l | flame arc left | flame arc l | arc left | arc l | fire arc sweep | arc sweep | fire arc low'],
  ['fire.arc.r', 'Flame arc, right', 0.7, 0, 'fire arc right | fire arc r | flame arc right | flame arc r | arc right | arc r | fire arc rising | arc rising | fire arc high'],
  ['fire.dash', 'Jet dash', 0.6, 0, 'jet dash | jetdash | fire jet dash | fire dash | flame dash'],
  ['fire.ball', 'Fireball', 1, 0, 'fireball | fire ball'],
  ['fire.lightning', 'Lightning draw', 1.3, 0, 'lightning draw | lightning'],
  ['fire.finisher', 'Fire finisher', 2, 0, 'fire finisher | flame finisher | finisher fire'],
  ['air.push', 'Gale push', 0.7, 0, 'gale push | galepush | air push | wind push | gale'],
  ['air.cyclone', 'Cyclone spin', 1.1, 0, 'cyclone spin | cyclone | air cyclone'],
  ['air.scooter', 'Air scooter', 1, 1, 'air scooter | airscooter | scooter'],
  ['air.leap', 'Wind leap', 0.9, 0, 'wind leap | windleap | air leap'],
  ['air.slam', 'Dive slam', 1.1, 0, 'dive slam | diveslam | air slam'],
  ['air.blade', 'Wind blade', 0.8, 0, 'wind blade | windblade | air blade'],
  ['air.vacuum', 'Vacuum pull', 1.1, 0, 'vacuum pull | vacuum | air vacuum'],
  ['air.deflect', 'Deflect vortex', 0.8, 0, 'deflect vortex | deflect | air deflect | vortex'],
  ['air.emote', 'Duel emote', 2, 0, 'duel emote | emote | taunt | bow'],
] as const satisfies readonly Row[]

export type RoleId =
  | (typeof MOVE)[number][0]
  | (typeof DEFEND)[number][0]
  | (typeof EARTH)[number][0]
  | (typeof WATER)[number][0]
  | (typeof FIRE)[number][0]

const table = (group: RoleGroup, rows: readonly Row[]): Role[] =>
  rows.map(([id, title, seconds, loop, words]) => ({ id: id as RoleId, group, title, seconds, loop: !!loop, words }))

/** All 100, in order. */
export const ROLES: readonly Role[] = [...table('move', MOVE), ...table('defend', DEFEND), ...table('earth', EARTH), ...table('water', WATER), ...table('fire', FIRE)]

const BY_ID = new Map<string, Role>(ROLES.map((r) => [r.id, r]))

/** Clips an export may bring beside the 100, with the one thing the game does with each. */
export const EXTRAS = {
  'water.column': { title: 'Rising water column', use: "a water bender's second jump", words: 'water rising column | rising water column | water column rise | water column | rising column' },
  'match.intro': { title: 'Up from one knee', use: 'both fighters, before the first round of Trial 2', words: 'match intro | intro | battle intro | fight intro' },
  'breakfree.dash': { title: 'Break free to the side', use: 'the Break-Free with a way held', words: 'break free dash | breakfree dash | break free evade | break free leap' },
  'stone.kick': { title: 'Flying stone kick', use: 'the Flying Kick', words: 'stone aerial kick | aerial stone kick | stone flying kick | flying stone kick' },
  'water.spout': { title: 'Water spout under the foe', use: 'the Water Spout', words: 'water spout | waterspout | water geyser' },
  // Fire (bending-fireair-moves.ts)
  'fire.roundhouse': { title: 'Fire roundhouse', use: "Fire's Roundhouse", words: 'fire roundhouse kick | fire roundhouse' },
  'fire.heel': { title: 'Fire spinning heel', use: 'the Roundhouse, pressed again', words: 'fire spinning heel kick | fire heel kick | fire spinning heel' },
  'fire.axe': { title: 'Fire axe kick', use: "Fire's Axe Kick", words: 'fire axe kick | flame axe kick' },
  'fire.tornado': { title: 'Fire tornado kick', use: 'the Jet Dash, pressed again', words: 'fire tornado kick | flame tornado kick' },
  'fire.sweep': { title: 'Fire low sweep', use: 'the Flame Spin Kick, pressed again', words: 'fire low sweep kick | fire low sweep | fire sweep kick' },
  'fire.wall': { title: 'Wall of fire', use: "Fire's Wall of Fire", words: 'fire wall | flame wall | wall of fire' },
  'fire.whip': { title: 'Fire whip', use: "Fire's Fire Whip", words: 'fire whip lash | fire whip | flame whip' },
  'fire.shield': { title: 'Fire shield, dispersed', use: 'the Wall of Fire, pressed again', words: 'fire shield disperse | fire shield | flame shield' },
  'fire.combustion': { title: 'Combustion', use: "Fire's Combustion", words: 'fire combustion blast | combustion blast | combustion' },
  'fire.lightning.charged': { title: 'Charged lightning', use: 'Lightning, pressed again', words: 'fire lightning charged | lightning charged | charged lightning' },
  'fire.hover': { title: 'Jet hover', use: "Fire's Jet Hover", words: 'fire jet hover | jet hover' },
  'fire.barrage': { title: 'Fire barrage', use: "Fire's Fire Barrage", words: 'fire combo barrage | fire barrage | flame barrage' },
  // Air
  'air.crescent': { title: 'Air crescent kick', use: "Air's Crescent Kick", words: 'air crescent kick | wind crescent kick' },
  'air.butterfly': { title: 'Air butterfly kick', use: "Air's Butterfly Kick", words: 'air butterfly kick | wind butterfly kick' },
  'air.sweep': { title: 'Air tornado sweep', use: 'the Butterfly Kick, pressed again', words: 'air tornado sweep kick | air tornado sweep | tornado sweep kick' },
  'air.double': { title: 'Flying double kick', use: "Air's Flying Double Kick", words: 'air flying double kick | flying double kick' },
  'air.snap': { title: 'Air back snap kick', use: 'the Crescent Kick, pressed again', words: 'air back snap kick | back snap kick' },
  'air.volley': { title: 'Wind blade volley', use: 'the Wind Blade, pressed again', words: 'air blade volley | wind blade volley | blade volley' },
  'air.tunnel': { title: 'Wind tunnel', use: "Air's Wind Tunnel", words: 'air wind tunnel | wind tunnel' },
  'air.shield': { title: 'Cyclone shield', use: "Air's Cyclone Shield", words: 'air cyclone shield | cyclone shield' },
  'air.updraft': { title: 'Updraft', use: 'the Vacuum Pull, pressed again', words: 'air updraft launch | updraft launch | air updraft' },
  'air.glide': { title: 'Glider hover', use: "Air's Glider", words: 'air glider hover | glider hover' },
  'air.spiral': { title: 'Spiral counter', use: 'the Deflect Vortex, pressed again', words: 'air spiral counter | spiral counter' },
  'air.hurricane': { title: 'Hurricane', use: "Air's Hurricane", words: 'air hurricane finisher | hurricane finisher | hurricane' },
  // the second jump, and the way down from it
  'flip.front': { title: 'Front flip', use: 'the second jump, on the way forward (not played yet)', words: 'double jump front flip | doublejump front flip | front flip' },
  'flip.back': { title: 'Back flip', use: 'the second jump, with the way held back (not played yet)', words: 'double jump back flip | doublejump back flip | back flip' },
  'flip.left': { title: 'Side flip, left', use: 'the second jump, to the left (not played yet)', words: 'double jump side flip left | doublejump side flip left | side flip left' },
  'flip.right': { title: 'Side flip, right', use: 'the second jump, to the right (not played yet)', words: 'double jump side flip right | doublejump side flip right | side flip right' },
  'pound.drop': { title: 'Ground pound, the drop', use: 'the ground pound, on the way down (not played yet)', words: 'ground pound drop | groundpound drop' },
  'pound.impact': { title: 'Ground pound, the blow', use: 'the ground pound, as it lands (not played yet)', words: 'ground pound impact | groundpound impact' },
} as const
export type ExtraId = keyof typeof EXTRAS

export function roleById(id: string): Role | null {
  return BY_ID.get(id) ?? null
}

export const isRole = (id: string): id is RoleId => BY_ID.has(id)

/** The stance a bender stands in. */
export function idleRole(b: Bend): RoleId {
  return b === 'ice' ? 'idle.water' : (`idle.${b}` as RoleId)
}

/** The guard a bender holds. */
export function guardRole(b: Bend): RoleId {
  return b === 'ice' ? 'guard.water' : b === 'stone' ? 'guard.earth' : (`guard.${b}` as RoleId)
}

/** The other side's clip of the same thing, for mirroring; roles without a side give null. */
export function twinRole(id: RoleId): RoleId | null {
  const swap: readonly (readonly [string, string])[] = [['.l', '.r'], ['.left', '.right'], ['.leanL', '.leanR']]
  for (const [a, b] of swap) {
    if (id.endsWith(a)) return (id.slice(0, -a.length) + b) as RoleId
    if (id.endsWith(b)) return (id.slice(0, -b.length) + a) as RoleId
  }
  return null
}

// ---------------------------------------------------------------------------------------------- names to roles

/** A clip's name as lower-case words: "Armature|Bend_E02_StoneWall_v01" -> bend e02 stone wall. */
export function nameWords(name: string): string[] {
  return name
    .slice(name.lastIndexOf('|') + 1)
    .replace(/\.\d{3}$/, '')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z]{3,})(\d+)/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .filter((w) => w && !/^v\d+$/.test(w) && !/^(anim|clip|eb|armature|bend|bendws)$/.test(w))
}

/** Which clip beside the 100 a name means, or null. */
export function extraFor(name: string): ExtraId | null {
  const had = nameWords(name).join(' ')
  for (const id of Object.keys(EXTRAS) as ExtraId[]) if (EXTRAS[id].words.split('|').some((w) => w.trim() === had)) return id
  return null
}

interface Pattern {
  role: RoleId
  all: string[]
  not: string[]
}
const PATTERNS: Pattern[] = ROLES.flatMap((r) => {
  const parts = r.words.split('|').map((p) => p.trim().split(/\s+/))
  // `!word` anywhere in a role's list holds for all of it
  const not = parts.flat().filter((w) => w.startsWith('!')).map((w) => w.slice(1))
  return parts.map((p) => ({ role: r.id, all: p.filter((w) => !w.startsWith('!')), not }))
})

/**
 * The role a clip's name speaks of, with how sure that is (more words matched, fewer left over), or null. Used only for
 * clips that do not name their role themselves.
 */
export function guessRole(name: string): { role: RoleId; sure: number } | null {
  const exact = name.trim().toLowerCase()
  if (BY_ID.has(name.trim())) return { role: name.trim() as RoleId, sure: 100 }
  for (const r of ROLES) if (r.id.toLowerCase() === exact) return { role: r.id, sure: 100 }
  const words = nameWords(name)
  // two moves in one clip, or the same one for the other side, are no role's own clip
  if (words.includes('chain') || words.includes('mirror') || words.includes('mirrored')) return null
  const joined = words.join('')
  let best: { role: RoleId; sure: number } | null = null
  for (const p of PATTERNS) {
    if (p.not.some((w) => words.includes(w))) continue
    const has = p.all.every((w) => words.includes(w) || (w.length > 3 && joined.includes(w)))
    if (!has) continue
    const chars = p.all.join('').length
    const sure = p.all.length * 10 + chars - Math.max(0, words.length - p.all.length) * 2
    if (!best || sure > best.sure) best = { role: p.role, sure }
  }
  return best
}
