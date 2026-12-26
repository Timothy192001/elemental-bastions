import * as THREE from 'three'
import { surfaceAt } from '../../game/terrain.ts'
import { DUEL } from '../../game/duel.ts'
import type { Effects } from './effects.ts'

// A tapered bronze bowl on a fluted foot. Stand just outside the playable
// ring so there is no new obstacle in the path of a dodge.
export class Court {
  private readonly rim = new THREE.DirectionalLight(0xbadfff, .86)
  private readonly bowls: THREE.InstancedMesh<THREE.LatheGeometry, THREE.MeshStandardMaterial>
  private readonly flames: THREE.Vector3[] = []

  constructor(root: THREE.Group, lit = true) {
    this.rim.position.set(-4, 5, -7)
    const points = [[.53, -.16],[.53,.14],[.38,.19],[.25,.29],[.17,.97],
      [.29,1.04],[.27,1.12],[.55,1.36],[.58,1.46],[.48,1.46],[.35,1.28],[0,1.24]]
    const shape = new THREE.LatheGeometry(points.map(([x,y]) => new THREE.Vector2(x,y)), 10)
    const metal = new THREE.MeshStandardMaterial({ color: 0x8a5c34, roughness: .46, metalness: .63, flatShading: true })
    const bowls = this.bowls = new THREE.InstancedMesh(shape,metal,12)
    bowls.name = 'combat-braziers'
    const m = new THREE.Matrix4()
    for (let i=0;i<bowls.count;i++) {
      const a = (i+.5)*Math.PI*2/bowls.count
      const x = (DUEL.ring+.94)*Math.sin(a), z = (DUEL.ring+.94)*Math.cos(a)
      const y = surfaceAt(x,z)
      bowls.setMatrixAt(i,m.makeTranslation(x,y,z))
      this.flames.push(new THREE.Vector3(x,y+1.56,z))
    }
    root.add(bowls)
    if (lit) root.add(this.rim)
  }

  show(fx: Effects) {
    for (let i=0;i<this.flames.length;i++) fx.torch(this.flames[i],i*2.9)
  }

  dispose() {
    this.rim.dispose()
    this.bowls.dispose()
    this.bowls.material.dispose()
    this.bowls.geometry.dispose()
  }
}

const LIMIT = 8
// Only what nobody else grounds: the raid's rams. Fighters and crowds have their
// own shadow and boot marks from the game, a raid's soldiers theirs from
// world-realism-v2. A third stamp here was the round dark spot under everybody.
export class Contacts {
  private readonly matrix = new THREE.Matrix4()
  private readonly geo = new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2)
  private readonly mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `varying vec2 sole;
      void main() {
        sole = uv*2.-1.;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }`,
    fragmentShader: `varying vec2 sole;
      void main() {
        float d = dot(sole,sole);
        gl_FragColor = vec4(.013,.008,.01,.56*pow(max(0.,1.-d),3.));
        #include <colorspace_fragment>
      }`,
  })
  readonly mesh = new THREE.InstancedMesh(this.geo,this.mat,LIMIT)
  private readonly batches: THREE.InstancedMesh[] = []

  constructor(root: THREE.Group) {
    this.mesh.name = 'combat-contacts'
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    root.add(this.mesh)
  }

  add(rams: THREE.InstancedMesh) {
    this.batches.push(rams)
  }

  update() {
    this.mesh.count = 0
    for (let j=0;j<this.batches.length && this.mesh.count<LIMIT;j++) {
      const b = this.batches[j]
      if (!b.visible || !b.parent?.visible) continue
      const a = b.instanceMatrix.array
      for (let i=0;i<b.count && this.mesh.count<LIMIT;i++) {
        const k = i*16
        this.mesh.setMatrixAt(this.mesh.count++,this.matrix.makeScale(4,1,6.4).setPosition(a[k+12],a[k+13]+.031,a[k+14]))
      }
    }
    this.mesh.visible = this.mesh.count > 0
    this.mesh.instanceMatrix.needsUpdate = true
  }

  dispose() {
    this.mesh.dispose()
    this.geo.dispose()
    this.mat.dispose()
  }
}
