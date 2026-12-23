import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { ColliderSet, clampToArena, type CollisionOptions } from './colliders.ts'
import { mountEnvironment, type EnvironmentOptions, type MountedEnvironment } from './environment.ts'
import { Heightfield } from './heightfield.ts'
import { MANIFEST_FILE, type MapCollider, type MapManifest, type NodeExtras, type SpawnKind, type SpawnPoint } from './types.ts'
import { assertManifest } from './validate-manifest.ts'

export interface MountOptions extends EnvironmentOptions {
  /** Where the map's meshes go (default: the scene). Keep it at the origin, unrotated and unscaled. */
  parent?: THREE.Object3D
  /** `false` keeps the game's own lights, fog, sky and tone mapping. */
  environment?: boolean
  /** Your own loader, for compressed bundles (Draco, Meshopt, KTX2). */
  gltfLoader?: GLTFLoader
}

export interface LoadOptions extends MountOptions {
  signal?: AbortSignal
}

export interface MapForgeMap {
  readonly manifest: MapManifest
  /** The map's meshes. */
  readonly root: THREE.Group
  readonly terrain: THREE.Object3D | null
  readonly props: THREE.Object3D | null
  readonly environment: MountedEnvironment | null
  readonly heightfield: Heightfield
  readonly spawns: readonly SpawnPoint[]
  readonly colliders: readonly MapCollider[]

  /** Height of the ground at (x, z). */
  getHeight(x: number, z: number): number
  /** Unit normal of the ground. Pass a `target` in per-frame code; `smooth` stops feet snapping at triangle edges. */
  getNormal(x: number, z: number, target?: THREE.Vector3, smooth?: boolean): THREE.Vector3
  getSpawns(filter?: { kind?: SpawnKind; team?: string; tag?: string }): SpawnPoint[]
  /** Keep a round character out of colliders and inside the arena. Returns where it may stand. */
  resolveMove(x: number, z: number, radius: number, options?: CollisionOptions): { x: number; z: number }
  collidersNear(x: number, z: number, radius: number, options?: CollisionOptions): MapCollider[]
  /** Optional, once a frame: shadows follow `focus` (the player) and clouds drift with `elapsed`, the seconds since the start. */
  update(focus: { x: number; y: number; z: number }, elapsed?: number): void
  /** Remove the map, free its GPU memory and put the scene's lighting back. */
  dispose(): void
}

/**
 * Load a bundle folder (or its map-manifest.json) and mount it.
 *
 *     const map = await loadMapForgeBundle('/maps/canyon/', { scene, renderer })
 *     player.position.y = map.getHeight(player.position.x, player.position.z)
 */
export async function loadMapForgeBundle(url: string, options: LoadOptions): Promise<MapForgeMap> {
  const manifestUrl = resolveManifestUrl(url)
  const { signal } = options
  const response = await fetchFile(manifestUrl, signal)
  const text = await response.text()
  let manifest: unknown
  try {
    manifest = JSON.parse(text)
  } catch {
    // dev servers answer a missing file with index.html and status 200
    const hint = text.trimStart().startsWith('<') ? ' (the server sent an HTML page: is the bundle in the public folder?)' : ''
    throw new Error(`Map Forge: ${manifestUrl} is not JSON${hint}`)
  }
  assertManifest(manifest)
  const scene = await (await fetchFile(new URL(manifest.assets.scene, manifestUrl).href, signal)).arrayBuffer()
  signal?.throwIfAborted()
  const map = await mountMapForgeBundle(manifest, scene, options)
  if (signal?.aborted) {
    map.dispose()
    signal.throwIfAborted()
  }
  return map
}

/** Mount a bundle that is already in memory (straight from the exporter, a zip, a save file). */
export async function mountMapForgeBundle(manifest: MapManifest, glb: ArrayBuffer | Uint8Array, options: MountOptions): Promise<MapForgeMap> {
  assertManifest(manifest)
  const heightfield = Heightfield.decode(manifest.heightmap)
  const colliders = new ColliderSet(manifest.colliders)
  const { arena, world } = manifest.bounds
  const loader = options.gltfLoader ?? new GLTFLoader()
  const gltf = await loader.parseAsync(glb instanceof Uint8Array ? (glb.slice().buffer as ArrayBuffer) : glb, '')

  // The bundle is fully read by now, so a broken one never leaves half a map in the scene.
  const root = new THREE.Group()
  root.name = `MapForge:${manifest.id}`
  root.add(gltf.scene)
  let terrain: THREE.Object3D | null = null
  let props: THREE.Object3D | null = null
  const applyExtras = (object: THREE.Object3D, inherited: NodeExtras): void => {
    const extras: NodeExtras = { ...inherited, ...(object.userData.mapForge as NodeExtras | undefined) }
    if (extras.role === 'terrain') terrain ??= object
    if (extras.role === 'props') props ??= object
    object.castShadow = extras.castShadow ?? false
    object.receiveShadow = extras.receiveShadow ?? true
    for (const next of object.children) applyExtras(next, extras)
  }
  applyExtras(gltf.scene, {})
  const parent = options.parent ?? options.scene
  parent.add(root)
  // the map never moves: skip its matrix updates from here on
  root.updateMatrixWorld(true)
  root.traverse((object) => {
    object.matrixAutoUpdate = false
  })
  const environment = options.environment === false ? null : mountEnvironment(manifest.environment, world, options)

  let disposed = false
  return {
    manifest,
    root,
    terrain,
    props,
    environment,
    heightfield,
    spawns: manifest.spawns,
    colliders: manifest.colliders,
    getHeight: (x, z) => heightfield.heightAt(x, z),
    getNormal: (x, z, target = new THREE.Vector3(), smooth = false) => heightfield.normalAt(x, z, target, smooth),
    getSpawns: ({ kind, team, tag } = {}) =>
      manifest.spawns.filter(
        (spawn) => (!kind || spawn.kind === kind) && (!team || spawn.team === team) && (!tag || !!spawn.tags?.includes(tag)),
      ),
    resolveMove(x, z, radius, collision) {
      const inside = clampToArena(arena, x, z, radius)
      const free = colliders.resolve(inside.x, inside.z, radius, collision)
      return clampToArena(arena, free.x, free.z, radius)
    },
    collidersNear: (x, z, radius, collision) => colliders.query(x, z, radius, collision),
    update: (focus, elapsed) => environment?.update(focus, elapsed),
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      disposeTree(root)
      environment?.dispose()
    },
  }
}

function resolveManifestUrl(url: string): string {
  const base = globalThis.document?.baseURI ?? globalThis.location?.href
  const absolute = new URL(url, base)
  if (!absolute.pathname.endsWith('.json')) {
    absolute.pathname = `${absolute.pathname.replace(/\/$/, '')}/${MANIFEST_FILE}`
  }
  return absolute.href
}

async function fetchFile(url: string, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Map Forge: could not load ${url} (HTTP ${response.status})`)
  return response
}

function disposeTree(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>()
  root.traverse((object) => {
    const mesh = object as THREE.InstancedMesh
    if (mesh.isInstancedMesh) mesh.dispose()
    mesh.geometry?.dispose()
    if (!mesh.material) return
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) if ((value as THREE.Texture | null)?.isTexture) textures.add(value as THREE.Texture)
      material.dispose()
    }
  })
  for (const texture of textures) {
    texture.dispose()
    // GLTFLoader decodes to ImageBitmaps, which hold memory until closed
    ;(texture.image as Partial<ImageBitmap> | null)?.close?.()
  }
}
