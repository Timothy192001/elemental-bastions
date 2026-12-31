// A skill the arms throw while the legs walk on under it leaves them the walk: they step instead of skating (README.md).
// Looks only: nothing on the page, no speed, reach, damage or timing is touched.
import type { CaptainState } from '../../game/captain.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { GRAPH, type FullGraph } from '../../game/motion-graph.ts'
import { ramp, smooth, type Spring } from '../../game/motion-math.ts'
import { turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'
import { Footwork } from '../duel-sidestep-footwork/steps.ts'
import type { FeaturePlugin } from '../types.ts'
import { WALK, makeGait, turnPelvis, walksUnder, type Gait } from './rules.ts'

/** What is private in the drive and in the graph (the test says so if it changes). */
interface Drive {
  readonly body: { readonly graph: FullGraph }
  readonly speed: number
  readonly input: { readonly move: { readonly legs: number; readonly lift: number } | null }
  readonly own: object | null
  moves: (dt: number, s: CaptainState) => void
}
interface Graph extends FullGraph {
  readonly hip: Spring
  readonly speed: number
  readonly overLegs: number
  chest: number
  legsShare(): number
  turnHips(h: number, v: number): void
  standPose(o: Pose, back: number): void
  swivel(o: Pose, a: number): void
}
const SPINE = [BONE.spine1, BONE.spine2, BONE.spine3]

const plugin: FeaturePlugin = {
  id: 'cast-on-the-move',
  label: 'Skills thrown on the move are walked through',
  mount() {
    let live = true
    const gaits = new WeakMap<object, Gait>()
    const drive = MotionDrive.prototype as unknown as Drive
    const steps = Footwork.prototype
    const { moves } = drive
    const { apply } = steps
    /** this body walks under a skill */
    const walks = (graph: object): boolean => live && gaits.get(graph)?.on === true

    // ---- the graph's class is not exported: it is found on the first body that moves
    let off = (): void => {}
    let joined = false
    const join = (graph: Graph): void => {
      joined = true
      const proto = Object.getPrototypeOf(graph) as Graph
      const { legsShare, turnHips, standPose, swivel } = proto
      // (below 1.3 m/s it takes part of the stride away a second time: half a stride and half a stance, which stands on neither boot)
      const shared: Graph['legsShare'] = function (this: Graph) {
        return walks(this) ? this.overLegs * smooth(ramp(this.speed, WALK.stand, WALK.whole)) : legsShare.call(this)
      }
      // The hips go after a chest that turns past what the waist gives, and the stride is laid out by the hips: a throw swung every
      // step round and back, planted boots and all. The legs keep to the way they go, and the pelvis turns on them.
      const turned: Graph['turnHips'] = function (this: Graph, h, v) {
        const g = live ? gaits.get(this) : undefined
        const on = g !== undefined && g.on
        const { chest, hip } = this
        if (on) this.chest = hip.x
        turnHips.call(this, h, v)
        this.chest = chest
        if (g && (on || g.turn.x !== 0)) {
          turnPelvis(g.turn, on, hip.x, chest, GRAPH.hips.twist, GRAPH.hips.ease * 0.6, h)
          if (!on && Math.abs(g.turn.x) < 1e-3) g.turn.x = g.turn.v = 0
        }
      }
      const stood: Graph['standPose'] = function (this: Graph, o, back) {
        const g = live ? gaits.get(this) : undefined
        if (g) g.back = back
        standPose.call(this, o, back)
      }
      const swung: Graph['swivel'] = function (this: Graph, o, a) {
        swivel.call(this, o, a)
        const g = live ? gaits.get(this) : undefined
        if (!g || g.turn.x === 0) return
        const by = g.turn.x - g.turn.v * g.back
        if (Math.abs(by) < 1e-3) return
        turnBone(o, BONE.pelvis, 0, 1, 0, by)
        turnBone(o, BONE.thighL, 0, 1, 0, -by)
        turnBone(o, BONE.thighR, 0, 1, 0, -by)
        for (let i = 0; i < 3; i++) turnBone(o, SPINE[i], 0, 1, 0, -by / 3)
      }
      proto.legsShare = shared
      proto.turnHips = turned
      proto.standPose = stood
      proto.swivel = swung
      off = () => {
        // (whoever wrapped them after us keeps an empty shell)
        if (proto.legsShare === shared) proto.legsShare = legsShare
        if (proto.turnHips === turned) proto.turnHips = turnHips
        if (proto.standPose === stood) proto.standPose = standPose
        if (proto.swivel === swung) proto.swivel = swivel
      }
    }

    const moved: Drive['moves'] = function (this: Drive, dt, s) {
      moves.call(this, dt, s)
      if (!live) return
      const { graph } = this.body
      let g = gaits.get(graph)
      if (!g) {
        gaits.set(graph, (g = makeGait()))
        if (!joined) join(graph as Graph)
      }
      // (a move of the drive's own is a punch, a kick or a hold; a skill runs on the game's clock)
      const move = this.own === null && s.bend ? this.input.move : null
      g.on = move !== null && walksUnder(move.legs, move.lift, this.speed, s.grounded)
    }
    // `duel-sidestep-footwork` lifts the boots of whoever goes sideways while the graph calls it a stride. It is one here too.
    const lifted: Footwork['apply'] = function (this: Footwork, graph, rest, input, dt) {
      const { state } = graph
      if (state === 'loco' || !walks(graph) || !input.move || input.move.legs < 0.5) return apply.call(this, graph, rest, input, dt)
      const named = graph as { state: string }
      named.state = 'loco'
      try {
        apply.call(this, graph, rest, input, dt)
      } finally {
        named.state = state
      }
    }
    drive.moves = moved
    steps.apply = lifted
    return () => {
      live = false
      if (drive.moves === moved) drive.moves = moves
      if (steps.apply === lifted) steps.apply = apply
      off()
    }
  },
}

export default plugin
