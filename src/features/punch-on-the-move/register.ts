// A blow of the arms thrown on the move leaves the legs to the stride: they step on under it instead of skating (README.md).
// Looks only: nothing on the page, no speed, reach, damage or timing is touched.
import type { CaptainState } from '../../game/captain.ts'
import { COMBOS } from '../../game/combo.ts'
import type { ElementId } from '../../game/elements.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { GRAPH, type FullGraph } from '../../game/motion-graph.ts'
import type { Spring } from '../../game/motion-math.ts'
import { turnBone, type Pose } from '../../game/motion-pose.ts'
import { BONE } from '../../game/motion-rig.ts'
import { Footwork } from '../duel-sidestep-footwork/steps.ts'
import type { FeaturePlugin } from '../types.ts'
import { makeGait, stepGait, turnPelvis, type Gait } from './rules.ts'

type Own = { readonly kind: string; readonly legs: boolean } | null
/** What is private in the drive and in the graph (the test says so if it changes). */
interface Drive {
  readonly body: { readonly graph: FullGraph }
  readonly element: ElementId
  readonly speed: number
  readonly own: Own
  readonly show: { legs: number }
  legs: number
  moves: (dt: number, s: CaptainState) => void
}
interface Graph extends FullGraph {
  readonly hip: Spring
  chest: number
  legsShare(): number
  turnHips(h: number, v: number): void
  standPose(o: Pose, back: number): void
  swivel(o: Pose, a: number): void
}
const SPINE = [BONE.spine1, BONE.spine2, BONE.spine3]

const plugin: FeaturePlugin = {
  id: 'punch-on-the-move',
  label: 'Punches thrown on the move are walked through',
  mount() {
    let live = true
    const gaits = new WeakMap<object, Gait>()
    const drive = MotionDrive.prototype as unknown as Drive
    const steps = Footwork.prototype
    const { moves } = drive
    const { apply } = steps
    /** this body is in the middle of such a blow */
    const walks = (graph: object): boolean => live && gaits.get(graph)?.on === true

    // ---- the graph's class is not exported: it is found on the first body that moves
    let off = (): void => {}
    let graphs: Graph | null = null
    const join = (graph: Graph): void => {
      const proto = Object.getPrototypeOf(graph) as Graph
      graphs = proto
      const { legsShare, turnHips, standPose, swivel } = proto
      // (it takes some of the stride away again below 1.3 m/s: half a stride and half a stance, which stands on neither boot)
      const shared: Graph['legsShare'] = function (this: Graph) {
        return walks(this) ? 1 : legsShare.call(this)
      }
      // The hips go after a chest that turns past what the waist gives, and the stride is laid out by the hips: a punch swung every
      // step round and back, planted boots and all. The legs keep to the way they go, and the pelvis turns on them.
      const turned: Graph['turnHips'] = function (this: Graph, h, v) {
        const g = live ? gaits.get(this) : undefined
        const { chest, hip } = this
        const on = g !== undefined && g.on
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
        if (!g) return
        const by = g.turn.x - g.turn.v * g.back
        if (g.turn.x === 0 || Math.abs(by) < 1e-3) return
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
      const { own } = this
      const { graph } = this.body
      let g = gaits.get(graph)
      if (!g) {
        gaits.set(graph, (g = makeGait()))
        if (!graphs) join(graph as Graph)
      }
      const blow = own !== null && own.kind === 'combo' ? own : null
      // (both fists into the ground: that one is in the knees)
      stepGait(g, blow, blow !== null && !blow.legs && COMBOS[this.element][s.comboStep]?.kind !== 'slam', this.speed, s.grounded, dt)
      if (g.on) this.legs = this.show.legs = 1
    }
    // `duel-sidestep-footwork` lifts the boots of whoever goes sideways while the graph calls it a stride. It is one here too.
    const lifted: Footwork['apply'] = function (this: Footwork, graph, rest, input, dt) {
      const { state } = graph
      if (state === 'loco' || !walks(graph)) return apply.call(this, graph, rest, input, dt)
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
