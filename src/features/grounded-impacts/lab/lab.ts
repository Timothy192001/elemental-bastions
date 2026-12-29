// Development only: the four impacts at an exact moment, as they were and as they are, at noon in an arena and in the light
// of a faction's siege. sheet.cjs beside it makes pictures of it. In the console: lab.show({ t: 0.2, light: 'stone', on: true })
import * as THREE from 'three'
import { FACTION_SKIES } from '../../../game/faction-sky.ts'
import { ImpactField } from '../../ref-vibrant-arena-atmosphere/impacts.ts'
import { DAY, ORDER } from '../../ref-vibrant-arena-atmosphere/rules.ts'
import type { FactionId } from '../../../bases/core/types.ts'
import { breakGround } from '../register.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(1200, 260)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)

/** A field of grass and earth that is not one flat colour, so that what covers it can be seen. */
function floorPicture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')!
  g.fillStyle = '#4d5a30'
  g.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 5000; i++) {
    const at = (k: number): number => { const v = Math.sin(i * k) * 43758.5; return (v - Math.floor(v)) * 512 }
    g.fillStyle = ['#5e6a3a', '#3f4a28', '#6d6242', '#574d36'][i % 4]
    g.fillRect(at(12.9), at(78.2), 3 + (i % 7), 2 + (i % 4))
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(12, 12)
  return t
}
const picture = floorPicture()

export interface Shown { t: number; size?: number; light?: 'noon' | FactionId; on?: boolean; calm?: boolean; from?: [number, number, number] }
const lab = {
  show({ t, size = 1.8, light = 'noon', on = true, calm = false, from = [0, 7.5, 13] }: Shown): string {
    const sky = light === 'noon' ? DAY : FACTION_SKIES[light]
    const scene = new THREE.Scene()
    scene.background = new THREE.Color().setRGB(...sky.horizon)
    renderer.toneMappingExposure = sky.exposure
    const sun = new THREE.DirectionalLight(sky.sunColor, sky.sunIntensity)
    const e = THREE.MathUtils.degToRad(sky.sunElevation)
    const a = THREE.MathUtils.degToRad(sky.sunAzimuth)
    sun.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(40)
    scene.add(sun, new THREE.HemisphereLight(sky.hemiSky, sky.hemiGround, sky.hemiIntensity))
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: picture, roughness: 1 })))
    scene.updateMatrixWorld(true)
    const camera = new THREE.PerspectiveCamera(34, 1200 / 260, 0.1, 200)
    camera.position.set(...from)
    camera.lookAt(0, 0.4, 0)
    const field = new ImpactField(scene)
    if (on) breakGround(field)
    field.begin('high')
    const gap = from[2] < 10 ? 6.4 : 8
    ORDER.forEach((f, i) => field.add(f, (i - 1.5) * gap, 0, size, { heightAt: () => 0, clearAt: () => Infinity }, 1, calm))
    field.step(t)
    renderer.render(scene, camera)
    const url = renderer.domElement.toDataURL('image/jpeg', 0.9)
    field.dispose()
    return url
  },
}
;(window as unknown as { lab: typeof lab }).lab = lab
document.title = lab.show({ t: 0.2 }).slice(0, 10)
