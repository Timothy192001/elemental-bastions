// Finds every arena in `src/maps/arenas/` at build time and puts it on the game's map list. A new arena is a folder
// with a `map-manifest.json` (and its `scene.glb`, if it was baked): nothing else has to be changed. Only the light
// part of each manifest goes into the game's own code; the rest is fetched when the arena is first played.
import { mapList, registerMap } from '../game/maps.ts'
import type { ArenaCard } from './format.ts'
import { MapForgeArenaLoader } from './MapForgeArenaLoader.ts'

const ids = import.meta.glob<string>('./arenas/*/map-manifest.json', { eager: true, import: 'id' })
const names = import.meta.glob<string>('./arenas/*/map-manifest.json', { eager: true, import: 'name' })
const descriptions = import.meta.glob<string | undefined>('./arenas/*/map-manifest.json', { eager: true, import: 'description' })
const bounds = import.meta.glob<ArenaCard['bounds']>('./arenas/*/map-manifest.json', { eager: true, import: 'bounds' })
const biomes = import.meta.glob<ArenaCard['biome']>('./arenas/*/map-manifest.json', { eager: true, import: 'biome' })
const skies = import.meta.glob<ArenaCard['environment']>('./arenas/*/map-manifest.json', { eager: true, import: 'environment' })
const manifests = import.meta.glob<string>('./arenas/*/map-manifest.json', { eager: true, query: '?url', import: 'default' })
const scenes = import.meta.glob<string>('./arenas/*/*.glb', { eager: true, query: '?url', import: 'default' })

export function registerArenas(): void {
  const loader = new MapForgeArenaLoader()
  for (const path of Object.keys(ids).sort()) {
    const folder = path.slice(0, path.lastIndexOf('/') + 1)
    try {
      const card: ArenaCard = { id: ids[path], name: names[path], description: descriptions[path], bounds: bounds[path], biome: biomes[path], environment: skies[path] }
      if (mapList().some((m) => m.id === card.id)) throw new Error(`there is already a map called "${card.id}"`)
      registerMap(
        loader.arena({
          card,
          manifest: manifests[path],
          asset(name) {
            const url = scenes[folder + name]
            if (!url) throw new Error(`${folder}${name} is missing`)
            return url
          },
        }),
      )
    } catch (e) {
      // one broken folder must not take the game down with it
      console.error(`Map Forge arena ${folder}:`, e instanceof Error ? e.message : e)
    }
  }
}
