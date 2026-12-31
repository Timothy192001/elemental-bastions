// The pieces along the long road of an attack (standards, stores, shields, quivers, posts) wear the prop kit's painted sheet, and
// the posts are hewn stones. Looks only: nothing on the page, nothing in a frame. README.md.
import { StreetPropLibrary } from '../../bases/city-details/street-props/index.ts'
import { roadside, type RoadLooks } from '../astra-siege-long-approach-garrison/approach.ts'
import type { FeaturePlugin } from '../types.ts'
import { weathered, waymarks } from './stones.ts'

export const looks: RoadLooks = {
  // (the sheet is shared with the walkable city's props, and let go of with the siege)
  surface: (theme) => new StreetPropLibrary({ theme }),
  paints: weathered,
  posts: waymarks,
}

const plugin: FeaturePlugin = {
  id: 'siege-waymarks',
  label: 'Waymarks on the siege road',
  mount() {
    const was = roadside.looks
    roadside.looks = looks
    return () => {
      if (roadside.looks === looks) roadside.looks = was
    }
  },
}

export default plugin
