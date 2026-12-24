// The light and haze that particles and birds are drawn in: the city's own sun, sky and fog, read as the city is drawn (so
// what `faction-atmosphere` puts on for the length of a draw counts too).
import * as THREE from 'three'

export interface AirUniforms {
  uLight: THREE.IUniform<THREE.Color>
  uFog: THREE.IUniform<THREE.Color>
  uFogK: THREE.IUniform<number>
}

export class CityAir {
  readonly uniforms: AirUniforms = {
    uLight: { value: new THREE.Color(1, 1, 1) },
    uFog: { value: new THREE.Color(0.6, 0.65, 0.7) },
    uFogK: { value: 0.006 },
  }
  private readonly scene: THREE.Scene
  private readonly sun: THREE.Object3D | undefined
  private readonly sky: THREE.Object3D | undefined

  constructor(scene: THREE.Scene) {
    this.scene = scene
    this.sun = scene.getObjectByName('city-sun')
    this.sky = scene.getObjectByName('city-sky')
  }

  /** During a draw, before what is drawn with it. */
  read(): void {
    const { sun, sky, scene: { fog }, uniforms: u } = this
    const light = u.uLight.value
    if (sun instanceof THREE.DirectionalLight && sky instanceof THREE.HemisphereLight) {
      const a = sun.intensity * 0.22
      const b = sky.intensity * 0.32
      light.setRGB(sun.color.r * a + sky.color.r * b, sun.color.g * a + sky.color.g * b, sun.color.b * a + sky.color.b * b)
    }
    if (fog instanceof THREE.FogExp2) {
      u.uFog.value.copy(fog.color)
      u.uFogK.value = fog.density
    }
  }
}
